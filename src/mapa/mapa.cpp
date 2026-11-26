#include "mapa.h"
#include "modulos.h"
#include "persistencia.h"
#include "maxheap.h"
#include <cmath>
#include <chrono>
#include <sstream>
#include <iomanip>

using namespace std;

// ================= PARAMETROS =================
// Pesos de la similitud (suman 1)
static const double PESO_GENERO = 0.45;
static const double PESO_ANIO = 0.20;
static const double PESO_COLABORATIVO = 0.35;
static const int ANIOS_ESCALA = 30;          // 30+ anios de diferencia = cercania 0
static const int UMBRAL_GUSTO_MAPA = 4;      // mismo criterio que el grafo de afinidad

// Layout por fuerzas
static const int ITERACIONES = 400;
static const double DISTANCIA_IDEAL = 0.052; // "k" de Fruchterman-Reingold
static const double CORTE_REPULSION = 0.26;  // mas lejos no se calcula repulsion
static const double FUERZA_GENERO = 0.14;    // atraccion hacia el centro de su isla
static const double RADIO_ISLAS = 1.5;      // separacion de los centros de genero
static const double TEMPERATURA_INICIAL = 0.09;

static const int MAX_GENEROS = 32;

// ================= ESTADO =================
static bool construido = false;
static int n = 0;
static PuntoMapa* puntos = nullptr;        // arreglo dinamico de n puntos
static float* similitud = nullptr;         // matriz n x n (fila i = similitudes de i)
static int* indicePorId = nullptr;         // id de pelicula -> indice en puntos
static int maxId = 0;
static int numGeneros = 0;
static string nombreGenero[MAX_GENEROS];
static double centroX[MAX_GENEROS], centroY[MAX_GENEROS];
static int aristasGrafo = 0;
static long intercambiosHeap = 0;
static double msConstruccion = 0;

static struct LiberadorMapa {
    ~LiberadorMapa() {
        delete[] puntos;
        delete[] similitud;
        delete[] indicePorId;
    }
} liberador;

// Generador pseudoaleatorio propio (LCG): mismo mapa en cada ejecucion
static unsigned int semilla = 2026;
static double aleatorio() {
    semilla = semilla * 1103515245u + 12345u;
    return ((semilla >> 8) & 0xFFFF) / 65535.0;
}

static int indiceGenero(const string& g) {
    for (int i = 0; i < numGeneros; i++)
        if (nombreGenero[i] == g) return i;
    if (numGeneros == MAX_GENEROS) return MAX_GENEROS - 1;
    nombreGenero[numGeneros] = g;
    return numGeneros++;
}

// ================= 1. SIMILITUD =================
// Cada pelicula guarda el conjunto de usuarios a quienes les gusto como un
// arreglo de bits: Jaccard = |A n B| / |A u B| se calcula con AND / OR y
// contando bits, en O(U / 64) por par.
static void calcularSimilitud() {
    // Calificaciones de toda la comunidad (arreglo que crece si no alcanza)
    int capacidad = 2048, total = 0;
    Calificacion* cal = nullptr;
    while (true) {
        cal = new Calificacion[capacidad];
        total = calificacionesComunidad(cal, capacidad);
        if (total < capacidad) break;
        delete[] cal;
        capacidad *= 2;
    }
    int maxUsuario = 0;
    for (int i = 0; i < total; i++)
        if (cal[i].idUsuario > maxUsuario) maxUsuario = cal[i].idUsuario;
    int palabras = maxUsuario / 64 + 1;
    unsigned long long* bits = new unsigned long long[(size_t)n * palabras];
    for (size_t i = 0; i < (size_t)n * palabras; i++) bits[i] = 0;
    for (int i = 0; i < total; i++) {
        if (cal[i].estrellas < UMBRAL_GUSTO_MAPA) continue;
        int id = cal[i].idPelicula;
        if (id < 0 || id > maxId || indicePorId[id] < 0) continue;
        int u = cal[i].idUsuario;
        bits[(size_t)indicePorId[id] * palabras + u / 64] |= 1ULL << (u % 64);
    }
    delete[] cal;

    // Matriz simetrica: se calcula la mitad superior y se copia. O(n^2 * U/64)
    similitud = new float[(size_t)n * n];
    for (int i = 0; i < n; i++) {
        const Pelicula* a = obtenerPelicula(puntos[i].id);
        similitud[(size_t)i * n + i] = 1.0f;
        for (int j = i + 1; j < n; j++) {
            const Pelicula* b = obtenerPelicula(puntos[j].id);
            double genero = (puntos[i].genero == puntos[j].genero) ? 1.0 : 0.0;
            int dif = a->anio > b->anio ? a->anio - b->anio : b->anio - a->anio;
            double anio = dif >= ANIOS_ESCALA ? 0.0 : 1.0 - (double)dif / ANIOS_ESCALA;
            int inter = 0, uni = 0;
            for (int w = 0; w < palabras; w++) {
                unsigned long long x = bits[(size_t)i * palabras + w], y = bits[(size_t)j * palabras + w];
                inter += __builtin_popcountll(x & y);
                uni += __builtin_popcountll(x | y);
            }
            double colaborativo = uni > 0 ? (double)inter / uni : 0.0;
            float s = (float)(PESO_GENERO * genero + PESO_ANIO * anio + PESO_COLABORATIVO * colaborativo);
            similitud[(size_t)i * n + j] = s;
            similitud[(size_t)j * n + i] = s;
        }
    }
    delete[] bits;
}

// ================= 2. GRAFO DE VECINOS (Max-Heap) =================
// Para cada pelicula se insertan las n-1 candidatas en un Max-Heap y se
// extraen las K mejores: O(n log n) por pelicula, sin ordenar toda la fila.
static int masParecidas(int i, int k, int* destino, double* sims) {
    MaxHeap heap(n);
    for (int j = 0; j < n; j++) {
        if (j == i) continue;
        Candidato c;
        c.id = j;                                   // se guarda el indice
        c.puntaje = similitud[(size_t)i * n + j];
        c.compGenero = c.compCalidad = c.compPopularidad = c.compColaborativo = 0;
        c.usadasGenero = 0;
        heap.insertar(c);
    }
    int cuantos = 0;
    while (cuantos < k && !heap.vacio()) {
        Candidato c = heap.extraerMax();
        destino[cuantos] = c.id;
        if (sims != nullptr) sims[cuantos] = c.puntaje;
        cuantos++;
    }
    intercambiosHeap += heap.intercambios();
    return cuantos;
}

static void construirVecinos() {
    aristasGrafo = 0;
    for (int i = 0; i < n; i++) {
        puntos[i].numVecinos = masParecidas(i, MAPA_K_VECINOS, puntos[i].vecinos, nullptr);
        aristasGrafo += puntos[i].numVecinos;
    }
}

// ================= 3. LAYOUT POR FUERZAS =================
static void calcularLayout() {
    // Centros de las islas: los generos mas grandes cerca del centro, el resto
    // en espiral (filotaxis, angulo aureo), asi no se amontonan.
    int tam[MAX_GENEROS];
    bool usado[MAX_GENEROS];
    for (int g = 0; g < numGeneros; g++) { tam[g] = 0; usado[g] = false; }
    for (int i = 0; i < n; i++) tam[puntos[i].genero]++;
    for (int k = 0; k < numGeneros; k++) {
        int mejor = -1;                      // seleccion del mayor que falta (g es pequeno)
        for (int g = 0; g < numGeneros; g++)
            if (!usado[g] && (mejor < 0 || tam[g] > tam[mejor])) mejor = g;
        usado[mejor] = true;
        double r = RADIO_ISLAS * sqrt((k + 0.35) / numGeneros);
        double ang = k * 2.39996323;
        centroX[mejor] = r * cos(ang);
        centroY[mejor] = r * sin(ang);
    }

    double* px = new double[n];
    double* py = new double[n];
    double* dx = new double[n];
    double* dy = new double[n];
    for (int i = 0; i < n; i++) {
        double a = aleatorio() * 6.2831853, r = aleatorio() * 0.12;
        px[i] = centroX[puntos[i].genero] + r * cos(a);
        py[i] = centroY[puntos[i].genero] + r * sin(a);
    }

    const double k = DISTANCIA_IDEAL;
    for (int it = 0; it < ITERACIONES; it++) {
        double temperatura = TEMPERATURA_INICIAL * (1.0 - (double)it / ITERACIONES) + 0.001;
        for (int i = 0; i < n; i++) { dx[i] = 0; dy[i] = 0; }

        // Repulsion entre todos los pares cercanos: k^2 / d. O(n^2)
        for (int i = 0; i < n; i++) {
            for (int j = i + 1; j < n; j++) {
                double ex = px[i] - px[j], ey = py[i] - py[j];
                if (ex > CORTE_REPULSION || ex < -CORTE_REPULSION || ey > CORTE_REPULSION || ey < -CORTE_REPULSION) continue;
                double d2 = ex * ex + ey * ey + 1e-9;
                double f = k * k / d2;               // (k^2 / d) * (vector / d)
                dx[i] += ex * f; dy[i] += ey * f;
                dx[j] -= ex * f; dy[j] -= ey * f;
            }
        }
        // Atraccion por las aristas del grafo de vecinos: d^2 / k * similitud. O(n K)
        for (int i = 0; i < n; i++) {
            for (int v = 0; v < puntos[i].numVecinos; v++) {
                int j = puntos[i].vecinos[v];
                double ex = px[i] - px[j], ey = py[i] - py[j];
                double d = sqrt(ex * ex + ey * ey) + 1e-9;
                double f = d / k * similitud[(size_t)i * n + j];   // (d^2/k) * (vector/d)
                dx[i] -= ex * f; dy[i] -= ey * f;
                dx[j] += ex * f; dy[j] += ey * f;
            }
        }
        // Atraccion hacia la isla de su genero (resorte lineal). O(n)
        for (int i = 0; i < n; i++) {
            dx[i] += (centroX[puntos[i].genero] - px[i]) * FUERZA_GENERO;
            dy[i] += (centroY[puntos[i].genero] - py[i]) * FUERZA_GENERO;
        }
        // Mover cada nodo como maximo "temperatura" (enfriamiento simulado)
        for (int i = 0; i < n; i++) {
            double d = sqrt(dx[i] * dx[i] + dy[i] * dy[i]);
            if (d > 1e-12) {
                double paso = d < temperatura ? d : temperatura;
                px[i] += dx[i] / d * paso;
                py[i] += dy[i] / d * paso;
            }
        }
    }

    // Normalizar a [-1, 1] conservando la proporcion
    double minX = px[0], maxX = px[0], minY = py[0], maxY = py[0];
    for (int i = 1; i < n; i++) {
        if (px[i] < minX) minX = px[i];
        if (px[i] > maxX) maxX = px[i];
        if (py[i] < minY) minY = py[i];
        if (py[i] > maxY) maxY = py[i];
    }
    double cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    double escala = 2.0 / ((maxX - minX) > (maxY - minY) ? (maxX - minX) : (maxY - minY));
    double sumX[MAX_GENEROS], sumY[MAX_GENEROS];
    for (int g = 0; g < numGeneros; g++) { sumX[g] = 0; sumY[g] = 0; }
    for (int i = 0; i < n; i++) {
        puntos[i].x = (px[i] - cx) * escala;
        puntos[i].y = (py[i] - cy) * escala;
        sumX[puntos[i].genero] += puntos[i].x;
        sumY[puntos[i].genero] += puntos[i].y;
    }
    // La etiqueta de cada isla va en el promedio de sus peliculas
    for (int g = 0; g < numGeneros; g++) {
        centroX[g] = tam[g] ? sumX[g] / tam[g] : 0;
        centroY[g] = tam[g] ? sumY[g] / tam[g] : 0;
    }
    delete[] px; delete[] py; delete[] dx; delete[] dy;
}

// ================= API =================

void mapaConstruir() {
    if (construido) return;
    chrono::steady_clock::time_point t0 = chrono::steady_clock::now();

    n = totalPeliculas();
    puntos = new PuntoMapa[n > 0 ? n : 1];
    maxId = 0;
    for (int i = 0; i < n; i++) {
        const Pelicula* p = peliculaPorIndice(i);
        puntos[i].id = p->id;
        puntos[i].genero = indiceGenero(p->genero);
        puntos[i].numVecinos = 0;
        puntos[i].x = puntos[i].y = 0;
        if (p->id > maxId) maxId = p->id;
    }
    indicePorId = new int[maxId + 1];
    for (int i = 0; i <= maxId; i++) indicePorId[i] = -1;
    for (int i = 0; i < n; i++)
        if (puntos[i].id >= 0) indicePorId[puntos[i].id] = i;

    if (n > 1) {
        calcularSimilitud();
        construirVecinos();
        calcularLayout();
    }
    construido = true;
    msConstruccion = chrono::duration<double, milli>(chrono::steady_clock::now() - t0).count();
}

int mapaCantidad() { mapaConstruir(); return n; }

const PuntoMapa* mapaPunto(int i) {
    mapaConstruir();
    return (i >= 0 && i < n) ? &puntos[i] : nullptr;
}

int mapaCantidadGeneros() { mapaConstruir(); return numGeneros; }

string mapaNombreGenero(int g) { return (g >= 0 && g < numGeneros) ? nombreGenero[g] : ""; }

void mapaCentroGenero(int g, double& x, double& y) {
    x = (g >= 0 && g < numGeneros) ? centroX[g] : 0;
    y = (g >= 0 && g < numGeneros) ? centroY[g] : 0;
}

static int indiceDe(int id) {
    return (id >= 0 && id <= maxId) ? indicePorId[id] : -1;
}

int mapaSimilares(int idPelicula, int cuantas, int* ids, double* sims) {
    mapaConstruir();
    int i = indiceDe(idPelicula);
    if (i < 0 || cuantas <= 0) return 0;
    int* indices = new int[cuantas];
    int k = masParecidas(i, cuantas, indices, sims);
    for (int t = 0; t < k; t++) ids[t] = puntos[indices[t]].id;
    delete[] indices;
    return k;
}

double mapaSimilitud(int idA, int idB) {
    mapaConstruir();
    int a = indiceDe(idA), b = indiceDe(idB);
    if (a < 0 || b < 0) return 0.0;
    return similitud[(size_t)a * n + b];
}

string mapaDiagnostico() {
    mapaConstruir();
    ostringstream o;
    o << fixed << setprecision(1)
      << "[DEV] Mapa: " << n << " peliculas, matriz de similitud " << n << "x" << n
      << ", grafo de vecinos con " << aristasGrafo << " aristas (K=" << MAPA_K_VECINOS << ")"
      << ", layout por fuerzas " << ITERACIONES << " iteraciones, " << numGeneros << " islas"
      << ", Max-Heap " << intercambiosHeap << " intercambios, construido en " << msConstruccion << " ms";
    return o.str();
}
