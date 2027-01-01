<?php
declare(strict_types=1);

// Same-origin bridge to the authenticated VPS origin. Only the public routes
// needed by this site are forwarded; admin and cron routes stay private.
$path = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH);
if (!is_string($path) || !preg_match('#^/api/(health|pilot-requests|v1/stays/(?:connect|exchange|logout|portal|session|submit)|portal/(?:session|overview|stays|configuration|auth/(?:login|logout|register|verify|resend)))/?$#D', $path, $match)) {
    http_response_code(404);
    exit;
}
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if (!in_array($method, ['GET', 'HEAD', 'POST', 'OPTIONS'], true)) {
    header('Allow: GET, HEAD, POST, OPTIONS');
    http_response_code(405);
    exit;
}
$length = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($length > 16000) {
    http_response_code(413);
    exit;
}
$body = file_get_contents('php://input', false, null, 0, 16001);
if ($body === false || strlen($body) > 16000) {
    http_response_code(413);
    exit;
}
$headers = [];
foreach (['CONTENT_TYPE' => 'Content-Type', 'HTTP_ORIGIN' => 'Origin', 'HTTP_ACCEPT' => 'Accept'] as $source => $name) {
    $value = $_SERVER[$source] ?? '';
    if ($value !== '' && !preg_match('/[\r\n]/', $value)) $headers[] = $name . ': ' . $value;
}
$client = $_SERVER['REMOTE_ADDR'] ?? '';
if (!filter_var($client, FILTER_VALIDATE_IP)) { http_response_code(400); exit; }
$headers[] = 'X-Tisonik-Client-IP: ' . $client;
if (str_starts_with($match[1], 'v1/stays/')) {
    $cookie = $_COOKIE['tsk_stay'] ?? '';
    if (is_string($cookie) && preg_match('/^[A-Za-z0-9._-]{1,400}$/D', $cookie)) $headers[] = 'Cookie: tsk_stay=' . $cookie;
    $authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (is_string($authorization) && preg_match('/^Bearer [A-Za-z0-9._-]{1,4000}$/D', $authorization)) $headers[] = 'Authorization: ' . $authorization;
}
if (str_starts_with($match[1], 'portal/')) {
    $cookie = $_COOKIE['tsk_portal'] ?? '';
    if (is_string($cookie) && preg_match('/^[A-Za-z0-9._-]{1,400}$/D', $cookie)) $headers[] = 'Cookie: tsk_portal=' . $cookie;
}
$url = 'https://api-origin.tisonik.com/api/' . $match[1];
if ($match[1] === 'health' && ($_SERVER['QUERY_STRING'] ?? '') === 'deep=1') $url .= '?deep=1';
if ($match[1] === 'portal/auth/verify' && is_string($_SERVER['QUERY_STRING'] ?? null) && preg_match('/^(?:token|verify)=[A-Za-z0-9._-]{20,200}$/D', $_SERVER['QUERY_STRING'])) {
    $url .= '?' . $_SERVER['QUERY_STRING'];
}
if (!function_exists('curl_init')) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo '{"error":"enquiry_temporarily_unavailable"}';
    exit;
}
$responseHeaders = [];
$certificateDirectory = dirname(__DIR__, 3) . '/.tisonik-bridge';
if (!is_readable($certificateDirectory . '/client-cert.pem') || !is_readable($certificateDirectory . '/client-key.pem')) {
    http_response_code(503); header('Cache-Control: no-store'); exit;
}
$curl = curl_init($url);
curl_setopt_array($curl, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT => 20,
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_SSL_VERIFYHOST => 2,
    CURLOPT_SSLCERT => $certificateDirectory . '/client-cert.pem',
    CURLOPT_SSLKEY => $certificateDirectory . '/client-key.pem',
    CURLOPT_HTTPHEADER => $headers,
    CURLOPT_HEADERFUNCTION => static function ($handle, $line) use (&$responseHeaders) {
        $parts = explode(':', trim($line), 2);
        if (count($parts) === 2 && in_array(strtolower($parts[0]), ['content-type', 'allow', 'cache-control', 'set-cookie'], true)) {
            $responseHeaders[strtolower($parts[0])] = trim($parts[1]);
        }
        return strlen($line);
    },
]);
if ($method === 'POST') curl_setopt($curl, CURLOPT_POSTFIELDS, $body);
if ($method === 'HEAD') curl_setopt($curl, CURLOPT_NOBODY, true);
$response = curl_exec($curl);
$status = (int) curl_getinfo($curl, CURLINFO_HTTP_CODE);
curl_close($curl);
if ($response === false || $status < 100 || $status > 599) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo '{"error":"enquiry_temporarily_unavailable"}';
    exit;
}
http_response_code($status);
foreach ($responseHeaders as $name => $value) header($name . ': ' . $value);
if ($method !== 'HEAD') echo $response;

