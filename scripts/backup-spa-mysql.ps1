param(
    [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path,
    [string]$Destination = (Join-Path $Root 'backups\logical')
)
$ErrorActionPreference = 'Stop'
$python = Join-Path $Root 'backend\.venv\Scripts\python.exe'
& $python (Join-Path $PSScriptRoot 'spa_backup.py') backup --destination $Destination
if ($LASTEXITCODE -ne 0) { throw "SPA logical backup failed." }
