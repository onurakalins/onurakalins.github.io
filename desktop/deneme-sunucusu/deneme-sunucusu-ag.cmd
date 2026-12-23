@echo off
if exist "%~dp0deneme-sunucusu.cmd" goto run
echo Bu dosya zip icinden acilmis. Once zip dosyasina sag tiklayip "Tumunu ayikla" deyin,
echo sonra cikan klasordeki deneme-sunucusu-ag.cmd dosyasini acin.
echo.
pause
exit /b
:run
call "%~dp0deneme-sunucusu.cmd" ag
