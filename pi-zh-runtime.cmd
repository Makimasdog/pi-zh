@echo off
node "%~dp0runtime\cli.mjs" %*
exit /b %errorlevel%
