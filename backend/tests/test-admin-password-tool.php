<?php
declare(strict_types=1);

function hashFixture(string $input, int $expected, array $extraArgs = []): string
{
    $process = proc_open(array_merge([PHP_BINARY, __DIR__ . '/../tools/hash-admin-password.php'], $extraArgs),
        [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
    if (!is_resource($process)) { throw new RuntimeException('Could not start offline hash tool'); }
    fwrite($pipes[0], $input);
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    if (proc_close($process) !== $expected || ($expected !== 0 && $stdout !== '')
        || ($expected === 0 && $stderr !== '')) {
        throw new RuntimeException('Unexpected password tool status/output (input omitted)');
    }
    return trim($stdout);
}

foreach (['Fixture unique 16+!', str_repeat('z', 16), str_repeat('z', 72), str_repeat('漢', 6), '  Keep spaces 123456  '] as $valid) {
    $hash = hashFixture($valid . "\r\n", 0);
    if (!password_verify($valid, $hash) || (password_get_info($hash)['options']['cost'] ?? 0) !== 12) {
        throw new RuntimeException('Generated hash did not preserve valid input or expected bcrypt cost');
    }
}
foreach (['', 'short', str_repeat('z', 15), str_repeat('z', 73), "Fixture\tcontrol 123456",
          str_repeat('漢', 25), "Fixture invalid \xff UTF8", "Fixture\0control 123456",
          "Fixture unique 16+!\r", "Fixture unique 16+!\n\n"] as $invalid) {
    hashFixture($invalid, 65);
}
hashFixture('Fixture unique 16+!', 64, ['disallowed-argument']);
echo "Offline admin password tool: 16 cases passed (valid boundaries, UTF-8/bytes/control limits, preserved spaces, no CLI password arguments).\n";
