@echo off
chcp 65001 >nul
echo Stopping VIBE server... / عم نوقف سيرفر VIBE...
schtasks /End /TN "VIBE Server" >nul 2>&1
powershell.exe -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*%~dp0*' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo Stopped. It starts again next time you sign in to Windows. To turn that off: schtasks /Delete /TN "VIBE Server" /F
echo وقف. رح يرجع يشتغل لما تفوت على الويندوز. لتلغي هالشي: schtasks /Delete /TN "VIBE Server" /F
pause
