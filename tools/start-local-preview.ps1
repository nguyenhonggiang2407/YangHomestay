param(
  [string]$FrontendRoot = (Split-Path -Parent $PSScriptRoot),
  [ValidateRange(1024, 65535)][int]$Port = 18778,
  [string]$Maven = 'mvn'
)
$ErrorActionPreference = 'Stop'
$repository = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$frontend = (Resolve-Path -LiteralPath $FrontendRoot).Path
$target = Join-Path $repository 'java-backend/target'
New-Item -ItemType Directory -Path $target -Force | Out-Null
$publicRoot = Join-Path $target 'preview-public'
New-Item -ItemType Directory -Path $publicRoot -Force | Out-Null
foreach ($directory in @('customer', 'assets')) {
  $source = Join-Path $frontend $directory
  $destination = Join-Path $publicRoot $directory
  if (!(Test-Path -LiteralPath $source -PathType Container)) { throw "Missing public directory: $source" }
  if (Test-Path -LiteralPath $destination) {
    $existing = Get-Item -LiteralPath $destination -Force
    if ($existing.LinkType -ne 'Junction' -or $existing.Target -ne $source) {
      throw "Existing preview entry has a different target: $destination"
    }
  } else {
    New-Item -ItemType Junction -Path $destination -Target $source | Out-Null
  }
}
Push-Location (Join-Path $repository 'java-backend')
try {
  & $Maven -B -ntp -DskipTests test-compile dependency:build-classpath '-Dmdep.includeScope=test' '-Dmdep.outputFile=target/preview-classpath.txt'
  if ($LASTEXITCODE -ne 0) { throw 'Could not compile the local QA launcher.' }
  $dependencies = (Get-Content -LiteralPath 'target/preview-classpath.txt' -Raw).Trim()
  $classes = (Resolve-Path -LiteralPath 'target/classes').Path
  $testClasses = (Resolve-Path -LiteralPath 'target/test-classes').Path
  & java '-Xms64m' '-Xmx384m' '-XX:ActiveProcessorCount=2' '-cp' "$testClasses;$classes;$dependencies" vn.yang.homestay.PreviewServer $repository $publicRoot $Port
  if ($LASTEXITCODE -ne 0) { throw 'The local QA server exited unexpectedly.' }
} finally {
  Pop-Location
}
