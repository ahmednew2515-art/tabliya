# Start Tabliya on a Windows shop computer: .\infra\local.ps1 [-Demo] [-Design baladi|layali|saree3]
param([switch]$Demo, [ValidateSet('baladi', 'layali', 'saree3')][string]$Design = 'baladi')
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$ip = $env:LAN_IP
if (-not $ip) {
  $ip = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress
}
if (-not $ip) { throw 'Could not find the network address. Set $env:LAN_IP and run again.' }

$env:DESIGN = $Design
$env:SEED_DEMO = $Demo.IsPresent.ToString().ToLower()
$env:DEMO_MODE = $env:SEED_DEMO
$env:PUBLIC_WEB_URL = "http://${ip}:3000"
docker compose up -d --build
if ($LASTEXITCODE -ne 0) { throw 'docker compose failed' }

Write-Host 'Waiting for the server...'
foreach ($i in 1..90) {
  try { Invoke-RestMethod 'http://127.0.0.1:4000/health' | Out-Null; break } catch { Start-Sleep 2 }
}
$out = docker compose exec -T api node dist/src/cli/banner.js
$out | Write-Host
if ($out -match 'restaurants: 0') {
  Write-Host 'No restaurant yet. Create it now.'
  $slug = Read-Host 'Short name in English letters (e.g. lamma)'
  $nameAr = Read-Host 'Restaurant name in Arabic'
  $nameEn = Read-Host 'Restaurant name in English'
  $email = Read-Host 'Owner email'
  $env:OWNER_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Owner password (8+ characters)' -AsSecureString)).Password
  docker compose exec -T -e OWNER_PASSWORD api node dist/src/cli/create-restaurant.js $slug $nameAr $nameEn $email
  $env:OWNER_PASSWORD = $null
}
if ($Demo) { Write-Host 'Demo accounts: owner|manager|cashier|kitchen|waiter|driver @lamma.demo, password tabliya123' }
Write-Host 'Stop with: docker compose down'
