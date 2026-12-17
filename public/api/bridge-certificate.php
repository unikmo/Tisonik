<?php
declare(strict_types=1);

// Generate the hosting server's client certificate once, outside all web roots.
// Only the public certificate is returned. The private key never leaves hosting.
header('Content-Type: application/x-pem-file');
header('Cache-Control: no-store');
$directory = dirname(__DIR__, 3) . '/.tisonik-bridge';
if ((!is_dir($directory) && !mkdir($directory, 0700, true)) || !is_writable($directory)) {
    http_response_code(503); exit;
}
$lock = fopen($directory . '/setup.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX)) { http_response_code(503); exit; }
$keyFile = $directory . '/client-key.pem';
$certFile = $directory . '/client-cert.pem';
if (!is_file($keyFile) && !is_file($certFile)) {
    $key = openssl_pkey_new(['private_key_bits' => 3072, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
    $csr = $key ? openssl_csr_new(['commonName' => 'Tisonik hosting bridge'], $key, ['digest_alg' => 'sha256']) : false;
    $cert = $csr ? openssl_csr_sign($csr, null, $key, 3650, ['digest_alg' => 'sha256']) : false;
    if (!$cert || !openssl_pkey_export($key, $private) || !openssl_x509_export($cert, $public)) {
        http_response_code(503); exit;
    }
    umask(0077);
    if (file_put_contents($keyFile, $private, LOCK_EX) === false || file_put_contents($certFile, $public, LOCK_EX) === false) {
        http_response_code(503); exit;
    }
}
if (!is_file($keyFile) || !is_file($certFile)) { http_response_code(503); exit; }
readfile($certFile);

