@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title MIA Logo Studio 6.0 - Servidor
node server.js
set "EXIT_CODE=%ERRORLEVEL%"
echo.
echo O servidor foi encerrado com codigo %EXIT_CODE%.
if not "%EXIT_CODE%"=="0" echo Leia a mensagem acima para identificar o erro.
pause
exit /b %EXIT_CODE%
