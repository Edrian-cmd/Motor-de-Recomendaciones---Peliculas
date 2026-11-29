@echo off
REM Compila el motor y las pruebas. Funciona con doble clic o desde cualquier carpeta.
REM Uso:  compilar          -> compila motor.exe
REM       compilar pruebas  -> compila y ejecuta las pruebas de los modulos

cd /d "%~dp0"

where g++ >nul 2>nul
if errorlevel 1 (
    echo.
    echo ERROR: no se encontro el compilador g++.
    echo Instala MinGW-w64 ^(por ejemplo con MSYS2: pacman -S mingw-w64-ucrt-x86_64-gcc^)
    echo y agrega su carpeta "bin" al PATH de Windows. Detalles en README.md, seccion "Requisitos".
    echo.
    pause
    exit /b 1
)

set INC=-Isrc/contrato -Isrc/catalogo -Isrc/perfiles -Isrc/recomendador -Isrc/afinidad -Isrc/interprete -Isrc/persistencia -Isrc/gui -Isrc/mapa
set FLAGS=-std=c++11 -O2 -Wall -Wextra %INC%

if /I "%1"=="pruebas" goto pruebas

echo Compilando motor.exe ...
g++ %FLAGS% src/catalogo/*.cpp src/perfiles/*.cpp src/recomendador/*.cpp src/afinidad/*.cpp src/interprete/*.cpp src/persistencia/*.cpp src/estadisticas/*.cpp src/gui/*.cpp src/mapa/*.cpp -o motor.exe -lws2_32
if errorlevel 1 (
    echo ERROR: fallo la compilacion. Si motor.exe esta abierto en otra ventana, cierralo y vuelve a intentar.
    exit /b 1
)
echo OK: motor.exe generado. Consola: .\motor.exe   Interfaz grafica: .\motor.exe --gui
exit /b 0

:pruebas
g++ %FLAGS% src/recomendador/maxheap.cpp src/recomendador/recomendador.cpp tests/prueba_recomendador.cpp -o prueba_recomendador.exe || exit /b 1
g++ %FLAGS% src/afinidad/grafo.cpp src/afinidad/afinidad.cpp tests/prueba_afinidad.cpp -o prueba_afinidad.exe || exit /b 1
echo === prueba_recomendador ===
.\prueba_recomendador.exe || exit /b 1
echo === prueba_afinidad ===
.\prueba_afinidad.exe || exit /b 1
