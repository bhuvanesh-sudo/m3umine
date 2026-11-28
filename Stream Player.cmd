@echo off
rem Stream Player launcher: double-click to start the player and open it in Chrome.
rem Closing the player window stops everything.
title Stream Player
cd /d "%~dp0"

rem Run minimized so only the player window is in the way.
if /i not "%~1"=="run" (
  start "Stream Player" /min cmd /c ""%~f0" run"
  exit /b
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed. Install it from https://nodejs.org and run Stream Player again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo First run: installing. This takes a minute...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo Install failed. See the messages above.
    pause
    exit /b 1
  )
)

call npm run app --silent
if errorlevel 1 (
  echo The player stopped with an error. See the messages above.
  pause
)
