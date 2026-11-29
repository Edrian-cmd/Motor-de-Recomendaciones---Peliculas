# Cambios de lógica hechos con Claude (21 al 26 de noviembre de 2026)

Este documento lista **solo los cambios de lógica**: estructuras, algoritmos, reglas y validaciones nuevas o modificadas.
No incluye:
- el diseño visual (colores, animaciones, etiquetas, paneles);
- mover archivos a carpetas;
- comentarios;
- la documentación.

Resumen honesto:
- **Las estructuras de los 4 módulos de EDD no se cambiaron.** Hash, AVL, lista doble, pila, cola, Max-Heap, grafo con Jaccard, y la fórmula de puntaje de Piero siguen siendo las del grupo.
- Lo que sí se agregó:
  - pequeños arreglos para integrar los módulos;
  - módulos nuevos de Edrian (persistencia, estadísticas, comparar);
  - para la interfaz, **un módulo nuevo de cálculo (`src/mapa/`)** y un servidor que solo llama al contrato.

---

## 1. Integración final (21-nov, rama `integracion-final`, PR #6 ya fusionado en `main`)

### Arreglos en módulos de otros integrantes (mínimos, para que todo funcione junto)

| Módulo | Cambio | Por qué |
|---|---|---|
| Catálogo (Aaron) `avl.cpp` | Comparación de género sin distinguir mayúsculas (`mismoGenero`, O(len)). | `buscar genero "drama"` no encontraba "Drama". |
| Catálogo (Aaron) `bibliotecario.cpp` | Si `desde > hasta` en `buscar anio`, se intercambian. | `buscar anio 2010..2000` devolvía vacío. |
| Catálogo (Aaron) `avl.*`, `bibliotecario.cpp` | Nuevas `contieneId` (O(n), el árbol está ordenado por año) y `contarPorAnio` (O(log n + k) con poda). Con ellas, `compararPorId` / `compararPorAnio` miden Hash vs AVL. | Comando nuevo `comparar`. |
| Perfiles (Imanol) `Gestor_Perfil.cpp` | `siguiente` descarta del frente de la cola las películas que el usuario ya calificó. | Sugería películas ya vistas. |
| Recomendador (Piero) | Se agregó `recomendadorReiniciar()` y se quitó `recomendadorModoDev`. | Al cambiar de usuario, `explicar` usaba la lista del usuario anterior. El modo dev ahora es uno solo (`modoDevActivo`). |
| Afinidad (Oliver) | Se quitó `afinidadModoDev` (mismo motivo). | Un solo interruptor `dev on/off`. |

### Lógica nueva de Edrian

- **Contrato v2** (`modelo.h`, `modulos.h`): `Pelicula`, `Calificacion`, `modoDevActivo`, `cargarDatos`, `guardarDatos`, `cambiarUsuario`, `estadisticas`, `compararPorId`, `compararPorAnio`. También fija la convención del "0 estrellas" para deshacer.
- **Persistencia** (`src/persistencia/`):
  - Usa listas enlazadas propias de usuarios y de calificaciones de los usuarios no activos.
  - Carga `data/` y reparte cada fila: a Aaron con `registrarVoto`, a Oliver con `grafoRegistrarCalificacion` y a Imanol con `perfilCargarCalificacion`.
  - Guarda al `salir`.
  - Con `cambiarUsuario` se intercambian las calificaciones entre el perfil y la lista.
- **Estadísticas** (`src/estadisticas/`): películas por género, las más populares con el **Max-Heap de Piero** (sin ordenar) y un resumen del usuario.
- **Intérprete**: comandos nuevos `usuario N`, `estadisticas`, `comparar id N` y `comparar anio A..B` (lexer, parser y AST).
- **Datos** (no es código): se quitaron 48 películas duplicadas y se generaron 50 usuarios con unas 1450 calificaciones según gustos por género.

---

## 2. Interfaz gráfica (24 al 26-nov, rama `interfaz-grafica`)

### Cambios pequeños en el motor

- `Interprete::procesarLinea(linea)`: procesa una línea y **devuelve** el texto en lugar de imprimirlo. Es el mismo lexer, parser y despacho que la consola; la usa la barra de comandos de la web.
- `main.cpp`: `motor.exe --gui [puerto]` arranca el servidor. Sin argumentos sigue siendo la consola.
- Persistencia: `usuarioEnPosicion(i)` (recorrido O(i) de la lista) y `calificacionesComunidad()` (copia las de todos, O(P + H)).
- **Parser (26-nov): límite de `recomendar top N` entre 1 y 50.** Es un chequeo semántico en `parsearRecomendar`.
  - `recomendar top 100000` da: *"columna 16: se esperaba un top entre 1 y 50 pero se encontro '100000'"*.
  - Se anotó en `gramatica.md`.

### Servidor `src/gui/servidor.cpp` (nuevo)

Es un servidor HTTP local con Winsock, solo en 127.0.0.1. Cada ruta llama a funciones de `modulos.h` y devuelve JSON. No contiene estructuras de EDD.

Tiene lógica propia en tres puntos:
- **`/api/explicar?completo=1`**: antes de `explicar`, llama a `recomendar(totalPeliculas())`. Así `explicar id N` funciona para cualquier película no calificada, no solo para las del último top.
- **`/api/capa?n&genero`**: devuelve las calificadas del usuario y su Top-N (`recomendar(n, genero)`). Para cada recomendada busca **cuál de tus favoritas (4★ o más) se le parece más**, según la similitud del mapa. Así se dibuja la línea "te la recomiendo porque te gustó X".
  - Ojo: esa atribución es **una explicación visual calculada en la interfaz**. El puntaje de Piero no usa la película X; usa 45% afinidad con el género, 20% calidad bayesiana, 10% popularidad y 25% colaborativo.
- **`/api/tokens`**: solo ejecuta el lexer y el parser, sin el comando, para mostrar los tokens en vivo mientras escribes.

### Módulo nuevo `src/mapa/` (es lógica nueva de verdad)

El mapa no existía en el proyecto. Construye un "mundo" 2D donde las películas parecidas quedan cerca:

1. **Matriz de similitud n×n** en un arreglo dinámico de `float`:
   - fórmula: `0.45·mismo género + 0.20·cercanía de año + 0.35·Jaccard colaborativo`;
   - el Jaccard colaborativo se calcula entre los usuarios a quienes les gustó cada película, con **conjuntos de bits** (AND/OR y conteo de bits, O(U/64) por par).
2. **Grafo de K = 6 vecinas** por película, elegidas con el **Max-Heap de Piero** (O(n log n) por película, sin ordenar la fila).
3. **Layout por fuerzas** (Fruchterman-Reingold):
   - las aristas atraen y todos los nodos se repelen (con un corte de distancia);
   - cada género atrae a sus películas hacia su "isla";
   - usa un generador pseudoaleatorio propio con semilla fija, para que el mapa salga igual en cada ejecución.
4. `mapaSimilares(id, n)`: las n más parecidas con el Max-Heap sobre su fila.

Se calcula una sola vez, en unos 0.6 s, la primera vez que se abre el mapa. Libera su memoria en un destructor estático.

### Reglas del mapa que conviene saber para la defensa

- Las **líneas punteadas** son el único tipo de arista que se dibuja. Desde el 26-nov ya no hay líneas sólidas de vecinas, para no confundir "parecida" con "recomendada".
- Al hacer clic en una calificada se resaltan **sus** líneas punteadas, y la lista de la derecha muestra exactamente esas.
  - Si le diste 3★ o menos, no tiene líneas.
  - Si es favorita pero ninguna recomendación le "pertenece", lo dice y sugiere `recomendar top` con un número mayor.
- `recomendar top N [genero "X"]` en la barra cambia cuántas recomendadas parpadean en el mapa, de 12 por defecto hasta 50.

---

### 26-nov (segunda parte): dos versiones del mapa

Aquí **no se agregó lógica nueva al motor**. Todo lo de esta parte es presentación de resultados que el motor ya calculaba.

- **Vista de afinidad:**
  - El comando `afinidad usuario N` sigue devolviendo el mismo texto de Oliver.
  - La web separa sus dos listas (en común / colaborativas) para dibujarlas distinto y dibuja el % de Jaccard que viene en ese texto.
- **Panel "Comunidad":**
  - Lista los usuarios con `/api/usuarios`.
  - Marca los vecinos del grafo con `/api/vecinos`, que ya existía y se lee de la línea [DEV] de Oliver.
  - Cambiar de usuario ya no tiene botón: solo el comando `usuario N`.
- **Mapa v2 (`mapa.html?v=2`):** usa `mapaSimilares` y las vecinas del grafo del mapa, que ya estaban en `src/mapa/`.
- Se quitaron las interfaces Cine, Panel y Descubre (`web/`).

---

### 28-nov: índice por género (lógica nueva)

- **Catálogo (Aaron):**
  - `src/catalogo/indice_genero.h/.cpp` es un índice secundario: una lista enlazada de géneros, y cada género con su lista enlazada de `Pelicula*` ordenada por año. Los punteros apuntan a la Tabla Hash, así que no se copian datos.
  - `buscar genero` pasa de recorrer todo el AVL, O(n) = 702 nodos, a O(g + k): por ejemplo, Western revisa 3 géneros y 4 películas.
  - El texto y el orden del resultado son idénticos a los de antes; se verificó con los 13 géneros.
  - `ArbolAVL::contarPorGenero` existe solo para medir en `comparar`.
- **Contrato (Edrian):** se agregó `std::string compararPorGenero(const std::string& genero)` en `modulos.h`. No cambió ninguna firma existente.
- **Intérprete (Edrian):** comando `comparar genero "X"`, que mide arreglo O(n) vs AVL O(n) vs índice O(g + k). Se actualizaron el parser, el AST, la gramática y la ayuda.
- **Mapa (presentación):**
  - Tabla de resultados del catálogo para los comandos que devuelven varias películas.
  - Barras para `comparar`.
  - Tarjeta de Descubre para `siguiente`.

---

### 28-nov: la cola de descubrir se puede ver (Imanol)

- `descubrir()` (`src/perfiles/Gestor_Perfil.cpp`) sigue cargando la misma cola con `topN(10)`. Ahora además la lista en orden, del frente al final.
- `siguiente()` agrega "Quedan N en la cola.".
- No cambió la estructura: es la misma cola enlazada, y recorrerla para mostrarla es O(k).

### 28-nov: se queda la versión 1

- Se quitó la v2 del mapa: las líneas plateadas de "parecidas" y su lista.
- `src/mapa/` se mantiene porque calcula la posición de cada punto y la favorita de origen de la línea punteada.
- El endpoint `/api/similares` queda sin uso desde la web.
- `docs/Guia_Mapas_v1_v2.pdf` quedó desactualizada: describe las dos versiones y los clics que ejecutaban comandos.

### 28-nov: orden final antes de entregar

- **Servidor (`src/gui/servidor.cpp`):**
  - Se quitaron 13 rutas que solo usaban las interfaces eliminadas.
  - Quedan las del mapa; toda acción entra por `/api/comando`.
  - Antes de un `explicar` desde el mapa se arma el ranking completo, así se puede explicar cualquier película. Antes fallaba si no estaba en el último top.
- **Mapa (`src/mapa/`):** se quitó `mapaSimilares`, que ya no tenía usuarios.
- **Intérprete:** comentarios sin tildes (regla 8 de CLAUDE.md).
- **Web:**
  - El CSS y el JS se separaron en `web/css/` y `web/js/`.
  - Se quitaron de `comun.js` las funciones de las interfaces eliminadas.
- **`compilar.bat`:** avisa con instrucciones si no encuentra g++.

---

## 3. Lo que es solo presentación (no cambia lógica)

`web/*.html`, `comun.js` y `comun.css`:
- etiquetas por zoom;
- brillo;
- animaciones;
- tarjetas;
- escribir el comando letra por letra en la barra antes de ejecutarlo;
- el filtro oscurecido de `buscar genero`, con su botón "✕ quitar filtro".

Todo esto solo muestra lo que devuelve el motor. No hay lógica de EDD en JavaScript.
