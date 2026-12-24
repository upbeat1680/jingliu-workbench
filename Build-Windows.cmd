@echo off
setlocal
pushd "%~dp0" || exit /b 1
node scripts\build-windows.mjs
set "sf_result=%errorlevel%"
if not "%sf_result%"=="0" echo Build failed. Read the message above. No installer was started.
popd
pause
exit /b %sf_result%
