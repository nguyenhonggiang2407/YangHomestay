param(
  [ValidateRange(1024, 65535)][int]$Port = 18780,
  [string]$XamppRoot = 'C:/xampp'
)
$ErrorActionPreference = 'Stop'
$repository = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
if (Test-Path -LiteralPath (Join-Path $repository 'backend/config.supabase.local.php')) {
  throw 'Local PHP guard checks require a checkout without a Supabase credential file.'
}
$apache = (Resolve-Path -LiteralPath (Join-Path $XamppRoot 'apache')).Path.Replace('\', '/')
$php = (Resolve-Path -LiteralPath (Join-Path $XamppRoot 'php')).Path.Replace('\', '/')
$root = $repository.Replace('\', '/')
$target = Join-Path $repository 'java-backend/target/php-preview'
New-Item -ItemType Directory -Path $target -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $target 'sessions') -Force | Out-Null
$logs = $target.Replace('\', '/')
$configuration = @"
ServerRoot "$apache"
Listen 127.0.0.1:$Port
ServerName 127.0.0.1:$Port
PidFile "$logs/httpd.pid"
LoadModule authz_core_module modules/mod_authz_core.so
LoadModule authz_host_module modules/mod_authz_host.so
LoadModule access_compat_module modules/mod_access_compat.so
LoadModule mime_module modules/mod_mime.so
LoadModule dir_module modules/mod_dir.so
LoadModule rewrite_module modules/mod_rewrite.so
LoadModule headers_module modules/mod_headers.so
LoadModule expires_module modules/mod_expires.so
LoadModule log_config_module modules/mod_log_config.so
LoadModule php_module "$php/php8apache2_4.dll"
PHPIniDir "$php"
php_value session.save_path "$logs/sessions"
TypesConfig conf/mime.types
DocumentRoot "$root"
<Directory "$root">
    Options FollowSymLinks
    AllowOverride All
    Require all granted
</Directory>
<FilesMatch "\.php$">
    SetHandler application/x-httpd-php
</FilesMatch>
ErrorLog "$logs/error.log"
LogLevel warn
LogFormat "%h %l %u %t %r %>s %b" localqa
CustomLog "$logs/access.log" localqa
"@
$config = Join-Path $target 'httpd.conf'
[IO.File]::WriteAllText($config, $configuration, [Text.UTF8Encoding]::new($false))
$httpd = Join-Path $apache 'bin/httpd.exe'
& $httpd -t -f $config
if ($LASTEXITCODE -ne 0) { throw 'Local Apache configuration validation failed.' }
$oldUrl = $env:SUPABASE_URL
$oldKey = $env:SUPABASE_SECRET_KEY
$oldOrigin = $env:APP_URL
try {
  # No production connection settings are inherited by the isolated PHP process.
  $env:SUPABASE_URL = ''
  $env:SUPABASE_SECRET_KEY = ''
  $env:APP_URL = "http://127.0.0.1:$Port"
  $server = Start-Process -FilePath $httpd -ArgumentList @('-f', ('"' + $config + '"'), '-DFOREGROUND') -WindowStyle Hidden -PassThru
  @{ pid = $server.Id; baseUrl = "http://127.0.0.1:$Port"; config = $config } |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $target 'server.json') -Encoding utf8
  Write-Output "LOCAL_PHP_GUARD_PREVIEW http://127.0.0.1:$Port/customer/ (database-backed flows unavailable)"
} finally {
  $env:SUPABASE_URL = $oldUrl
  $env:SUPABASE_SECRET_KEY = $oldKey
  $env:APP_URL = $oldOrigin
}
