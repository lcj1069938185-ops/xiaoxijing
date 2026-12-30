@echo off
setlocal
cd /d "%~dp0"
set "NODEBIN=node"
where node >nul 2>nul
if errorlevel 1 if exist ".qa\node.txt" set /p NODEBIN=<".qa\node.txt"
"%NODEBIN%" server\launch.mjs --open
if errorlevel 1 pause
