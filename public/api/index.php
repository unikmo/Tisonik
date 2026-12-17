<?php
declare(strict_types=1);

// Same-origin bridge for the health and enquiry routes only. Other API routes
// remain unexposed until client identity and session routing are verified.
$path = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH);
if (!is_string($path) || !preg_match('#^/api/(health|pilot-requests)/?$#D', $path, $match)) {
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
$url = 'https://api-origin.tisonik.com/api/' . $match[1];
if ($match[1] === 'health' && ($_SERVER['QUERY_STRING'] ?? '') === 'deep=1') $url .= '?deep=1';
if (!function_exists('curl_init')) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo '{"error":"enquiry_temporarily_unavailable"}';
    exit;
}
$responseHeaders = [];
$curl = curl_init($url);
curl_setopt_array($curl, [
    CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT => 20,
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_SSL_VERIFYHOST => 2,
    CURLOPT_HTTPHEADER => $headers,
    CURLOPT_HEADERFUNCTION => static function ($handle, $line) use (&$responseHeaders) {
        $parts = explode(':', trim($line), 2);
        if (count($parts) === 2 && in_array(strtolower($parts[0]), ['content-type', 'allow', 'cache-control'], true)) {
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
