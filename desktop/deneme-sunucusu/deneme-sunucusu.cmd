@echo off
setlocal
chcp 65001 >nul
title Yaprak deneme sunucusu
cd /d "%~dp0"
if not exist "%~dp0deneme-sunucusu.cjs" goto unzipped
set "EXE="
for %%P in ("%~dp0Yaprak.exe" "%~dp0..\Yaprak.exe" "%LOCALAPPDATA%\Programs\Yaprak\Yaprak.exe") do if not defined EXE if exist "%%~P" set "EXE=%%~P"
if defined EXE goto app
where node >nul 2>nul
if errorlevel 1 goto missing
node "%~dp0deneme-sunucusu.cjs" %*
goto end
:app
set ELECTRON_RUN_AS_NODE=1
"%EXE%" "%~dp0deneme-sunucusu.cjs" %*
goto end
:missing
echo Yaprak.exe bulunamadi. Bu klasordeki butun dosyalari Yaprak.exe ile ayni klasore koyun.
goto end
:unzipped
echo Bu dosya zip icinden acilmis. Once zip dosyasina sag tiklayip "Tumunu ayikla" deyin,
echo sonra cikan klasordeki deneme-sunucusu.cmd dosyasini acin.
:end
echo.
pause
