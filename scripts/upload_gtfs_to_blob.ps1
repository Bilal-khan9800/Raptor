# Upload GTFS files individually to Vercel Blob (one blob per CSV file).
# Requires: vercel CLI logged in, BLOB_READ_WRITE_TOKEN on the linked project.
#
# Usage (from repo root):
#   powershell -ExecutionPolicy Bypass -File scripts/upload_gtfs_to_blob.ps1

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$GtfsDir = Join-Path $Root "backend\gtfs_data"
$Prefix = "gtfs"

if (-not (Test-Path $GtfsDir)) {
    throw "GTFS folder not found: $GtfsDir"
}

$operators = Get-ChildItem $GtfsDir -Directory
if ($operators.Count -eq 0) {
    throw "No operator folders in $GtfsDir"
}

Set-Location $Root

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

$uploaded = 0
$failed = 0
$baseUrl = $null

Write-Host "Uploading GTFS files from $($operators.Count) operators (prefix: $Prefix/) ..."

foreach ($op in $operators) {
    $files = Get-ChildItem $op.FullName -File
    foreach ($file in $files) {
        $pathname = "$Prefix/$($op.Name)/$($file.Name)"
        Write-Host "  -> $pathname"
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        $output = vercel blob put $file.FullName --pathname $pathname --access private --rw-token $env:BLOB_READ_WRITE_TOKEN 2>&1 | Out-String
        $exit = $LASTEXITCODE
        $ErrorActionPreference = $prevEap
        if ($exit -ne 0) {
            $output | Write-Host
            $failed++
            continue
        }
        $uploaded++
        if (-not $baseUrl) {
            $match = [regex]::Match(($output | Out-String), 'https://[^\s]+\.private\.blob\.vercel-storage\.com')
            if ($match.Success) {
                $baseUrl = $match.Value
            }
        }
    }
}

Write-Host ""
Write-Host "Uploaded $uploaded file(s), failed $failed."

if (-not $baseUrl) {
    $baseUrl = "https://3epwo8trmijklcoa.private.blob.vercel-storage.com"
    Write-Host "Could not detect blob base URL from output; using $baseUrl"
}

Write-Host "Setting GTFS_BLOB_BASE_URL and GTFS_BLOB_PREFIX on Vercel..."
$baseUrl | vercel env add GTFS_BLOB_BASE_URL production --force 2>&1 | Write-Host
$Prefix | vercel env add GTFS_BLOB_PREFIX production --force 2>&1 | Write-Host

Write-Host ""
Write-Host "Done. Redeploy so the backend picks up GTFS_BLOB_BASE_URL."
Write-Host "Base URL: $baseUrl"
Write-Host "Prefix:   $Prefix"
