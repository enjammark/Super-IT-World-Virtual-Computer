<?php
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$configFile = __DIR__ . '/config/hosting.php';
if (!is_file($configFile)) {
    http_response_code(503);
    echo json_encode(['ok' => false, 'php' => PHP_VERSION, 'configuration' => 'missing']);
    exit;
}
$config = require $configFile;
$backend = rtrim((string)($config['backend_origin'] ?? ''), '/');
if (!function_exists('curl_init') || !filter_var($backend, FILTER_VALIDATE_URL)) {
    http_response_code(503);
    echo json_encode(['ok' => false, 'php' => PHP_VERSION, 'curl' => function_exists('curl_init'), 'backend' => 'invalid']);
    exit;
}
$ch = curl_init($backend . '/api/auth?config=1');
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 10, CURLOPT_HTTPHEADER => ['Accept: application/json']]);
curl_exec($ch);
$status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
curl_close($ch);
echo json_encode(['ok' => $status === 200 || $status === 503, 'php' => PHP_VERSION, 'curl' => true, 'backend_http_status' => $status]);
