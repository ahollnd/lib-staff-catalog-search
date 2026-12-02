@echo off
rem Re-reads every catalog PDF/xlsx in this folder (or .\catalogs) and rebuilds the search app's data.
rem New PDFs are read once and cached; unchanged ones are instant.
cd /d "%~dp0"
if not exist node_modules ( echo Installing dependencies... & call npm install )
call npm run build
if errorlevel 1 ( echo. & echo Build failed. & pause & exit /b 1 )
echo.
echo Done. Opening the app...
start "" "%~dp0app\index.html"
pause
