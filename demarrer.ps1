# Lance le quiz avec Docker en donnant au conteneur l'adresse IP du PC sur le Wi-Fi :
# Docker ne la voit pas lui-même, et c'est elle qui va dans le QR code des joueurs.
Set-Location $PSScriptRoot

# Carte réseau active qui a une passerelle (la box) : c'est l'adresse joignable par les téléphones.
$config = Get-NetIPConfiguration -ErrorAction SilentlyContinue |
  Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } |
  Select-Object -First 1
$ip = if ($config) { @($config.IPv4Address)[0].IPAddress } else { $null }

if ($ip) {
  $url = "http://${ip}:3000"
  # Lu automatiquement par docker compose (aussi lors d'un « docker compose up » manuel).
  Set-Content -Path .env -Value "PUBLIC_URL=$url" -Encoding ascii
  Write-Host "Adresse des joueurs : $url"
} else {
  Write-Host "Adresse IP du PC introuvable : le QR code apparaitra des qu'un appareil ouvrira l'application via l'IP du PC."
}

docker compose up -d --build --force-recreate
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "Quiz lance. Tele : http://localhost:3000/tele"
