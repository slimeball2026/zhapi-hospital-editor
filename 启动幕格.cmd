@echo off
setlocal
cd /d "%~dp0"
title MuGe Editor
chcp 65001 >nul 2>&1
set "NODE=%~dp0runtime\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" "%~dp0launcher.cjs"
if errorlevel 1 (
  echo.
  pause
)
endlocal
