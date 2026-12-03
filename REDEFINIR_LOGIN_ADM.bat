@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title MIA Logo Studio 6.0 - Redefinir login ADM

echo.
echo Feche a janela do servidor antes de continuar.
echo.
set /p "ADM_EMAIL=Novo e-mail ADM: "
set /p "ADM_PASSWORD=Nova senha ADM (minimo 8 caracteres): "
if "%ADM_EMAIL%"=="" goto :erro
if "%ADM_PASSWORD%"=="" goto :erro
if not exist "node_modules" call npm.cmd install --no-audit --no-fund
node.exe "%~dp0REDEFINIR_LOGIN_ADM.js" "%ADM_EMAIL%" "%ADM_PASSWORD%"
if errorlevel 1 goto :erro
echo.
echo Login redefinido com sucesso. Agora execute INICIAR.bat.
pause
exit /b 0
:erro
echo.
echo Nao foi possivel redefinir o login.
pause
exit /b 1
