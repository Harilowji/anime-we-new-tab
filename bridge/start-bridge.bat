@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo [Error] Node.js was not found in PATH. Please install Node.js LTS first.
  pause
  exit /b 1
)

echo Starting Anime WE New Tab Local Bridge...
node "%~dp0server.js"
if errorlevel 1 (
  echo.
  echo [Bridge exited with an error]
  pause
)
