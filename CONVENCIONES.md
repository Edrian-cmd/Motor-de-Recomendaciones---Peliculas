# Convenciones del equipo

Reglas que seguimos para trabajar los cinco en el mismo repositorio sin romper los merges.

## Integrantes y módulos

| # | Integrante | Módulo | Carpeta |
|---|-----------|--------|---------|
| 1 | Aaron  | Catálogo: Tabla Hash, AVL, índice por género | `src/catalogo/` |
| 2 | Imanol | Gestor de perfiles: lista doble, pila, cola | `src/perfiles/` |
| 3 | Piero  | Recomendador: Max-Heap, puntaje, Top-N | `src/recomendador/` |
| 4 | Oliver | Afinidad social: grafo y Jaccard | `src/afinidad/` |
| 5 | Edrian | Intérprete, contrato, persistencia, estadísticas e interfaz | `src/interprete/`, `src/contrato/`, `src/persistencia/`, `src/estadisticas/`, `src/mapa/`, `src/gui/`, `web/` |

## Reglas

1. Nadie trabaja directo en `main`. Cada uno usa su rama y abre un Pull Request.
2. Cada integrante edita solo los archivos de su módulo. Si hace falta cambiar algo de otro, se coordina con el dueño.
3. El contrato (`src/contrato/modulos.h` y `modelo.h`) no se modifica sin acuerdo del grupo. No se cambian firmas existentes.
4. Las estructuras de datos (hash, AVL, listas, pila, cola, heap, grafo) se implementan a mano con punteros y `new/delete`, sin contenedores de la STL. El lexer usa `unordered_map` y `vector` solo como tabla de palabras reservadas.
5. No se ordena con Bubble Sort ni QuickSort para el ranking: se usa el Max-Heap.
6. Las funciones del contrato devuelven `std::string`; solo el intérprete y el servidor imprimen.
7. El diagnóstico del modo desarrollador se agrega con el prefijo `[DEV]` y solo si `modoDevActivo()` es verdadero.
8. C++11. Identificadores y comentarios sin tildes ni ñ. Cada `new` tiene su `delete`.
9. Los `#include` usan solo el nombre del archivo; cada carpeta se pasa al compilador con `-I`.
10. Antes de subir cambios se compila el proyecto completo y se corren las pruebas (`compilar.bat pruebas`).

## Flujo de Git

```bash
git switch <mi-rama>
git fetch origin
git merge origin/main
# trabajar, compilar, probar
git add <mis archivos>
git commit -m "Modulo: descripcion corta"
git push origin <mi-rama>
```

Los `.exe` y `.o` no se suben. Si solo se estuvo probando, no se suben los cambios de `data/` (`git restore data/`).
