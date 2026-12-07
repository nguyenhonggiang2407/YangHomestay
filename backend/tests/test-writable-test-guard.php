<?php
declare(strict_types=1);

require_once __DIR__ . '/writable-test-guard.php';

function expectGuard(bool $value, string $message): void
{
    if (!$value) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
}

$config = [
    'url' => 'https://127.0.0.1:54321',
    'environment' => 'isolated-test',
    'secret_key' => 'only-a-test-fixture',
];

expectGuard(writableTestConfigAllowed($config), 'exact disposable target accepted');
foreach ([
    [],
    array_replace($config, ['url' => 'https://example.invalid']),
    array_replace($config, ['url' => 'https://localhost:54321']),
    array_replace($config, ['url' => 'https://127.0.0.1:54322']),
    array_replace($config, ['url' => 'http://127.0.0.1:54321']),
    array_replace($config, ['url' => 'https://127.0.0.1:54321/']),
    array_replace($config, ['environment' => 'production']),
    array_replace($config, ['secret_key' => ' ']),
] as $badConfig) {
    expectGuard(!writableTestConfigAllowed($badConfig), 'non-exact/partial config rejected');
}

// Each actual CLI entry point, including direct worker invocation, refuses
// before loading the app when the opt-in is off.
foreach ([
    [__DIR__ . '/live-test.php'],
    [__DIR__ . '/concurrency-test.php'],
    [__DIR__ . '/concurrency-test.php', '--worker', '1', 'A', '2030-01-01', '2030-01-04'],
] as $args) {
    $spec = [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $child = proc_open(array_merge([PHP_BINARY], $args), $spec, $pipes, null, [
        'YANGHOMESTAY_ALLOW_DISPOSABLE_WRITE_TESTS' => '0',
        'SUPABASE_URL' => 'https://example.invalid',
        'SUPABASE_SECRET_KEY' => 'only-a-test-fixture',
        'APP_ENV' => 'production',
    ]);
    expectGuard(is_resource($child), 'could start CLI process');
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    expectGuard(proc_close($child) === 78, 'CLI refuses unopted mutation');
    expectGuard($stdout === '' && str_contains($stderr, 'Blocked:'), 'CLI stops before suite output');
}

// An explicit opt-in still cannot fill a partial file from deployment env.
// Copy only the guard/config loader into a new directory; this launcher has
// no application bootstrap or request code and therefore cannot use a DB.
$root = sys_get_temp_dir() . '/yanghomestay-guard-' . bin2hex(random_bytes(8));
expectGuard(mkdir($root, 0700), 'made isolated config fixture');
try {
    expectGuard(mkdir($root . '/tests', 0700) && mkdir($root . '/lib', 0700), 'made fixture directories');
    expectGuard(copy(__DIR__ . '/writable-test-guard.php', $root . '/tests/writable-test-guard.php'), 'copied guard');
    expectGuard(copy(__DIR__ . '/../lib/SupabaseClient.php', $root . '/lib/SupabaseClient.php'), 'copied config loader');
    expectGuard(copy(__DIR__ . '/../lib/Security.php', $root . '/lib/Security.php'), 'copied config loader dependency');
    $fixture = $config;
    unset($fixture['secret_key']);
    expectGuard(file_put_contents($root . '/config.supabase.local.php', '<?php return ' . var_export($fixture, true) . ';') !== false, 'wrote partial config');
    $cli = 'require $argv[1]; requireWritableTestTarget();';
    $child = proc_open([PHP_BINARY, '-r', $cli, $root . '/tests/writable-test-guard.php'], $spec, $pipes, null, [
        'YANGHOMESTAY_ALLOW_DISPOSABLE_WRITE_TESTS' => '1',
        'SUPABASE_SECRET_KEY' => 'unsafe-fallback-fixture',
    ]);
    expectGuard(is_resource($child), 'started isolated config check');
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    expectGuard(proc_close($child) === 78, 'missing config field cannot use fallback');
    expectGuard($stdout === '' && str_contains($stderr, 'Blocked:'), 'partial config stops at guard');
} finally {
    foreach (['config.supabase.local.php', 'tests/writable-test-guard.php', 'lib/SupabaseClient.php', 'lib/Security.php'] as $file) {
        if (is_file($root . '/' . $file)) {
            unlink($root . '/' . $file);
        }
    }
    foreach (['tests', 'lib', ''] as $dir) {
        if (is_dir($root . '/' . $dir)) {
            rmdir($root . '/' . $dir);
        }
    }
}

echo "Writable test guard: 9 config cases, 3 actual entry points, and 1 opt-in fallback refusal passed.\n";
