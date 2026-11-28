@echo off
rem Puts a "m3umine" shortcut with its own icon on your desktop. Run once.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d = [Environment]::GetFolderPath('Desktop');" ^
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'm3umine.lnk'));" ^
  "$s.TargetPath = (Join-Path '%~dp0' 'm3umine.cmd');" ^
  "$s.WorkingDirectory = '%~dp0';" ^
  "$s.IconLocation = (Join-Path '%~dp0' 'assets\m3umine.ico');" ^
  "$s.WindowStyle = 7;" ^
  "$s.Description = 'Open m3umine';" ^
  "$s.Save()"
if errorlevel 1 (
  echo Couldn't create the shortcut.
) else (
  echo Done. "m3umine" is on your desktop.
)
pause
