@echo off
setlocal
rem pi-zh launcher: runs the localized unbundled build, passes all args through.
node "%~dp0package\dist\cli.js" %*
