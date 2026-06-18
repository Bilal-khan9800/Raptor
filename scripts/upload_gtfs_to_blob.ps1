# Upload local GTFS data to Vercel Blob (run once after updating feeds).
# Requires: vercel CLI logged in, BLOB_READ_WRITE_TOKEN on the linked project.
#
# Usage (from repo root):
#   powershell -ExecutionPolicy Bypass -File scripts/upload_gtfs_to_blob.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$GtfsDir = Join-Path $Root "backend\gtfs_data"
$ZipPath = Join-Path $env:TEMP "raptor-gtfs_data.zip"

if (-not (Test-Path $GtfsDir)) {
    throw "GTFS folder not found: $GtfsDir"
}

$operators = (Get-ChildItem $GtfsDir -Directory).Count
if ($operators -eq 0) {
    throw "No operator folders in $GtfsDir"
}

Write-Host "Zipping $operators operator folders from $GtfsDir ..."
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Compress-Archive -Path (Join-Path $GtfsDir "*") -DestinationPath $ZipPath -CompressionLevel Optimal

$sizeMb = [math]::Round((Get-Item $ZipPath).Length / 1MB, 1)
Write-Host "Archive size: ${sizeMb} MB"

Set-Location $Root

# Pull blob token from linked Vercel project if not already in env.
if (-not $env:BLOB_READ_WRITE_TOKEN) {
    vercel env pull .env.vercel.local --yes | Out-Null
    Get-Content .env.vercel.local | ForEach-Object {
        if ($_ -match '^BLOB_READ_WRITE_TOKEN="(.+)"$') {
            $env:BLOB_READ_WRITE_TOKEN = $Matches[1]
        }
    }
}

if (-not $env:BLOB_READ_WRITE_TOKEN) {
    throw "BLOB_READ_WRITE_TOKEN not found. Link the raptor Vercel project first."
}

Write-Host "Uploading to Vercel Blob as gtfs_data.zip ..."
$output = vercel blob put $ZipPath --pathname gtfs_data.zip --access private --rw-token $env:BLOB_READ_WRITE_TOKEN 2>&1
$output | Write-Host

$blobUrl = ($output | Select-String -Pattern 'https://[^\s]+\.private\.blob\.vercel-storage\.com/[^\s]+' | Select-Object -First 1).Matches.Value
if (-not $blobUrl) {
    $blobUrl = ($output | Select-String -Pattern 'https://[^\s]+' | Select-Object -Last 1).Matches.Value
}

if (-not $blobUrl) {
    throw "Could not parse blob URL from upload output. Set GTFS_BLOB_URL manually in Vercel."
}

Write-Host ""
Write-Host "Blob URL: $blobUrl"
Write-Host "Setting GTFS_BLOB_URL on Vercel (production + preview)..."
$blobUrl | vercel env add GTFS_BLOB_URL production --force 2>&1 | Write-Host
$blobUrl | vercel env add GTFS_BLOB_URL preview --force 2>&1 | Write-Host
$blobUrl | vercel env add GTFS_BLOB_URL development --force 2>&1 | Write-Host

Remove-Item $ZipPath -Force -ErrorAction SilentlyContinue
Write-Host "Done. Redeploy so the backend picks up GTFS_BLOB_URL."
