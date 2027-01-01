@echo off
title SignBridge AI
cd /d %~dp0
echo ============================================
echo   SignBridge AI - starting full stack
echo ============================================

rem Skip servers that are already running (idempotent double-click).
set "API_UP="
set "WEB_UP="
powershell -NoProfile -Command "try { $null = Invoke-WebRequest 'http://127.0.0.1:8000/api/v1/mock-lecture' -UseBasicParsing -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>&1 && set "API_UP=1"
powershell -NoProfile -Command "try { $null = Invoke-WebRequest 'http://127.0.0.1:5173' -UseBasicParsing -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>&1 && set "WEB_UP=1"

if defined API_UP (
  echo   [ok] Backend already running on :8000
) else (
  start "SignBridge API" cmd /k "py -3.12 -m uvicorn app.main:app --app-dir apps\api --port 8000"
)

if defined WEB_UP (
  echo   [ok] Frontend already running on :5173
) else (
  timeout /t 1 /nobreak >nul
  start "SignBridge Web" cmd /k "cd /d %~dp0apps\web && npm run dev -- --host ::"
)

echo.
echo   Opening http://localhost:5173 ...
timeout /t 3 /nobreak >nul
start "" http://localhost:5173
echo   Close the console windows to stop the servers.
timeout /t 5 >nul
