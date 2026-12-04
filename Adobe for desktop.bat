@echo off
chcp 65001 > nul
title Adobe for desktop
setlocal enabledelayedexpansion

rem --- Run from this script's own folder, so it works no matter where the project lives ---
cd /d "%~dp0"

set "APP=out\Adobe for desktop-win32-x64\Adobe for desktop.exe"

rem --- Already built? Just start it. This is the normal, instant path. ---
if exist "%APP%" (
    start "" "%APP%"
    exit /b 0
)

rem --- First run: build the real desktop application once. ---
set "PATH=C:\Program Files\nodejs;%PATH%"

where npm >nul 2>nul
if errorlevel 1 (
    echo.
    echo Node.js לא מותקן במחשב הזה.
    echo התקן מ- https://nodejs.org והרץ את הקובץ הזה שוב.
    echo.
    pause
    exit /b 1
)

echo.
echo ========================================
echo    Adobe for desktop - בנייה ראשונה
echo ========================================
echo.
echo זה קורה פעם אחת בלבד ולוקח כמה דקות.
echo בסיום ייפתח קיצור דרך על שולחן העבודה.
echo.

if not exist "node_modules" (
    echo מתקין תלויות...
    call npm install
    if errorlevel 1 goto :failed
)

call npm run install-app
if errorlevel 1 goto :failed

if not exist "%APP%" goto :failed

echo.
echo בוצע. מפעיל את האפליקציה...
start "" "%APP%"
exit /b 0

:failed
echo.
echo הבנייה נכשלה. ראה את ההודעות שלמעלה.
echo.
pause
exit /b 1
