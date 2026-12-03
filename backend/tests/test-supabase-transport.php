<?php
declare(strict_types=1);

// Run through run-supabase-transport.py; never load local Supabase configuration.
if (PHP_SAPI !== 'cli') {
    exit(1);
}
if (!function_exists('curl_init')) {
    fwrite(STDERR, "FAIL: CLI PHP with the cURL extension is required\n");
    exit(1);
}
$url = $argv[1] ?? '';
if (!preg_match('#^http://127\.0\.0\.1:([1-9][0-9]{0,4})$#D', $url, $match)
    || (int)$match[1] > 65535) {
    fwrite(STDERR, "FAIL: an explicit 127.0.0.1 loopback URL is required\n");
    exit(1);
}

require_once __DIR__ . '/../lib/SupabaseClient.php';

function expectTransport(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

try {
    $reflection = new ReflectionClass(SupabaseClient::class);
    $client = $reflection->newInstanceWithoutConstructor();
    $constructor = $reflection->getConstructor();
    if (PHP_VERSION_ID < 80100) {
        $constructor->setAccessible(true);
    }
    $constructor->invoke($client, [
        'url' => $url,
        'secret_key' => 'transport-test-dummy-key',
        'environment' => 'test',
    ]);

    $first = $client->select('transport', [
        'select' => 'id', 'filters' => 'step=eq.first', 'count' => true, 'limit' => 2,
    ]);
    expectTransport($first['ok'] && $first['status'] === 200
        && $first['data'] === [['id' => 1]] && $first['error'] === null,
        'first GET response must succeed');
    expectTransport($first['count'] === 7 && ($first['headers']['x-first-only'] ?? null) === 'first',
        'first GET must capture response headers and count');

    $post = $client->insert('transport', ['name' => 'local fixture'], ['select' => 'id']);
    expectTransport($post['ok'] && $post['status'] === 201
        && $post['data'] === [['id' => 2]] && $post['error'] === null,
        'POST response must succeed');
    expectTransport($post['count'] === null && !isset($post['headers']['content-range'])
        && !isset($post['headers']['x-first-only'])
        && ($post['headers']['x-post-only'] ?? null) === 'post',
        'POST must not retain first GET response headers or count');

    $last = $client->select('transport', ['filters' => 'step=eq.after_post']);
    expectTransport($last['ok'] && $last['status'] === 200
        && $last['data'] === [['id' => 3]] && $last['error'] === null,
        'GET after POST response must succeed');
    expectTransport($last['count'] === null && !isset($last['headers']['content-range'])
        && !isset($last['headers']['x-first-only']) && !isset($last['headers']['x-post-only'])
        && ($last['headers']['x-last-only'] ?? null) === 'last',
        'GET after POST must start with fresh response headers and count');

    echo "PASS: response status, data, headers, and counts stay isolated\n";
} catch (Throwable $failure) {
    fwrite(STDERR, 'FAIL: ' . $failure->getMessage() . PHP_EOL);
    exit(1);
}
