param(
    [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
)

$container = 'spa-mysql84'
$envFile = Join-Path $Root 'backend\.env'

if (-not (Test-Path $envFile)) { throw "Missing SPA environment file: $envFile" }

Get-Content -LiteralPath $envFile | ForEach-Object {
    if ($_ -match '^([^#][^=]*)=(.*)$') {
        Set-Item -Path ("Env:{0}" -f $Matches[1]) -Value $Matches[2]
    }

    $env:MYSQL_PWD = $env:MYSQL_PASSWORD
}

docker start $container | Out-Null
if ($LASTEXITCODE -ne 0) { throw "SPA MySQL Docker container could not start." }

$env:MYSQL_PWD = $env:MYSQL_PASSWORD
for ($attempt = 0; $attempt -lt 60; $attempt++) {
    docker exec -e "MYSQL_PWD=$($env:MYSQL_PASSWORD)" $container mysql -uspa_app -e 'SELECT 1;' 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
        Write-Output "SPA MySQL container started."
        exit 0
    }
    Start-Sleep -Seconds 1
}

throw "SPA MySQL did not become ready within 60 seconds."
