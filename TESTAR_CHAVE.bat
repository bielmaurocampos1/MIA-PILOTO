@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
if not exist "node_modules" call npm.cmd install --no-audit --no-fund
node verificar-chave.js
echo.
echo Este teste e opcional. Mesmo com erro de saldo, o login deve funcionar normalmente.
pause
