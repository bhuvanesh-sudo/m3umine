@echo off
rem Creates "m3umine" shortcuts on your desktop and in the Start menu. Run once.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0create-shortcuts.ps1"
if errorlevel 1 (
  echo Couldn't create the shortcuts. See the message above.
) else (
  echo Done. m3umine is on your desktop and in the Start menu.
  echo To pin it: open Start, find m3umine, right-click it, then choose Pin to Start or Pin to taskbar.
)
pause
