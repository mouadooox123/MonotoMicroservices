param([string]$JavaBin = 'java')
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$backend = Join-Path $projectRoot 'laravel-backend'
$jar = Join-Path $projectRoot 'analysis-engine/target/analysis-engine.jar'
if (-not (Test-Path -LiteralPath $jar)) { throw 'Construire analysis-engine avec Maven et Java 25.' }
$logs = Join-Path $projectRoot '.local/migration'
New-Item -ItemType Directory -Path $logs -Force | Out-Null
$env:NEONSPLIT_JAVA_BIN = $JavaBin
$env:NEONSPLIT_ENGINE_JAR = $jar
$env:APP_DEBUG = 'false'
$env:QUEUE_CONNECTION = 'database'
$env:DB_QUEUE_RETRY_AFTER = '210'
# SQLite is for this native preview. The Docker setup uses PostgreSQL.
$env:DB_CONNECTION = 'sqlite'
$env:DB_DATABASE = Join-Path $backend 'database/database.sqlite'
$php = (Get-Command php).Source
$node = (Get-Command node).Source
& $php "$backend/artisan" migrate --force
if ($LASTEXITCODE -ne 0) { throw 'Les migrations Laravel ont échoué.' }
$processes = @()
$server = Start-Process -FilePath $php -ArgumentList '-d memory_limit=512M artisan serve --host=127.0.0.1 --port=8087 --no-reload' -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs 'api.log') -RedirectStandardError (Join-Path $logs 'api-error.log')
$processes += @{id=$server.Id; role='Laravel API'}
$worker = Start-Process -FilePath $php -ArgumentList '-d memory_limit=512M artisan queue:work --sleep=1 --tries=1 --timeout=180' -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs 'queue.log') -RedirectStandardError (Join-Path $logs 'queue-error.log')
$processes += @{id=$worker.Id; role='Laravel queue'}
$preview = Start-Process -FilePath $node -ArgumentList 'infrastructure/migration/preview.cjs' -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $logs 'preview.log') -RedirectStandardError (Join-Path $logs 'preview-error.log')
$processes += @{id=$preview.Id; role='React preview'}
$processes | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logs 'processes.json') -Encoding utf8
Write-Output 'Aperçu React inchangé + Laravel sur http://127.0.0.1:8088'
Write-Output "Journaux dans $logs"
