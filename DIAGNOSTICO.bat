@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title MIA Logo Studio 6.0 - Diagnostico

echo =====================================================
echo   DIAGNOSTICO MIA LOGO STUDIO 6.0
 echo =====================================================
echo.
echo Pasta: %CD%
echo.
echo Node.js:
where node.exe 2>nul
if errorlevel 1 (echo NAO ENCONTRADO) else (node --version)
echo.
echo npm:
where npm.cmd 2>nul
if errorlevel 1 (echo NAO ENCONTRADO) else (call npm.cmd --version)
echo.
echo Arquivo .env:
if exist ".env" (echo ENCONTRADO) else (echo NAO ENCONTRADO)
echo.
echo Dependencias:
if exist "node_modules" (echo INSTALADAS) else (echo NAO INSTALADAS)
echo.
echo Sintaxe do servidor:
node --check server.js
if errorlevel 1 (echo ERRO DE SINTAXE) else (echo OK)
echo.
echo Porta preferencial 3000:
netstat -ano | findstr ":3000"
if errorlevel 1 echo LIVRE
if exist "runtime-port.txt" (
  echo.
  set /p ACTIVE_PORT=<"runtime-port.txt"
  echo Porta atual do MIA: %ACTIVE_PORT%
) else (
  echo.
  echo O servidor nao esta executando ou ainda nao escolheu uma porta.
)
echo.
echo Teste real da chave:
node verificar-chave.js
echo.
echo Pressione uma tecla para fechar.
pause >nul
