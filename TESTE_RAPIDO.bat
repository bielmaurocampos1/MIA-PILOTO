@echo off
setlocal
cd /d "%~dp0"
echo.
echo Verificando a estrutura da MIA Logo Studio V8...
node --check server.js || goto :erro
node --check public\js\app.js || goto :erro
if not exist public\css\app.css goto :erro
if not exist public\index.html goto :erro
if not exist public\login.html goto :erro
echo.
echo Estrutura e sintaxe validadas com sucesso.
echo A validacao completa da API acontece dentro da Dashboard.
pause
exit /b 0
:erro
echo.
echo Foi encontrado um erro na estrutura do projeto.
pause
exit /b 1
