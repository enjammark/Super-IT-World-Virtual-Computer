<?php
declare(strict_types=1);

/**
 * Fixed-target reverse proxy for the existing Vercel API.
 * It never accepts an upstream URL from the request.
 */
$configFile = dirname(__DIR__) . '/config/hosting.php';
if (!is_file($configFile)) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['error' => 'Hosting configuration is missing. Copy config/hosting.example.php to config/hosting.php.']);
    exit;
}
$config = require $configFile;
$siteOrigin = rtrim((string)($config['site_origin'] ?? ''), '/');
$backendOrigin = rtrim((string)($config['backend_origin'] ?? ''), '/');
$timeout = max(5, min(60, (int)($config['request_timeout_seconds'] ?? 55)));
$maxBytes = max(1024, min(5 * 1024 * 1024, (int)($config['max_request_bytes'] ?? 1048576)));

function proxy_error(int $status, string $message): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode(['error' => $message], JSON_UNESCAPED_SLASHES);
    exit;
}

if (!function_exists('curl_init')) proxy_error(503, 'PHP cURL extension is required.');
if (!preg_match('#^https://[a-z0-9.-]+$#i', $siteOrigin) ||
    !preg_match('#^https://[a-z0-9.-]+$#i', $backendOrigin)) {
    proxy_error(503, 'Invalid hosting origin configuration.');
}
$siteHost = strtolower((string)parse_url($siteOrigin, PHP_URL_HOST));
$requestHost = strtolower((string)($_SERVER['HTTP_HOST'] ?? ''));
if ($requestHost !== $siteHost) proxy_error(421, 'Unexpected host.');

$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
if ($origin !== '' && !hash_equals($siteOrigin, rtrim($origin, '/'))) {
    proxy_error(403, 'Request origin rejected.');
}
$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
if (!in_array($method, ['GET', 'POST', 'DELETE', 'HEAD'], true)) {
    header('Allow: GET, POST, DELETE, HEAD');
    proxy_error(405, 'Method not allowed.');
}

$allowed = [
    'auth', 'ai', 'desktop-start', 'lab', 'mcp-connections', 'owner-fleet',
    'plugins', 'provisioner', 'terminal', 'user-desktop', 'user-vm-request', 'viewer-frame'
];
$path = strtolower((string)($_GET['path'] ?? ''));
if (!in_array($path, $allowed, true)) proxy_error(404, 'API route not found.');

$body = file_get_contents('php://input');
if ($body === false) $body = '';
if (strlen($body) > $maxBytes) proxy_error(413, 'Request body is too large.');

$query = $_GET;
unset($query['path']);
$url = $backendOrigin . '/api/' . rawurlencode($path);
if ($query) $url .= '?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986);

$forwardHeaders = [
    'Accept: application/json',
    'Origin: ' . $backendOrigin,
    'X-Forwarded-Host: ' . (string)parse_url($backendOrigin, PHP_URL_HOST),
    'X-Forwarded-Proto: https',
    'User-Agent: SuperITWorld-cPanel-Proxy'
];
foreach (['HTTP_AUTHORIZATION' => 'Authorization', 'CONTENT_TYPE' => 'Content-Type', 'HTTP_COOKIE' => 'Cookie'] as $serverKey => $headerName) {
    if (!empty($_SERVER[$serverKey])) {
        $value = (string)$_SERVER[$serverKey];
        if (preg_match('/[\r\n]/', $value)) proxy_error(400, 'Invalid request header.');
        $forwardHeaders[] = $headerName . ': ' . $value;
    }
}

$responseHeaders = [];
$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => $timeout,
    CURLOPT_HTTPHEADER => $forwardHeaders,
    CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$responseHeaders): int {
        $length = strlen($line);
        $parts = explode(':', $line, 2);
        if (count($parts) === 2) {
            $name = strtolower(trim($parts[0]));
            if (in_array($name, ['content-type', 'cache-control', 'set-cookie', 'retry-after', 'allow', 'location'], true)) {
                $responseHeaders[] = [$name, trim($parts[1])];
            }
        }
        return $length;
    },
]);
if ($method !== 'GET' && $method !== 'HEAD') curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
if ($method === 'HEAD') curl_setopt($ch, CURLOPT_NOBODY, true);
$result = curl_exec($ch);
$status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$curlError = curl_error($ch);
curl_close($ch);
if ($result === false) proxy_error(502, 'Vercel backend is temporarily unavailable.');

http_response_code($status > 0 ? $status : 502);
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
foreach ($responseHeaders as [$name, $value]) {
    header($name . ': ' . $value, $name !== 'set-cookie');
}
if ($method !== 'HEAD' && $result !== '') echo $result;
