@echo off
rem Puts a "Stream Player" shortcut with its own icon on your desktop. Run once.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$d = [Environment]::GetFolderPath('Desktop');" ^
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $d 'Stream Player.lnk'));" ^
  "$s.TargetPath = (Join-Path '%~dp0' 'Stream Player.cmd');" ^
  "$s.WorkingDirectory = '%~dp0';" ^
  "$s.IconLocation = (Join-Path '%~dp0' 'assets\stream-player.ico');" ^
  "$s.WindowStyle = 7;" ^
  "$s.Description = 'Open the stream player';" ^
  "$s.Save()"
if errorlevel 1 (
  echo Couldn't create the shortcut.
) else (
  echo Done. "Stream Player" is on your desktop.
)
pause
