# VIBE server setup for Windows: makes this computer the host of the VIBE website on your
# own domain, through Cloudflare Tunnel (no ports opened on the router). Run it from
# "Setup VIBE Server (Windows).bat". Safe to run again: it reuses what is already set up.
$ErrorActionPreference = 'Stop'
$Kit = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Kit
function Say($en, $ar) { Write-Host ''; Write-Host "  $en" -ForegroundColor Cyan; Write-Host "  $ar" -ForegroundColor DarkCyan }
function Fail($en, $ar) { Write-Host ''; Write-Host "  $en" -ForegroundColor Red; Write-Host "  $ar" -ForegroundColor Red; Read-Host '  Press Enter to close'; exit 1 }
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User') }
function Need($cmd, $id, $name) {
  if (Get-Command $cmd -ErrorAction SilentlyContinue) { return }
  Say "Installing $name..." "عم نثبّت $name..."
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { Fail "winget is missing. Install $name yourself, then run this again." "winget مش موجود. ثبّت $name بإيدك وبعدين شغّل هاد مرة ثانية." }
  winget install --id $id -e --accept-source-agreements --accept-package-agreements --silent | Out-Host
  RefreshPath
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) { Fail "$name did not install. Close this window and run it again." "$name ما تثبّت. سكّر الشباك وشغّله مرة ثانية." }
}

Write-Host ''
Write-Host '  ==== VIBE server ====' -ForegroundColor Yellow
Say 'This computer will host the VIBE website on your domain.' 'هالجهاز رح يصير الهوست لموقع VIBE على الدومين تبعك.'

Need 'node' 'OpenJS.NodeJS.LTS' 'Node.js'
Need 'cloudflared' 'Cloudflare.cloudflared' 'Cloudflare Tunnel (cloudflared)'

# ---------- the address ----------
$cfgFile = Join-Path $Kit 'settings.json'
$saved = if (Test-Path $cfgFile) { Get-Content $cfgFile -Raw | ConvertFrom-Json } else { $null }
$hostName = ''
while ($hostName -notmatch '^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$') {
  $hint = if ($saved) { " [$($saved.host)]" } else { ' (e.g. vibe.example.com)' }
  Say "The address for VIBE$hint" "العنوان اللي بدك VIBE يفتح عليه$hint"
  $hostName = (Read-Host '  >').Trim().ToLower() -replace '^https?://', '' -replace '/.*$', ''
  if (-not $hostName -and $saved) { $hostName = $saved.host }
}

# ---------- Cloudflare ----------
$cfDir = Join-Path $env:USERPROFILE '.cloudflared'
if (-not (Test-Path (Join-Path $cfDir 'cert.pem'))) {
  Say 'A browser opens: sign in to Cloudflare and pick your domain.' 'رح يفتح المتصفح: سجّل دخول على Cloudflare واختار الدومين تبعك.'
  cloudflared tunnel login | Out-Host
  if (-not (Test-Path (Join-Path $cfDir 'cert.pem'))) { Fail 'Cloudflare sign-in did not finish.' 'تسجيل الدخول على Cloudflare ما كمل.' }
}
$tunnels = cloudflared tunnel list -o json 2>$null | ConvertFrom-Json
$t = $tunnels | Where-Object { $_.name -eq 'vibe' -and -not $_.deleted_at } | Select-Object -First 1
if (-not $t) {
  Say 'Creating the tunnel...' 'عم نعمل النفق (tunnel)...'
  cloudflared tunnel create vibe | Out-Host
  $t = (cloudflared tunnel list -o json | ConvertFrom-Json) | Where-Object { $_.name -eq 'vibe' } | Select-Object -First 1
}
if (-not $t) { Fail 'Could not create the tunnel.' 'ما قدرنا نعمل النفق.' }
$cred = Join-Path $cfDir "$($t.id).json"
if (-not (Test-Path $cred)) { Fail "The tunnel's key file is missing ($cred). Delete the tunnel 'vibe' in Cloudflare and run this again." "ملف مفتاح النفق مش موجود. احذف النفق vibe من Cloudflare وشغّل هاد مرة ثانية." }
Say "Pointing $hostName at this computer..." "عم نربط $hostName بهالجهاز..."
cloudflared tunnel route dns -f vibe $hostName | Out-Host

@"
tunnel: $($t.id)
credentials-file: $cred
ingress:
  - hostname: $hostName
    service: http://127.0.0.1:8090
  - service: http_status:404
"@ | Set-Content -Encoding UTF8 (Join-Path $Kit 'config.yml')
@{ host = $hostName; tunnel = $t.id } | ConvertTo-Json | Set-Content -Encoding UTF8 $cfgFile

# ---------- start with Windows ----------
Say 'Starting VIBE server with Windows (hidden, in the background)...' 'عم نخلي سيرفر VIBE يشتغل مع الويندوز (مخفي بالخلفية)...'
$vbs = Join-Path $Kit 'run-hidden.vbs'
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument "`"$vbs`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName 'VIBE Server' -Action $action -Trigger $trigger -Settings $settings -Description 'Hosts the VIBE website on this computer' -Force | Out-Null

$ans = Read-Host "`n  Keep this computer awake while plugged in, so VIBE stays online? / تخلي الجهاز ما ينام وهو على الشاحن عشان يضل الموقع شغال؟ (Y/n)"
if ($ans -notmatch '^[nN]') { powercfg /change standby-timeout-ac 0; powercfg /change hibernate-timeout-ac 0 }

Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like "*$Kit*" -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-ScheduledTask -TaskName 'VIBE Server'

Say 'Waiting for VIBE to come online...' 'عم نستنى الموقع يشتغل...'
$ok = $false
for ($i = 0; $i -lt 40 -and -not $ok; $i++) {
  Start-Sleep 3
  try { $r = Invoke-WebRequest "https://$hostName/" -UseBasicParsing -TimeoutSec 10; $ok = $r.StatusCode -eq 200 -and $r.Content -match '<div id="root"' } catch { }
}
if ($ok) {
  Say "Done! VIBE is live at https://$hostName" "خلصنا! VIBE شغّال على https://$hostName"
  Start-Process "https://$hostName"
} else {
  Say "Set up, but https://$hostName is not answering yet. New addresses can take a few minutes. See logs\ in this folder." "كل شي تركّب، بس https://$hostName لسا ما رد. العناوين الجديدة ممكن تاخد كم دقيقة. شوف مجلد logs هون."
}
Say "One more step for sign-in: Firebase console > Authentication > Settings > Authorized domains > Add domain > $hostName" "خطوة أخيرة عشان تسجيل الدخول: Firebase console > Authentication > Settings > Authorized domains > Add domain > $hostName"
Read-Host "`n  Press Enter to close"
