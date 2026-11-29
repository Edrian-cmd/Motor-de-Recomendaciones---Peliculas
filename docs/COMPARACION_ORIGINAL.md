# Proyecto original vs. proyecto actual (revisión del 28-nov-2026)

## Fuentes que se compararon

| Fuente | Qué es |
|---|---|
| **Código original** | Lo último de cada integrante antes de la integración (17–20 nov):<br>• `main` en `9c8ae38`: Imanol, intérprete de Edrian.<br>• `Aaron-Bibliotecario` en `4e882cd`.<br>• Rama de Piero en `9dd83f8`.<br>• `modulo-grafos` de Oliver en `bec3bc2`. |
| **Contexto v2** (`CONTEXTO_PROYECTO.pdf`, 17-nov) | Plan aprobado: contrato v2 y tareas de cada integrante. |
| **Contexto maestro** (`CONTEXTO MAESTRO DEL PROYECTO GRUPAL.pdf`, septiembre) | Lista de requerimientos **candidatos**. El mismo documento dice que no es una lista aprobada. |
| **Código actual** | Rama `interfaz-grafica` (incluye `integracion-final`, que ya está en `main` por el PR #6). |

Método:
- Se sacaron todas las funciones de cada archivo original y se buscaron en el código actual.
- Se compararon las palabras reservadas del lexer.
- Se revisaron las líneas que se quitaron de cada módulo, sin contar comentarios.

## 1. Funcionalidad interna (motor): no se perdió nada

| Módulo | ¿Falta alguna función original? | Única diferencia |
|---|---|---|
| Catálogo (Aaron): Hash, AVL, bibliotecario | Ninguna | `buscar genero` ya no distingue mayúsculas. |
| Recomendador (Piero): Max-Heap, puntaje | `recomendadorModoDev` | Su interruptor de modo dev se unió al global `dev on/off`. |
| Afinidad (Oliver): grafo, Jaccard | Ninguna | Se quitó `afinidadModoDev` por el mismo motivo. |
| Perfiles (Imanol): lista doble, pila, cola | Ninguna | `siguiente` salta las películas que ya calificaste. |
| Intérprete (Edrian): lexer, parser | `rutaCatalogo` | La reemplaza la persistencia, que busca `data/` en la carpeta actual y en `../` y `../../`. |

Lo que el original **no tenía y se completó**, siguiendo el contexto v2:
- `main` no compilaba.
- Faltaban 4 funciones del catálogo y el rating de cada película.
- Oliver tenía usuarios y películas falsos.
- No había persistencia, comando `usuario`, `estadisticas` ni `comparar`.

## 2. Funcionalidad externa

**Consola (`motor.exe`): todo está.**
- Las 19 palabras reservadas originales siguen igual (`buscar`, `calificar`, `recomendar`, `explicar`, `deshacer`, `historial`, `descubrir`, `siguiente`, `afinidad`, `usuario`, `dev`, `ayuda`, `salir`…).
- Hay 2 nuevas: `estadisticas` y `comparar`.
- `comparar` mide Lineal vs Hash vs AVL por id, y Lineal vs AVL por año, como pedía el contexto v2.

**Interfaz gráfica:** no existía en el original. De lo que se agregó y luego se quitó (Cine, Panel, Descubre), se perdió:
- el gráfico de barras de `comparar`, que ahora sale solo como texto;
- la tabla del catálogo;
- el dibujo SVG de la red de afinidad (ahora es el panel Comunidad);
- el tema claro;
- las tarjetas de Descubre con las teclas 1-5, S y Z.

## 3. Planeado en el contexto v2 que nunca se hizo (ni antes ni ahora)

- (Piero) Ajustar los pesos y `VOTOS_CONFIANZA` con datos reales, y justificarlos.
- (Piero, opcional) Top-N con min-heap de tamaño N, para compararlo dentro de `comparar`.
- ~~(Aaron, opcional) Índice género → lista de `Pelicula*`~~ **HECHO el 28-nov** (`src/catalogo/indice_genero.*` y `comparar genero "X"`).
- (Imanol, opcional) `tests/prueba_perfiles.cpp`.
- (Todos) Una ficha por estructura en `docs/`, la defensa cruzada y el video.

## 4. Candidatos del contexto maestro que no se implementaron

Eran **candidatos, no requerimientos aprobados**. Se listan para que el grupo decida:

- Interacciones extra: favoritos, "guardar para después", "registrar visto" y "no me interesa". Hoy la única interacción es calificar de 1 a 5.
- Usuarios y contenidos: registrar, modificar y eliminar. Hoy, `usuario N` crea el usuario si no existe; no se puede borrar.
- **Buscar película por nombre en el motor.** Hoy solo existe en el JavaScript del mapa (las sugerencias al escribir un título). PROPUESTA: un comando `buscar titulo "texto"` (Aaron en el catálogo, Edrian en el lexer y el parser) para que esa búsqueda también sea del motor.
- Consultas compuestas en el lenguaje, por ejemplo `buscar genero=accion AND anio>2020`. Hoy cada comando tiene un solo filtro.
- Árbol B+ (aporte de Base de Datos I).
- Estadísticas del motor, por ejemplo cuántas recomendaciones se generaron.
- **Resumen o sinopsis de cada película: no aparece en ningún documento ni en ningún código del grupo.**
  - `data/peliculas.txt` solo tiene `ID,Titulo,Genero,Anio`.
  - La sinopsis era del Movie Vector Map, que la sacaba de TMDB.
  - PROPUESTA: agregarla necesita un archivo nuevo (`data/sinopsis.txt`, con `ID|texto`), cargarlo en el catálogo (Aaron) y un campo o función nueva en el contrato (Edrian, PR al contrato).

## 5. ¿Por qué 4 estrellas o más cuenta como "le gustó"?

**De dónde sale:**
- El contexto v2 (tarea de Oliver) dice: "Jaccard sobre las películas que le gustaron (4 estrellas o más); justificarlo en la defensa".
- Es la convención habitual en escalas de 1 a 5: 4–5 es positivo, 3 es el punto medio (neutral) y 1–2 es negativo.

**Calificar con 3★ sí sirve.** Solo no entra en el conjunto de "gustadas":

| Dónde | ¿Usa el 3★? | Cómo |
|---|---|---|
| Afinidad con el género (Piero, 45% del puntaje) | **Sí** | Usa (estrellas − 3) / 2: 3★ = 0 (neutral), 1★ = −1, 5★ = +1. Un 3★ acerca tu afinidad con ese género a neutral. |
| Rating y votos de la película (Aaron) | **Sí** | Suma al promedio y a la popularidad para todos los usuarios. |
| Puntaje colaborativo (Oliver, 25%) | **Sí** | Usa (estrellas − 1) / 4: un 3★ de un vecino vale 0.5. |
| Jaccard entre usuarios (Oliver) | No | Solo compara las gustadas (≥ 4). |
| Línea punteada "porque te gustó" (interfaz) | No | Solo sale de películas con 4★ o más. |

PROPUESTA para discutir:
- Cambiar el umbral fijo por uno **por usuario**: "le gustó" = estrellas ≥ tu propio promedio. Así, un usuario exigente que casi siempre pone 3★ también tendría "gustadas".
- Le tocaría a Oliver (`UMBRAL_GUSTO` en `grafo.h`), y la interfaz copiaría el mismo criterio.
