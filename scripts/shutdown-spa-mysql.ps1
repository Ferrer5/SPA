param(
    [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$envFile = Join-Path $Root 'backend\.env'
$container = 'spa-mysql84'

if (-not (Test-Path $envFile)) { throw "Missing SPA environment file: $envFile" }

Get-Content -LiteralPath $envFile | ForEach-Object {
    if ($_ -match '^([^#][^=]*)=(.*)$') {
        Set-Item -Path ("Env:{0}" -f $Matches[1]) -Value $Matches[2]
    }
}

docker exec -e "MYSQL_PWD=$($env:SPA_MYSQL_ADMIN_PASSWORD)" $container mysqladmin --protocol=TCP --host=127.0.0.1 --port=3306 --user=$env:SPA_MYSQL_ADMIN_USER shutdown
if ($LASTEXITCODE -ne 0) { throw "Graceful SPA MySQL shutdown failed." }
Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
Write-Output 'SPA MySQL shutdown completed gracefully.'
