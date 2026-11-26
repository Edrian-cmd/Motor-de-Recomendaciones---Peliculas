#ifndef MAPA_H
#define MAPA_H

// =====================================================================
// Mapa de peliculas (Integrante 5, interfaz): un "mundo" 2D donde las
// peliculas parecidas quedan cerca, inspirado en Movie Vector Map.
//
//   1. Similitud entre cada par de peliculas (matriz n x n en un arreglo):
//        0.45 * mismo genero + 0.20 * cercania de anio + 0.35 * colaborativo
//      colaborativo = Jaccard entre los usuarios a quienes les gusto cada una
//      (>= 4 estrellas), con conjuntos de bits.
//   2. Grafo de vecinos: cada pelicula se une con sus K mas parecidas, elegidas
//      con el Max-Heap del Int.3 (sin ordenar las n candidatas).
//   3. Layout por fuerzas (Fruchterman-Reingold): las aristas atraen, todos los
//      nodos se repelen y cada genero atrae a sus peliculas hacia su "isla".
// El mundo se calcula una vez (al primer pedido) y queda fijo; lo personal
// (tus calificaciones y recomendaciones) se pinta encima en la interfaz.
// =====================================================================

#include <string>

static const int MAPA_K_VECINOS = 6;

struct PuntoMapa {
    int id;                          // id de la pelicula
    double x, y;                     // posicion en [-1, 1]
    int genero;                      // indice en mapaNombreGenero()
    int vecinos[MAPA_K_VECINOS];     // indices (no ids) de sus vecinas en el grafo
    int numVecinos;
};

void mapaConstruir();                          // calcula todo si aun no se hizo
int mapaCantidad();                            // peliculas en el mapa
const PuntoMapa* mapaPunto(int i);             // 0..mapaCantidad()-1
int mapaCantidadGeneros();
std::string mapaNombreGenero(int g);
void mapaCentroGenero(int g, double& x, double& y);   // donde va su etiqueta

// Las n peliculas mas parecidas a idPelicula (Max-Heap sobre su fila de la
// matriz). Llena ids y similitudes y devuelve cuantas encontro.
int mapaSimilares(int idPelicula, int n, int* ids, double* similitudes);
double mapaSimilitud(int idA, int idB);        // 0..1, 0 si alguna no existe
std::string mapaDiagnostico();                 // para el modo dev

#endif
