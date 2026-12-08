@echo off
REM ============================================================
REM  Server Manage — Double-click start
REM ------------------------------------------------------------
REM  Eh file sirf server nu start kardi hai. Agar npm install
REM  nahi hoya taan pehla install kardi hai, phir server chalundi.
REM ============================================================

cd /d "%~dp0"

if not exist node_modules (
    echo Installing dependencies for the first time...
    call npm.cmd install
    if errorlevel 1 (
        echo.
        echo npm install failed. Check your internet connection.
        pause
        exit /b 1
    )
)

echo.
echo Starting Server Manage...
echo Press Ctrl+C to stop.
echo.
call npm.cmd start

pause
