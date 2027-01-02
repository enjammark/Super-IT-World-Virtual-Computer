<?php
/**
 * Copy to hosting.php and set the canonical backend URL.
 * This file contains no secrets. Keep hosting.php non-public via .htaccess.
 */
return [
    'site_origin' => 'https://superitworld.techitinsights.com',
    'backend_origin' => 'https://super-it-world-vm.vercel.app',
    'request_timeout_seconds' => 55,
    'max_request_bytes' => 1048576,
];
