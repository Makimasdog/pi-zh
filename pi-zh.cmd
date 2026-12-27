@echo off
setlocal
rem pi-zh launcher: runs the localized runtime against the installed PI, passes all args through.
rem Shares dict/ + ~/.pi-zh cache with the native ~/.pi/agent/extensions/pi-zh extension.
node "%~dp0runtime\cli.mjs" %*
exit /b %errorlevel%
