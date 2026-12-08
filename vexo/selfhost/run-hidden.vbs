' Starts the VIBE server with no window.
Set fso = CreateObject("Scripting.FileSystemObject")
kit = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & kit & "\start.ps1""", 0, False
