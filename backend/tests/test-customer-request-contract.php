<?php
declare(strict_types=1);

// Runs only PHP request dispatch/validation. No database configuration is used.
require_once __DIR__ . '/../lib/Validation.php';
$checks = 0;
function expectContract(bool $condition, string $message): void
{
    global $checks;
    if (!$condition) {
        fwrite(STDERR, "FAIL: {$message}\n");
        exit(1);
    }
    $checks++;
}

$key = '80ba69b1-2820-4bc1-8a73-578a95ee51e1';
expectContract(Validation::uuidV4('idempotency_key', strtoupper($key)) === $key, 'UUID case canonicalized');
foreach ([null, '', 1, [], true, 'not-a-uuid', $key . "\n", ' ' . $key,
          '80ba69b1-2820-1bc1-8a73-578a95ee51e1', '80ba69b1-2820-4bc1-7a73-578a95ee51e1'] as $invalid) {
    try {
        Validation::uuidV4('idempotency_key', $invalid);
        expectContract(false, 'invalid retry key accepted');
    } catch (ValidationException $error) {
        expectContract(isset($error->errors['idempotency_key']), 'invalid retry key has field error');
    }
}

function dispatch(string $action, string $method, int $expected, string $controller = 'customer-api.php'): void
{
    // argv avoids shell interpolation and invokes the actual controller, rather
    // than reproducing its allowlist in a fake service.
    $source = 'register_shutdown_function(static function () { fwrite(STDERR, "HTTP_STATUS=" . http_response_code()); });'
        . '$_SERVER["REQUEST_METHOD"]=$argv[2]; $_GET["action"]=$argv[3]; require $argv[1];';
    $process = proc_open([PHP_BINARY, '-r', $source, __DIR__ . '/../' . $controller, $method, $action],
        [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    expectContract(is_resource($process), 'PHP dispatch subprocess started');
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    expectContract(proc_close($process) === 0, "{$action} {$method}: controller exited cleanly");
    expectContract($stderr === 'HTTP_STATUS=' . $expected, "{$action} {$method}: expected {$expected}, got {$stderr}");
    $payload = json_decode($stdout, true);
    expectContract(is_array($payload) && ($payload['success'] ?? null) === ($expected < 400), "{$action} {$method}: JSON contract");
}

foreach (['register','login','logout','yangmatch','contact','update-profile','change-password',
          'create-booking','cancel-booking','add-favorite','remove-favorite','create-review'] as $action) {
    dispatch($action, 'GET', 405);
    dispatch($action, 'HEAD', 405);
    dispatch($action, 'POST', 419); // Correct method still requires CSRF before auth/DB.
}
foreach (['get-csrf','check-auth','properties','property-detail','units','unit-detail','units-by-property',
          'availability','booking-quote','get-profile','my-bookings','booking-detail','favorites'] as $action) {
    dispatch($action, 'POST', 405);
}
dispatch('get-csrf', 'GET', 200);
dispatch('unknown-action', 'GET', 404);
foreach (['login','logout','admin-booking-status','admin-booking-payment','admin-review-moderate',
          'admin-contact-status','admin-property-save','admin-property-status','admin-unit-save',
          'admin-unit-status','admin-rate-rule-save','admin-rate-rule-delete','admin-promotion-save',
          'internal-account-save','internal-account-status'] as $action) {
    dispatch($action, 'GET', 405, 'api.php');
    dispatch($action, 'HEAD', 405, 'api.php');
    dispatch($action, 'POST', 419, 'api.php');
}
foreach (['get-csrf','check-auth','dashboard','calendar','revenue','admin-bookings','admin-booking-detail',
          'admin-customers','admin-reviews','admin-contacts','admin-properties','admin-property-get',
          'admin-units','admin-unit-get','admin-rate-rules','admin-promotions','operations-today',
          'internal-accounts','audit-logs','system-settings'] as $action) {
    dispatch($action, 'POST', 405, 'api.php');
}
dispatch('get-csrf', 'GET', 200, 'api.php');
echo "Customer/admin request contract: {$checks} checks passed (UUID validation and actual method/CSRF dispatch; no DB).\n";
