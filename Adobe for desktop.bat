@echo off
chcp 65001 > nul
title Adobe for desktop
cd /d "%~dp0"

if not exist "node_modules" (
    echo Installing dependencies for the first time...
    echo This may take a few minutes.
    call npm install
    if errorlevel 1 (
        echo.
        echo Failed to install dependencies.
        pause
        exit /b 1
    )
)

echo Launching Adobe for desktop...
call npm start
