# Motor Inteligente de Recomendaciones de Películas · Grupo 5

Estructuras de Datos I · FISI · UNMSM

Motor de recomendaciones en **C++11 con punteros y memoria dinámica**. Aprende de tus calificaciones y de las de otros usuarios
para recomendarte películas ordenadas por un puntaje. Se usa con un **lenguaje de comandos propio** (analizador léxico con un
autómata finito + parser descendente recursivo), desde la consola o desde un mapa interactivo en el navegador.

---

## 1. Cómo usarlo (en 3 pasos)

1. Descarga el proyecto: `git clone` del repositorio, o en GitHub **Code → Download ZIP**.
2. Haz **doble clic en `abrir_interfaz.bat`**. Compila el motor y abre el navegador en `http://127.0.0.1:8080`.
3. Entra al mapa y escribe comandos en la barra, por ejemplo `recomendar top 10` o `buscar genero "Terror"`.

Para cerrar el motor: botón ⏻ en la página, o cierra la ventana negra.

Desde la terminal de VS Code (abierta **en la carpeta del proyecto**) es lo mismo:

```powershell
.\compilar.bat          # genera motor.exe
.\motor.exe             # modo consola (intérprete de comandos)
.\motor.exe --gui       # interfaz gráfica en el navegador
.\compilar.bat pruebas  # compila y ejecuta las pruebas de los módulos
```

## 2. Requisitos

Solo hace falta el compilador **g++** de MinGW (Windows). No se usa ninguna librería externa.

Para comprobar si ya lo tienes, escribe en la terminal `g++ --version`. Si sale un error, instálalo de una de estas dos formas:

- **MSYS2** (recomendado):
  1. Instala MSYS2 desde https://www.msys2.org.
  2. En la terminal de MSYS2 escribe `pacman -S mingw-w64-ucrt-x86_64-gcc`.
  3. Agrega `C:\msys64\ucrt64\bin` al PATH de Windows (Configuración → Variables de entorno → Path → Nuevo).
- **MinGW clásico**: instala `mingw32-gcc-g++` con el *MinGW Installation Manager* y agrega `C:\MinGW\bin` al PATH.

Cierra y vuelve a abrir VS Code después de cambiar el PATH.

## 3. Comandos

Lo que va entre `< >` se reemplaza por un valor, **sin escribir los signos** (`usuario 4`, no `usuario <4>`).

| Comando | Qué hace | Módulo |
|---|---|---|
| `buscar id <n>` | Película por ID | Catálogo (Tabla Hash) |
| `buscar genero "<texto>"` | Películas de un género | Catálogo (índice por género) |
| `buscar anio <a>[..<b>]` | Películas en un rango de años | Catálogo (AVL con poda) |
| `comparar id <n>` · `comparar anio <a>..<b>` · `comparar genero "<texto>"` | Mide lineal vs Hash vs AVL vs índice | Catálogo |
| `calificar id <n> <1-5>` | Califica una película | Perfiles |
| `deshacer` | Deshace la última calificación | Perfiles (pila) |
| `historial` | Tus calificaciones | Perfiles (lista doble) |
| `descubrir` · `siguiente` | Cola de 10 recomendaciones, una por una | Perfiles (cola) |
| `recomendar top <n> [genero "<texto>"]` | Top-N recomendado (1 a 50) | Recomendador (Max-Heap) |
| `explicar id <n>` | Los 4 componentes del puntaje | Recomendador |
| `afinidad usuario <n>` | Afinidad (Jaccard) con otro usuario | Afinidad (grafo) |
| `usuario <n>` | Cambia el usuario activo | Persistencia |
| `estadisticas` | Resumen del catálogo y de tu perfil | Estadísticas |
| `dev on` · `dev off` | Modo desarrollador: estado interno y tiempos | Todos |
| `ayuda` · `salir` | Ayuda / guardar y salir | Intérprete |

## 4. Estructura del proyecto (una carpeta por módulo)

```
src/
  contrato/      modulos.h, modelo.h            Contrato entre módulos (qué función implementa cada uno)
  catalogo/      Aaron  · Tabla Hash, Árbol AVL, índice por género, arreglo dinámico
  perfiles/      Imanol · Lista doble (historial), Pila (deshacer), Cola (descubrir)
  recomendador/  Piero  · Max-Heap, puntaje de 4 componentes, promedio bayesiano
  afinidad/      Oliver · Grafo con listas de adyacencia, Jaccard, caché de vecinos
  interprete/    Edrian · Lexer (AFD), parser descendente, AST, main.cpp
  persistencia/  Edrian · Listas enlazadas de usuarios y calificaciones, carga y guardado
  estadisticas/  Edrian · Resumen con el Max-Heap
  mapa/          Edrian · Posición de cada película en el mapa (similitud + grafo de vecinos + fuerzas)
  gui/           Edrian · Servidor HTTP local (Winsock) para la interfaz web
web/
  index.html, mapa.html       Portada y mapa de películas
  css/  js/                   Estilos y lógica de dibujo (solo presenta lo que responde el motor)
data/          peliculas.txt (702), usuarios.txt (50), calificaciones.txt (~1450)
tests/         Pruebas aisladas: prueba_recomendador.cpp, prueba_afinidad.cpp, sesion_demo.txt
docs/          Contexto, cambios de lógica, comparación con el original y guías del grupo
  Guia_Funcionalidades.pdf   Cómo llegar a cada función (consola y mapa) y qué representa
  presentacion/   Guía de la diapositiva (Canva) y capturas de cada integrante
  estudio/        Guía para entender y defender cada módulo
```

## 5. Bibliotecas usadas

| Biblioteca | Para qué | ¿Estructura de datos? |
|---|---|---|
| `<string>`, `<sstream>`, `<iostream>`, `<fstream>`, `<iomanip>` | Texto, consola y archivos | No |
| `<chrono>` | Medir tiempos (`dev on`, `comparar`) | No |
| `<cctype>`, `<cstdlib>`, `<cmath>`, `<algorithm>` (`std::max`) | Utilidades | No |
| `<unordered_map>`, `<vector>` | Solo en el lexer y el parser: tabla de palabras reservadas y lista de tokens | Sí, pero **no** en los módulos de EDD |
| `<winsock2.h>` | Servidor web local de la interfaz gráfica | No |

**Todas las estructuras de los módulos (Hash, AVL, índice, listas, pila, cola, heap y grafo) están hechas a mano con punteros y `new/delete`.**

## 6. Datos

- `data/peliculas.txt`: `ID,Titulo,Genero,Anio`. Son 702 películas de 13 géneros.
- `data/usuarios.txt`: `ID,Nombre`. Son 50 usuarios; el usuario 1 es el activo al iniciar.
- `data/calificaciones.txt`: `IDUsuario,IDPelicula,Estrellas`, unas 1450 filas.

Cada calificación hecha con el programa se guarda al momento.
Si solo estabas probando, no subas esos cambios: usa `git restore data/`.

Más detalle: `docs/CONTEXTO_PROYECTO.md`. Reglas de trabajo: `CLAUDE.md`.
