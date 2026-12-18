param(
    [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path,
    [string]$Destination = (Join-Path $Root 'backups\logical')
)

$envFile = Join-Path $Root 'backend\.env'
$container = 'spa-mysql84'

Get-Content -LiteralPath $envFile | ForEach-Object {
    if ($_ -match '^([^#][^=]*)=(.*)$') {
        Set-Item -Path ("Env:{0}" -f $Matches[1]) -Value $Matches[2]
    }
}

New-Item -ItemType Directory -Path $Destination -Force | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$file = Join-Path $Destination "spa-backup-$stamp.sql"
$env:MYSQL_PWD = $env:SPA_MYSQL_ADMIN_PASSWORD
docker exec -e "MYSQL_PWD=$($env:SPA_MYSQL_ADMIN_PASSWORD)" $container mysqldump --protocol=TCP --host=127.0.0.1 --port=3306 --user=$env:SPA_MYSQL_ADMIN_USER --no-tablespaces --routines --triggers --single-transaction --databases spa_dev spa_test > $file
if ($LASTEXITCODE -ne 0) { throw "SPA logical backup failed." }
Remove-Item Env:MYSQL_PWD
Write-Output $file
