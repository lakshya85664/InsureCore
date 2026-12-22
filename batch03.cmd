@echo off
setlocal
cd /d "%~dp0"
node scripts\drill.mjs
exit /b %errorlevel%
