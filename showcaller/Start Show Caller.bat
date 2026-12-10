@echo off
rem Double-click to start Show Caller. Keep this window open during the show.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Get the LTS version from nodejs.org, then try again. & pause & exit /b)
start "" cmd /c "timeout /t 2 >nul & start chrome http://localhost:8032"
node server.mjs
pause
