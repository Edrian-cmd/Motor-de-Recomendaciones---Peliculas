@echo off
REM Doble clic: compila el motor y abre la interfaz grafica en el navegador.
REM Cierra esta ventana (o usa el boton Apagar) para apagar el motor.
cd /d "%~dp0"
echo Compilando...
call compilar.bat
if errorlevel 1 (
    echo No se pudo compilar. Si motor.exe esta abierto en otra ventana, cierralo y vuelve a intentar.
    pause
    exit /b 1
)
motor.exe --gui
pause