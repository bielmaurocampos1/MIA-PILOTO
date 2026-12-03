@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0CONFIGURAR_CHAVE.ps1"
if errorlevel 1 (
  echo.
  echo Nao foi possivel salvar a chave.
) else (
  echo.
  echo Chave atualizada. Feche o servidor antigo e execute INICIAR.bat.
)
pause
