#ifndef INDICE_GENERO_H
#define INDICE_GENERO_H

// =====================================================================
// Integrante 1 (Aaron): indice secundario genero -> peliculas.
//
// Problema: "buscar genero" recorria TODO el AVL (ordenado por anio), O(n),
// aunque el genero tenga solo 4 peliculas (Western).
// Solucion: una lista enlazada de generos; cada genero guarda su propia
// lista enlazada de Pelicula* ordenada por anio (los punteros apuntan a las
// peliculas de la Tabla Hash, no se copian datos).
//
//   generos:  [Drama] -> [Accion] -> [Western] -> ...      (g ~ 13 generos)
//                 |          |           |
//              peliculas  peliculas   1999 -> 2003 -> 2010 -> 2015
//
// Complejidad:
//   buscar genero  O(g + k)  (g generos revisados, k peliculas del genero)
//   insertar       O(g + k)  (se inserta en su lugar para mantener el orden por anio)
//   AVL antes      O(n)      (n = 702 peliculas)
// Es la misma idea de un indice secundario de Base de Datos I.
// =====================================================================

#include <string>
#include "modelo.h"

struct NodoPeliculaIndice {
    Pelicula* pelicula;            // apunta a la pelicula de la Tabla Hash
    NodoPeliculaIndice* sig;
};

struct NodoGenero {
    std::string clave;             // genero en minusculas (para comparar sin mayusculas)
    std::string nombre;            // genero tal como esta en peliculas.txt
    int cantidad;
    NodoPeliculaIndice* primero;   // ordenadas por anio (empates: orden de carga)
    NodoGenero* sig;
};

class IndiceGenero {
public:
    IndiceGenero();
    ~IndiceGenero();

    void limpiar();
    void insertar(Pelicula* p);                       // O(g + k)

    // Mismo texto que el AVL: "=== Peliculas del genero: X ===" + lista + total. O(g + k)
    std::string buscar(const std::string& genero);
    int contar(const std::string& genero);            // para "comparar", sin armar texto

    int generosRevisadosUltima() const { return generosRevisados; }
    int peliculasRecorridasUltima() const { return peliculasRecorridas; }
    int totalGeneros() const { return numGeneros; }

private:
    NodoGenero* generos;
    int numGeneros;
    int generosRevisados;          // contadores de la ultima busqueda, para [DEV] y "comparar"
    int peliculasRecorridas;

    NodoGenero* buscarGenero(const std::string& clave);   // O(g)

    IndiceGenero(const IndiceGenero&);
    IndiceGenero& operator=(const IndiceGenero&);
};

#endif
