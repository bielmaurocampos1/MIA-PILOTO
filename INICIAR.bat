@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title MIA Logo Studio 6.0 - Iniciar

where node.exe >nul 2>nul || goto :node_error
if not exist ".env" (
  echo A chave ainda nao foi salva.
  echo Execute CONFIGURAR_CHAVE_E_INICIAR.bat.
  pause
  exit /b 1
)
if not exist "node_modules" (
  echo Instalando componentes...
  call npm.cmd install --no-audit --no-fund
  if errorlevel 1 (
    echo Falha ao instalar componentes.
    pause
    exit /b 1
  )
)

if exist "runtime-port.txt" del /q "runtime-port.txt" >nul 2>nul
start "MIA Logo Studio - Servidor" "%~dp0ABRIR_SERVIDOR.bat"

echo Aguardando o servidor escolher uma porta livre...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$root='%~dp0'; $file=Join-Path $root 'runtime-port.txt'; $ok=$false; $port=''; 1..90 | ForEach-Object { if(Test-Path $file){ $port=(Get-Content $file -Raw).Trim(); if($port){ try { $r=Invoke-WebRequest -UseBasicParsing ('http://localhost:'+$port+'/health') -TimeoutSec 2; if($r.StatusCode -eq 200){$ok=$true; break} } catch {} } }; Start-Sleep -Milliseconds 700 }; if(-not $ok){ exit 1 }; Set-Content -Path (Join-Path $root 'runtime-url.txt') -Value ('http://localhost:'+$port) -Encoding ASCII"
if errorlevel 1 (
  echo.
  echo O servidor nao respondeu. Veja a janela do servidor para identificar o erro.
  pause
  exit /b 1
)
set /p MIA_URL=<"runtime-url.txt"
echo Abrindo %MIA_URL%
start "" "%MIA_URL%"
exit /b 0

:node_error
echo Node.js nao encontrado.
pause
exit /b 1
