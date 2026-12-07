@echo off
title VIBE Remote
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   VIBE Remote needs Node.js. Install the LTS version from https://nodejs.org
  echo   then open this file again.
  echo.
  start https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo   First run: installing VIBE Remote. This takes a minute...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 ( pause & exit /b 1 )
)
node helper.mjs %*
pause
