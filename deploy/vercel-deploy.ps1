$ErrorActionPreference = "Stop"
Set-Location "c:\Users\bilal\Desktop\Raptor\Raptor\Frontend"

$projectName = "raptor-bay-area-map"
$mapboxToken = "pk.eyJ1IjoiYWhtYWQtYXNsYW0iLCJhIjoiY2xpaW5iYXI1MXJlNzNmcWY4Y3pxenlsYyJ9.Ua15JiMsRNy3GOcz9cn4dw"
# Update after backend is live on DigitalOcean:
$apiUrl = "https://raptor-api.az3tech.com"

Write-Host "Linking new Vercel project: $projectName"
vercel link --yes --project $projectName 2>&1 | Write-Host

Write-Host "Setting production env vars..."
$mapboxToken | vercel env add VITE_MAPBOX_TOKEN production --force 2>&1 | Write-Host
$apiUrl | vercel env add VITE_RAPTOR_API_URL production --force 2>&1 | Write-Host

Write-Host "Building and deploying to production..."
vercel deploy --prod --yes 2>&1 | Write-Host

Write-Host "Done."
