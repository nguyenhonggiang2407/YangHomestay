<?php
declare(strict_types=1);

// Offline CLI helper: never reads configuration or connects to the database.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
if ($argc !== 1 || (function_exists('stream_isatty') && stream_isatty(STDIN))) {
    fwrite(STDERR, "Pipe a password from a secure prompt through standard input; do not use command arguments.\n");
    exit(64);
}
$password = stream_get_contents(STDIN, 1024);
$password = $password === false ? '' : $password;
// Accept one pipeline terminator, without silently stripping password data.
if (str_ends_with($password, "\r\n")) {
    $password = substr($password, 0, -2);
} elseif (str_ends_with($password, "\n")) {
    $password = substr($password, 0, -1);
}
if (strlen($password) < 16 || strlen($password) > 72 || preg_match('//u', $password) !== 1
    || preg_match('/[\x00-\x1f\x7f]/', $password)) {
    fwrite(STDERR, "Use a unique password of 16 to 72 UTF-8 bytes without control characters.\n");
    exit(65);
}
echo password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]) . PHP_EOL;
$password = '';
