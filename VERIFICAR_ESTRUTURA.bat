@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo MIA LOGO STUDIO 6.0 - VERIFICACAO DE ESTRUTURA
echo.
where node >nul 2>&1 || (echo ERRO: Node.js nao encontrado.& pause & exit /b 1)
node --check server.js || (echo ERRO no servidor.& pause & exit /b 1)
node --check public\js\app.js || (echo ERRO na interface principal.& pause & exit /b 1)
node --check public\js\login.js || (echo ERRO na tela de login.& pause & exit /b 1)
if not exist public\css\app.css (echo ERRO: CSS principal ausente.& pause & exit /b 1)
if not exist public\css\login.css (echo ERRO: CSS do login ausente.& pause & exit /b 1)
echo.
echo Estrutura validada com sucesso.
pause
