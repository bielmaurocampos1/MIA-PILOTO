@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title MIA Logo Studio 6.0 - Encerrar

if not exist "runtime-port.txt" (
  echo Nenhuma porta ativa foi registrada.
  echo Feche manualmente a janela "MIA Logo Studio - Servidor", se estiver aberta.
  pause
  exit /b 0
)
set /p ACTIVE_PORT=<"runtime-port.txt"
for /f "tokens=5" %%P in ('netstat -ano ^| findstr /R /C:":%ACTIVE_PORT% .*LISTENING"') do (
  echo Encerrando o MIA na porta %ACTIVE_PORT% - PID %%P...
  taskkill /PID %%P /F >nul 2>nul
)
del /q "runtime-port.txt" >nul 2>nul
del /q "runtime-url.txt" >nul 2>nul
echo MIA Logo Studio encerrado.
pause
