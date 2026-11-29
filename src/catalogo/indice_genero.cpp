#include "indice_genero.h"
#include <cctype>

// Convierte a minusculas para que "drama" y "Drama" sean el mismo genero. O(len)
static std::string minusculas(const std::string& s) {
    std::string r = s;
    for (size_t i = 0; i < r.size(); i++)
        r[i] = (char)std::tolower((unsigned char)r[i]);
    return r;
}

IndiceGenero::IndiceGenero()
    : generos(nullptr), numGeneros(0), generosRevisados(0), peliculasRecorridas(0) {}

IndiceGenero::~IndiceGenero() {
    limpiar();
}

// Libera cada lista de peliculas y luego cada nodo de genero. O(n + g)
void IndiceGenero::limpiar() {
    while (generos != nullptr) {
        NodoPeliculaIndice* p = generos->primero;
        while (p != nullptr) {
            NodoPeliculaIndice* siguiente = p->sig;
            delete p;
            p = siguiente;
        }
        NodoGenero* g = generos;
        generos = generos->sig;
        delete g;
    }
    numGeneros = 0;
}

// Recorre la lista de generos. O(g); g ~ 13, por eso basta una lista.
NodoGenero* IndiceGenero::buscarGenero(const std::string& clave) {
    generosRevisados = 0;
    for (NodoGenero* g = generos; g != nullptr; g = g->sig) {
        generosRevisados++;
        if (g->clave == clave) return g;
    }
    return nullptr;
}

// Inserta la pelicula en la lista de su genero, en su lugar por anio.
// Los empates quedan en orden de carga (insercion estable). O(g + k)
void IndiceGenero::insertar(Pelicula* p) {
    if (p == nullptr) return;
    std::string clave = minusculas(p->genero);
    NodoGenero* g = buscarGenero(clave);
    if (g == nullptr) {                       // genero nuevo: va al inicio de la lista
        g = new NodoGenero;
        g->clave = clave;
        g->nombre = p->genero;
        g->cantidad = 0;
        g->primero = nullptr;
        g->sig = generos;
        generos = g;
        numGeneros++;
    }
    NodoPeliculaIndice* nuevo = new NodoPeliculaIndice;
    nuevo->pelicula = p;
    nuevo->sig = nullptr;

    if (g->primero == nullptr || p->anio < g->primero->pelicula->anio) {
        nuevo->sig = g->primero;
        g->primero = nuevo;
    } else {
        NodoPeliculaIndice* actual = g->primero;
        while (actual->sig != nullptr && actual->sig->pelicula->anio <= p->anio)
            actual = actual->sig;
        nuevo->sig = actual->sig;
        actual->sig = nuevo;
    }
    g->cantidad++;
}

std::string IndiceGenero::buscar(const std::string& genero) {
    peliculasRecorridas = 0;
    NodoGenero* g = buscarGenero(minusculas(genero));
    if (g == nullptr || g->cantidad == 0)
        return "No se encontraron peliculas para el genero: " + genero;

    std::string resultado = "=== Peliculas del genero: " + genero + " ===\n";
    for (NodoPeliculaIndice* n = g->primero; n != nullptr; n = n->sig) {
        peliculasRecorridas++;
        const Pelicula* p = n->pelicula;
        resultado += "- [" + std::to_string(p->anio) + "] " + p->titulo + " (ID: " + std::to_string(p->id) + ")\n";
    }
    resultado += "Total encontradas: " + std::to_string(g->cantidad);
    return resultado;
}

// Recorre las k peliculas del genero igual que buscar(), pero sin armar texto,
// para que "comparar" mida lo mismo en el indice, el AVL y el arreglo. O(g + k)
int IndiceGenero::contar(const std::string& genero) {
    peliculasRecorridas = 0;
    NodoGenero* g = buscarGenero(minusculas(genero));
    if (g == nullptr) return 0;
    for (NodoPeliculaIndice* n = g->primero; n != nullptr; n = n->sig)
        peliculasRecorridas++;
    return peliculasRecorridas;
}
