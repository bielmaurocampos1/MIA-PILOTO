@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title MIA Logo Studio 6.0 - Instalar e iniciar

echo.
echo =====================================================
echo   MIA LOGO STUDIO 6.0 - PORTA AUTOMATICA
echo =====================================================
echo.
where node.exe >nul 2>nul || goto :node_error
where npm.cmd >nul 2>nul || goto :npm_error

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0CONFIGURAR_CHAVE.ps1"
if errorlevel 1 (
  echo.
  echo ERRO ao salvar a chave. Leia a mensagem acima.
  pause
  exit /b 1
)

echo.
echo Instalando componentes...
call npm.cmd install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo ERRO no npm install. Copie a mensagem exibida acima.
  pause
  exit /b 1
)

echo.
echo Iniciando o sistema...
call "%~dp0INICIAR.bat"
exit /b %errorlevel%

:node_error
echo ERRO: Node.js nao encontrado. Instale o Node.js LTS e reinicie o computador.
pause
exit /b 1
:npm_error
echo ERRO: npm nao encontrado. Reinstale o Node.js LTS marcando a opcao PATH.
pause
exit /b 1
