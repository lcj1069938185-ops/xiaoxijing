$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$portNumber = 5173
if (Test-Path -LiteralPath '.env') {
  foreach ($line in Get-Content -LiteralPath '.env') {
    if ($line -match '^PORT=(\d+)$') { $portNumber = [int]$Matches[1] }
  }
}
$address = "http://127.0.0.1:$portNumber"
try {
  $current = Invoke-RestMethod "$address/api/state" -TimeoutSec 2
  if ($current.profile -and $null -ne $current.devices) {
    Start-Process -FilePath $address
    exit 0
  }
} catch {}
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if ($nodeCommand) {
  $runtime = $nodeCommand.Source
} elseif (Test-Path -LiteralPath '.tools/node-path.txt') {
  $runtime = (Get-Content -LiteralPath '.tools/node-path.txt' -Raw -Encoding UTF8).Trim()
}
if (!$runtime -or !(Test-Path -LiteralPath $runtime)) { throw 'Please install Node.js 22.13+ and run npm ci and npm run build.' }
if (!(Test-Path -LiteralPath 'dist/index.html') -or !(Test-Path -LiteralPath 'node_modules/express')) { throw 'Run npm ci and npm run build first.' }
$server = Start-Process -WindowStyle Hidden -FilePath $runtime -ArgumentList 'server/index.mjs' -PassThru
try {
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    Start-Sleep -Milliseconds 400
    if ($server.HasExited) { throw 'Server failed. Run node server/index.mjs for details.' }
    try {
      $state = Invoke-RestMethod "$address/api/state" -TimeoutSec 6
      if ($state.profile) { break }
    } catch {}
  }
  if (!$state.profile) { throw 'Server unavailable.' }
  Start-Process -FilePath $address
  Write-Host 'Press Enter to stop the server.'
  [void](Read-Host)
} finally {
  if (!$server.HasExited) { $server.Kill() }
}
