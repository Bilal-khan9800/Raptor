# Starts Raptor, Node backend, and Vite frontend in separate terminal windows.
# Usage (from AZ3-Smart-Transportation root):
#   npm run start:all
#   powershell -ExecutionPolicy Bypass -File scripts/start-all.ps1

$Root = Split-Path -Parent $PSScriptRoot
$Frontend = Join-Path $Root "frontend-vite"

function Start-ServiceWindow {
    param(
        [string]$Title,
        [string]$WorkingDirectory,
        [string]$Command
    )

    $launch = @"
`$Host.UI.RawUI.WindowTitle = '$Title'
Set-Location '$WorkingDirectory'
Write-Host ''
Write-Host '=== $Title ===' -ForegroundColor Cyan
Write-Host 'Directory: $WorkingDirectory'
Write-Host ''
$Command
"@

    Start-Process powershell -ArgumentList @(
        "-NoExit",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-Command", $launch
    )
}

Write-Host ""
Write-Host "Starting AZ3 local stack in 3 separate windows..." -ForegroundColor Green
Write-Host ""
Write-Host "  Raptor engine  ->  http://127.0.0.1:5003"
Write-Host "  Node backend   ->  http://127.0.0.1:4000"
Write-Host "  Frontend       ->  http://localhost:3001"
Write-Host ""
Write-Host "Wait for Raptor to finish loading GTFS before searching trips."
Write-Host ""

Start-ServiceWindow -Title "AZ3 Raptor (5003)" -WorkingDirectory $Root -Command "npm run raptor:start"
Start-Sleep -Seconds 1
Start-ServiceWindow -Title "AZ3 Backend (4000)" -WorkingDirectory $Root -Command "npm run start:local"
Start-Sleep -Seconds 1
Start-ServiceWindow -Title "AZ3 Frontend (3001)" -WorkingDirectory $Frontend -Command "npm run dev"

Write-Host "All three processes launched." -ForegroundColor Green
Write-Host "Close each window to stop that service." -ForegroundColor DarkGray
Write-Host ""
