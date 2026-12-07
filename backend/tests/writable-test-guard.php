<?php
declare(strict_types=1);

const WRITABLE_TEST_SUPABASE_URL = 'https://127.0.0.1:54321';
const WRITABLE_TEST_ENVIRONMENT = 'isolated-test';

function writableTestConfigAllowed(array $config): bool
{
    return ($config['url'] ?? null) === WRITABLE_TEST_SUPABASE_URL
        && ($config['environment'] ?? null) === WRITABLE_TEST_ENVIRONMENT
        && is_string($config['secret_key'] ?? null)
        && trim($config['secret_key']) !== '';
}

function refuseWritableTest(): void
{
    fwrite(STDERR, "Blocked: writable tests require explicit opt-in and a disposable loopback Supabase config. See docs/testing.md.\n");
    exit(78);
}

function requireWritableTestTarget(): void
{
    if (PHP_SAPI !== 'cli') {
        http_response_code(404);
        exit;
    }

    if (getenv('YANGHOMESTAY_ALLOW_DISPOSABLE_WRITE_TESTS') !== '1'
        || !is_file(__DIR__ . '/../config.supabase.local.php')) {
        refuseWritableTest();
    }

    // SupabaseClient loads the local file once. Removing all of its config
    // fallback variables makes a missing field fail closed in this process
    // and in each separate worker. Force the exact loopback host to go direct.
    foreach (['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'APP_ENV'] as $name) {
        if (!putenv($name)) {
            refuseWritableTest();
        }
    }
    if (!putenv('NO_PROXY=127.0.0.1') || !putenv('no_proxy=127.0.0.1')) {
        refuseWritableTest();
    }

    require_once __DIR__ . '/../lib/SupabaseClient.php';
    if (!writableTestConfigAllowed(SupabaseClient::config())) {
        refuseWritableTest();
    }
}
