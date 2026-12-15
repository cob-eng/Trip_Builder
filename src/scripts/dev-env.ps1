# Activate project-local isolated dev environment for TripBuilderPort
# Usage: . C:\Users\isaac\TripBuilderPort\src\scripts\dev-env.ps1

$ProjectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$DevDir = Join-Path $ProjectRoot '.dev'
$NodeDir = Join-Path $DevDir 'node'
$VenvScripts = Join-Path $DevDir 'venv\Scripts'
$PgBin = Join-Path $DevDir 'pgsql\bin'

$prepend = @()
if (Test-Path $NodeDir) { $prepend += $NodeDir }
if (Test-Path $VenvScripts) { $prepend += $VenvScripts }
if (Test-Path $PgBin) { $prepend += $PgBin }

if ($prepend.Count -gt 0) {
  $env:PATH = ($prepend -join ';') + ';' + $env:PATH
}

# Enforce safe defaults
if (-not $env:REFRESH_PAUSED) { $env:REFRESH_PAUSED = 'true' }
if (-not $env:ENABLE_DEV_VERIFY_ROUTES) { $env:ENABLE_DEV_VERIFY_ROUTES = 'false' }

Write-Host "Activated TripBuilderPort isolated dev environment:"
if (Get-Command node -ErrorAction SilentlyContinue) { Write-Host "  Node:   $(node --version) ($((Get-Command node).Source))" }
if (Get-Command npm -ErrorAction SilentlyContinue)  { Write-Host "  npm:    $(npm --version)" }
if (Get-Command python -ErrorAction SilentlyContinue) { Write-Host "  Python: $(python --version) ($((Get-Command python).Source))" }
if (Get-Command psql -ErrorAction SilentlyContinue) { Write-Host "  psql:   $(psql --version)" }
Write-Host "  REFRESH_PAUSED=$env:REFRESH_PAUSED"
