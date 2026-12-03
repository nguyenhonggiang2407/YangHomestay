<?php
declare(strict_types=1);

// Only invalid inputs are exercised: no Supabase instance or network is used.
require_once __DIR__ . '/../services/YangMatchService.php';
$service = (new ReflectionClass(YangMatchService::class))->newInstanceWithoutConstructor();
$failed = 0;
foreach (['unsupported-region', 'Tây Hồ&status=eq.inactive', ['Tây Hồ'], 12] as $district) {
    try {
        $result = $service->match(['district' => $district]);
        $ok = ($result['status'] ?? null) === 422 && ($result['success'] ?? true) === false;
    } catch (Throwable $failure) {
        $ok = false;
    }
    echo ($ok ? 'PASS' : 'FAIL') . ': invalid district rejected before database access' . PHP_EOL;
    if (!$ok) $failed++;
}
exit($failed === 0 ? 0 : 1);
