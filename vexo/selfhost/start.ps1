# Runs the VIBE server and the Cloudflare tunnel, and brings either back if it stops.
$Kit = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Kit
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
$logs = Join-Path $Kit 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
function Up($exe, $argList, $name) {
  Start-Process -FilePath $exe -ArgumentList $argList -WorkingDirectory $Kit -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $logs "$name.log") -RedirectStandardError (Join-Path $logs "$name.err.log")
}
$node = (Get-Command node).Source
$cf = (Get-Command cloudflared).Source
$srv = $null; $tun = $null
while ($true) {
  if (-not $srv -or $srv.HasExited) { $srv = Up $node "`"$Kit\server.mjs`"" 'server' }
  if (Test-Path (Join-Path $Kit 'config.yml')) {
    if (-not $tun -or $tun.HasExited) { $tun = Up $cf "tunnel --no-autoupdate --config `"$Kit\config.yml`" run" 'tunnel' }
  }
  Start-Sleep 10
}
