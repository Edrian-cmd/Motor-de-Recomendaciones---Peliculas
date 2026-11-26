#include <winsock2.h>
#include "servidor.h"
#include "modulos.h"
#include "persistencia.h"
#include "interprete.h"
#include "lexer.h"
#include "parser.h"
#include "mapa.h"
#include <string>
#include <sstream>
#include <fstream>
#include <iostream>
#include <iomanip>
#include <cstdlib>
#include <vector>

using namespace std;

// =====================================================================
// Interfaz grafica (Integrante 5): servidor HTTP minimo con Winsock.
//
// Flujo: el navegador pide GET /api/... -> se llama a la funcion del
// contrato -> se responde JSON. Las paginas (web/*.html) son estaticas.
// Es un servidor de un solo hilo: atiende una peticion a la vez, lo que
// evita condiciones de carrera sobre las estructuras del motor.
// =====================================================================

static Interprete interpreteGui;      // para la consola web y "dev on/off"
static string carpetaWeb = "web";
static bool seguirSirviendo = true;

// ================= UTILIDADES DE TEXTO =================

static string escaparJson(const string& s) {
    ostringstream o;
    for (size_t i = 0; i < s.size(); i++) {
        unsigned char c = (unsigned char)s[i];
        switch (c) {
            case '"':  o << "\\\""; break;
            case '\\': o << "\\\\"; break;
            case '\n': o << "\\n"; break;
            case '\r': break;
            case '\t': o << "\\t"; break;
            default:
                if (c < 0x20) o << "\\u00" << hex << setw(2) << setfill('0') << (int)c << dec;
                else o << s[i];
        }
    }
    return o.str();
}

static string cadenaJson(const string& s) {
    return "\"" + escaparJson(s) + "\"";
}

static string numeroJson(double x) {
    ostringstream o;
    o << fixed << setprecision(3) << x;
    return o.str();
}

static int valorHex(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

static string decodificarUrl(const string& s) {
    string r;
    for (size_t i = 0; i < s.size(); i++) {
        if (s[i] == '+') r += ' ';
        else if (s[i] == '%' && i + 2 < s.size() && valorHex(s[i + 1]) >= 0 && valorHex(s[i + 2]) >= 0) {
            r += (char)(valorHex(s[i + 1]) * 16 + valorHex(s[i + 2]));
            i += 2;
        } else r += s[i];
    }
    return r;
}

// Devuelve el valor de "clave" en una query "a=1&b=2" (decodificado), o "".
static string parametro(const string& query, const string& clave) {
    size_t pos = 0;
    while (pos <= query.size()) {
        size_t fin = query.find('&', pos);
        if (fin == string::npos) fin = query.size();
        string par = query.substr(pos, fin - pos);
        size_t igual = par.find('=');
        if (igual != string::npos && decodificarUrl(par.substr(0, igual)) == clave)
            return decodificarUrl(par.substr(igual + 1));
        pos = fin + 1;
    }
    return "";
}

static int parametroEntero(const string& query, const string& clave, int defecto) {
    string v = parametro(query, clave);
    if (v.empty()) return defecto;
    return atoi(v.c_str());
}

// ================= JSON DE DATOS DEL MOTOR =================

static string peliculaJson(const Pelicula* p) {
    ostringstream o;
    o << "{\"id\":" << p->id
      << ",\"titulo\":" << cadenaJson(p->titulo)
      << ",\"genero\":" << cadenaJson(p->genero)
      << ",\"anio\":" << p->anio
      << ",\"rating\":" << numeroJson(p->ratingPromedio)
      << ",\"votos\":" << p->numVotos
      << ",\"mias\":" << estrellasDelActivo(p->id) << "}";
    return o.str();
}

static string usuarioActivoJson() {
    ostringstream o;
    o << "{\"id\":" << usuarioActivo() << ",\"nombre\":" << cadenaJson(nombreUsuario(usuarioActivo())) << "}";
    return o.str();
}

static string textoJson(const string& texto) {
    return "{\"texto\":" + cadenaJson(texto) + ",\"usuario\":" + usuarioActivoJson() + "}";
}

static string apiEstado() {
    // Generos distintos del catalogo (lista corta, busqueda lineal en un string)
    string generos = "|";
    ostringstream lista;
    int m = totalPeliculas();
    bool primero = true;
    for (int i = 0; i < m; i++) {
        const Pelicula* p = peliculaPorIndice(i);
        if (p == nullptr) continue;
        if (generos.find("|" + p->genero + "|") == string::npos) {
            generos += p->genero + "|";
            lista << (primero ? "" : ",") << cadenaJson(p->genero);
            primero = false;
        }
    }
    int propias = 0;
    for (int i = 0; i < m; i++) {
        const Pelicula* p = peliculaPorIndice(i);
        if (p != nullptr && estrellasDelActivo(p->id) > 0) propias++;
    }
    ostringstream o;
    o << "{\"usuario\":" << usuarioActivoJson()
      << ",\"peliculas\":" << m
      << ",\"usuarios\":" << totalUsuarios()
      << ",\"calificacionesCargadas\":" << totalCalificacionesCargadas()
      << ",\"mias\":" << propias
      << ",\"dev\":" << (modoDevActivo() ? "true" : "false")
      << ",\"generos\":[" << lista.str() << "]}";
    return o.str();
}

static string apiPeliculas() {
    ostringstream o;
    o << "[";
    int m = totalPeliculas();
    for (int i = 0; i < m; i++) {
        const Pelicula* p = peliculaPorIndice(i);
        if (p == nullptr) continue;
        o << (i ? "," : "") << peliculaJson(p);
    }
    o << "]";
    return o.str();
}

static string apiUsuarios() {
    ostringstream o;
    o << "[";
    int id;
    string nombre;
    for (int i = 0; usuarioEnPosicion(i, id, nombre); i++)
        o << (i ? "," : "") << "{\"id\":" << id << ",\"nombre\":" << cadenaJson(nombre) << "}";
    o << "]";
    return o.str();
}

static string apiHistorial() {
    int capacidad = 64;
    Calificacion* buf = nullptr;
    int n = 0;
    while (true) {
        buf = new Calificacion[capacidad];
        n = calificacionesDelActivo(buf, capacidad);
        if (n < capacidad) break;
        delete[] buf;
        capacidad *= 2;
    }
    ostringstream o;
    o << "[";
    bool primero = true;
    for (int i = 0; i < n; i++) {
        const Pelicula* p = obtenerPelicula(buf[i].idPelicula);
        if (p == nullptr) continue;
        o << (primero ? "" : ",") << peliculaJson(p);
        primero = false;
    }
    o << "]";
    delete[] buf;
    return o.str();
}

// recomendar() devuelve texto; de cada linea "  1. [49] Alien (1979) - Sci-Fi - puntaje 82.5"
// se extraen el id y el puntaje para que la interfaz pueda dibujar tarjetas.
static string apiRecomendar(int n, const string& genero) {
    string texto = recomendar(n, genero);
    ostringstream items;
    istringstream lineas(texto);
    string linea;
    bool primero = true;
    while (getline(lineas, linea)) {
        size_t a = linea.find(". [");
        size_t b = linea.find(']', a == string::npos ? 0 : a);
        size_t c = linea.rfind("puntaje ");
        if (a == string::npos || b == string::npos || c == string::npos || linea.find("[DEV]") != string::npos)
            continue;
        int id = atoi(linea.substr(a + 3, b - a - 3).c_str());
        const Pelicula* p = obtenerPelicula(id);
        if (p == nullptr) continue;
        string pel = peliculaJson(p);
        pel.insert(pel.size() - 1, ",\"puntaje\":" + linea.substr(c + 8));
        items << (primero ? "" : ",") << pel;
        primero = false;
    }
    return "{\"texto\":" + cadenaJson(texto) + ",\"items\":[" + items.str() + "]}";
}

// Ejecuta f con el modo desarrollador encendido y lo deja como estaba.
static void forzarDev(bool encender) {
    bool salir;
    interpreteGui.procesarLinea(encender ? "dev on" : "dev off", salir);
}

// Vecinos del usuario activo en el grafo: se leen de la linea [DEV]
// "Adyacencia de U1: U1->[U36:0.04, U31:0.05]" que produce afinidad().
static string apiVecinos() {
    int activo = usuarioActivo();
    int otro = -1, id;
    string nombre;
    for (int i = 0; usuarioEnPosicion(i, id, nombre); i++)
        if (id != activo) { otro = id; break; }
    if (otro < 0) return "[]";

    bool estaba = modoDevActivo();
    if (!estaba) forzarDev(true);
    string texto = afinidad(otro);
    if (!estaba) forzarDev(false);

    size_t pos = texto.find("Adyacencia de U");
    ostringstream o;
    o << "[";
    if (pos != string::npos) {
        size_t ini = texto.find("->[", pos);
        size_t fin = texto.find(']', ini);
        if (ini != string::npos && fin != string::npos) {
            string lista = texto.substr(ini + 3, fin - ini - 3);
            bool primero = true;
            size_t k = 0;
            while ((k = lista.find('U', k)) != string::npos) {
                size_t dos = lista.find(':', k);
                if (dos == string::npos) break;
                int v = atoi(lista.substr(k + 1, dos - k - 1).c_str());
                double sim = atof(lista.substr(dos + 1).c_str());
                o << (primero ? "" : ",") << "{\"id\":" << v << ",\"nombre\":"
                  << cadenaJson(nombreUsuario(v)) << ",\"similitud\":" << numeroJson(sim) << "}";
                primero = false;
                k = dos;
            }
        }
    }
    o << "]";
    return o.str();
}

// Diagnostico de cada estructura con el modo dev forzado (para el panel).
static string apiDiagnostico() {
    bool estaba = modoDevActivo();
    if (!estaba) forzarDev(true);
    int primero = -1;
    const Pelicula* p0 = peliculaPorIndice(0);
    if (p0 != nullptr) primero = p0->id;
    int otro = usuarioActivo() == 1 ? 2 : 1;
    string hash = buscarPorId(primero);
    string avl = buscarPorAnio(2000, 2000);
    string heap = recomendar(5, "");
    string grafo = afinidad(otro);
    string perfil = verHistorial();
    string stats = estadisticas();
    if (!estaba) forzarDev(false);
    return "{\"hash\":" + cadenaJson(hash) + ",\"avl\":" + cadenaJson(avl) +
           ",\"heap\":" + cadenaJson(heap) + ",\"grafo\":" + cadenaJson(grafo) +
           ",\"perfil\":" + cadenaJson(perfil) + ",\"estadisticas\":" + cadenaJson(stats) + "}";
}

// ================= ENRUTADOR =================

struct Respuesta {
    int codigo;
    string tipo;
    string cuerpo;
};

static Respuesta json(const string& cuerpo) {
    Respuesta r;
    r.codigo = 200;
    r.tipo = "application/json; charset=utf-8";
    r.cuerpo = cuerpo;
    return r;
}

// ================= MAPA DE PELICULAS =================

// El mundo completo: puntos (con sus vecinos para dibujar la red) y las islas.
static string apiMapa() {
    mapaConstruir();
    ostringstream o;
    o << fixed << setprecision(4) << "{\"generos\":[";
    for (int g = 0; g < mapaCantidadGeneros(); g++) {
        double x, y;
        mapaCentroGenero(g, x, y);
        o << (g ? "," : "") << "{\"nombre\":" << cadenaJson(mapaNombreGenero(g)) << ",\"x\":" << x << ",\"y\":" << y << "}";
    }
    o << "],\"puntos\":[";
    for (int i = 0; i < mapaCantidad(); i++) {
        const PuntoMapa* m = mapaPunto(i);
        const Pelicula* p = obtenerPelicula(m->id);
        o << (i ? "," : "") << "{\"id\":" << m->id << ",\"x\":" << m->x << ",\"y\":" << m->y
          << ",\"g\":" << m->genero << ",\"t\":" << cadenaJson(p->titulo) << ",\"a\":" << p->anio
          << ",\"v\":" << p->numVotos << ",\"r\":" << setprecision(2) << p->ratingPromedio << setprecision(4) << ",\"nb\":[";
        for (int k = 0; k < m->numVecinos; k++) o << (k ? "," : "") << m->vecinos[k];
        o << "]}";
    }
    o << "],\"dev\":" << cadenaJson(mapaDiagnostico()) << "}";
    return o.str();
}

static string apiSimilares(int id, int n) {
    if (n <= 0 || n > 50) n = 20;
    int ids[50];
    double sims[50];
    int k = mapaSimilares(id, n, ids, sims);
    ostringstream o;
    o << "{\"items\":[";
    for (int i = 0; i < k; i++) {
        const Pelicula* p = obtenerPelicula(ids[i]);
        if (p == nullptr) continue;
        string pel = peliculaJson(p);
        pel.insert(pel.size() - 1, ",\"sim\":" + numeroJson(sims[i]));
        o << (i ? "," : "") << pel;
    }
    o << "]}";
    return o.str();
}

// Capa personal: lo que califico el usuario activo y sus recomendaciones,
// cada una con la favorita del usuario (>= 4 estrellas) que mas se le parece,
// para dibujar en el mapa la linea "te la recomiendo porque te gusto X".
static string apiCapa(int n, const string& genero) {
    if (n < 1 || n > 50) n = 12;              // mismo limite que el parser
    int capacidad = 64;
    Calificacion* propias = nullptr;
    int h = 0;
    while (true) {
        propias = new Calificacion[capacidad];
        h = calificacionesDelActivo(propias, capacidad);
        if (h < capacidad) break;
        delete[] propias;
        capacidad *= 2;
    }
    ostringstream o;
    o << "{\"usuario\":" << usuarioActivoJson() << ",\"calificadas\":[";
    for (int i = 0; i < h; i++)
        o << (i ? "," : "") << "{\"id\":" << propias[i].idPelicula << ",\"e\":" << propias[i].estrellas << "}";
    o << "],\"recomendadas\":[";

    string texto = recomendar(n, genero);
    istringstream lineas(texto);
    string linea;
    bool primero = true;
    while (getline(lineas, linea)) {
        size_t a = linea.find(". [");
        size_t b = linea.find(']', a == string::npos ? 0 : a);
        size_t c = linea.rfind("puntaje ");
        if (a == string::npos || b == string::npos || c == string::npos || linea.find("[DEV]") != string::npos)
            continue;
        int id = atoi(linea.substr(a + 3, b - a - 3).c_str());
        int porque = 0;
        double mejor = -1;
        for (int i = 0; i < h; i++) {
            if (propias[i].estrellas < 4) continue;
            double s = mapaSimilitud(id, propias[i].idPelicula);
            if (s > mejor) { mejor = s; porque = propias[i].idPelicula; }
        }
        o << (primero ? "" : ",") << "{\"id\":" << id << ",\"puntaje\":" << linea.substr(c + 8)
          << ",\"porque\":" << porque << ",\"sim\":" << numeroJson(mejor < 0 ? 0 : mejor) << "}";
        primero = false;
    }
    delete[] propias;
    o << "]}";
    return o.str();
}

// Analizador lexico + sintactico en vivo para la barra del mapa: devuelve
// los tokens (AFD del Int.5) y si la linea es un comando valido o no.
static string apiTokens(const string& linea) {
    Lexer lexer(linea);
    vector<Token> tokens = lexer.tokenizar();
    ostringstream o;
    o << "{\"tokens\":[";
    for (size_t i = 0; i < tokens.size(); i++) {
        if (tokens[i].tipo == TipoToken::FIN) continue;
        o << (i ? "," : "") << "{\"tipo\":" << cadenaJson(nombreToken(tokens[i].tipo))
          << ",\"lexema\":" << cadenaJson(tokens[i].lexema) << ",\"columna\":" << tokens[i].columna << "}";
    }
    bool esComando = false;
    if (!tokens.empty()) {
        TipoToken t = tokens[0].tipo;
        esComando = t == TipoToken::BUSCAR || t == TipoToken::CALIFICAR || t == TipoToken::RECOMENDAR ||
                    t == TipoToken::EXPLICAR || t == TipoToken::DESHACER || t == TipoToken::HISTORIAL ||
                    t == TipoToken::DESCUBRIR || t == TipoToken::SIGUIENTE || t == TipoToken::AFINIDAD ||
                    t == TipoToken::DEV || t == TipoToken::AYUDA || t == TipoToken::SALIR ||
                    t == TipoToken::USUARIO || t == TipoToken::ESTADISTICAS || t == TipoToken::COMPARAR;
    }
    Parser parser(tokens);
    Comando* cmd = parser.parsear();
    bool valido = cmd != nullptr;
    string comando = valido ? nombreComando(cmd->tipo) : "";
    delete cmd;
    o << "],\"esComando\":" << (esComando ? "true" : "false")
      << ",\"valido\":" << (valido ? "true" : "false")
      << ",\"comando\":" << cadenaJson(comando)
      << ",\"error\":" << cadenaJson(valido ? "" : parser.mensajeError()) << "}";
    return o.str();
}

static Respuesta despacharApi(const string& ruta, const string& q) {
    if (ruta == "/api/estado")       return json(apiEstado());
    if (ruta == "/api/mapa")         return json(apiMapa());
    if (ruta == "/api/similares")    return json(apiSimilares(parametroEntero(q, "id", 0), parametroEntero(q, "n", 20)));
    if (ruta == "/api/capa")         return json(apiCapa(parametroEntero(q, "n", 12), parametro(q, "genero")));
    if (ruta == "/api/tokens")       return json(apiTokens(parametro(q, "linea")));
    if (ruta == "/api/peliculas")    return json(apiPeliculas());
    if (ruta == "/api/usuarios")     return json(apiUsuarios());
    if (ruta == "/api/historial")    return json(apiHistorial());
    if (ruta == "/api/vecinos")      return json(apiVecinos());
    if (ruta == "/api/diagnostico")  return json(apiDiagnostico());
    if (ruta == "/api/recomendar")
        return json(apiRecomendar(parametroEntero(q, "n", 10), parametro(q, "genero")));
    if (ruta == "/api/explicar") {
        // explicar() trabaja sobre la ultima lista de recomendar(); con
        // completo=1 se arma antes el ranking de todo el catalogo para poder
        // explicar cualquier pelicula que el usuario no haya calificado.
        if (parametro(q, "completo") == "1") recomendar(totalPeliculas(), "");
        return json(textoJson(explicar(parametroEntero(q, "id", 0))));
    }
    if (ruta == "/api/afinidad")     return json(textoJson(afinidad(parametroEntero(q, "usuario", 0))));
    if (ruta == "/api/estadisticas") return json(textoJson(estadisticas()));
    if (ruta == "/api/comparar") {
        if (!parametro(q, "id").empty()) return json(textoJson(compararPorId(parametroEntero(q, "id", 0))));
        return json(textoJson(compararPorAnio(parametroEntero(q, "desde", 1990), parametroEntero(q, "hasta", 1999))));
    }
    if (ruta == "/api/buscar") {
        string tipo = parametro(q, "tipo");
        if (tipo == "id")     return json(textoJson(buscarPorId(parametroEntero(q, "id", 0))));
        if (tipo == "genero") return json(textoJson(buscarPorGenero(parametro(q, "genero"))));
        return json(textoJson(buscarPorAnio(parametroEntero(q, "desde", 2000), parametroEntero(q, "hasta", 2000))));
    }
    // ---- acciones que cambian datos: se guardan en disco al momento ----
    if (ruta == "/api/calificar") {
        string t = calificar(parametroEntero(q, "id", 0), parametroEntero(q, "estrellas", 0));
        guardarDatos();
        return json(textoJson(t));
    }
    if (ruta == "/api/deshacer") { string t = deshacer(); guardarDatos(); return json(textoJson(t)); }
    if (ruta == "/api/usuario")  { string t = cambiarUsuario(parametroEntero(q, "id", 0)); guardarDatos(); return json(textoJson(t)); }
    if (ruta == "/api/descubrir") return json(textoJson(descubrir()));
    if (ruta == "/api/siguiente") {
        string t = siguiente();
        size_t a = t.find("[ID ");
        string pel = "null";
        if (a != string::npos) {
            const Pelicula* p = obtenerPelicula(atoi(t.substr(a + 4).c_str()));
            if (p != nullptr) pel = peliculaJson(p);
        }
        return json("{\"texto\":" + cadenaJson(t) + ",\"pelicula\":" + pel + "}");
    }
    if (ruta == "/api/comando") {
        bool salir = false;
        string t = interpreteGui.procesarLinea(parametro(q, "linea"), salir);
        guardarDatos();
        if (salir) t = "Para cerrar el motor usa el boton Apagar o cierra la ventana negra.";
        return json("{\"texto\":" + cadenaJson(t) + ",\"usuario\":" + usuarioActivoJson() +
                    ",\"dev\":" + (modoDevActivo() ? "true" : "false") + "}");
    }
    if (ruta == "/api/apagar") {
        guardarDatos();
        seguirSirviendo = false;
        return json("{\"texto\":\"Motor apagado. Datos guardados. Ya puedes cerrar esta pestana.\"}");
    }
    Respuesta r;
    r.codigo = 404;
    r.tipo = "application/json; charset=utf-8";
    r.cuerpo = "{\"texto\":\"Ruta desconocida\"}";
    return r;
}

static string tipoContenido(const string& ruta) {
    size_t punto = ruta.rfind('.');
    string ext = punto == string::npos ? "" : ruta.substr(punto);
    if (ext == ".html") return "text/html; charset=utf-8";
    if (ext == ".css")  return "text/css; charset=utf-8";
    if (ext == ".js")   return "application/javascript; charset=utf-8";
    if (ext == ".svg")  return "image/svg+xml";
    if (ext == ".png")  return "image/png";
    if (ext == ".ico")  return "image/x-icon";
    return "application/octet-stream";
}

static Respuesta archivoEstatico(string ruta) {
    if (ruta == "/") ruta = "/index.html";
    Respuesta r;
    if (ruta.find("..") != string::npos) {      // nunca salir de la carpeta web/
        r.codigo = 403; r.tipo = "text/plain"; r.cuerpo = "Prohibido";
        return r;
    }
    ifstream f((carpetaWeb + ruta).c_str(), ios::binary);
    if (!f.is_open()) {
        r.codigo = 404; r.tipo = "text/plain; charset=utf-8"; r.cuerpo = "No encontrado: " + ruta;
        return r;
    }
    ostringstream contenido;
    contenido << f.rdbuf();
    r.codigo = 200;
    r.tipo = tipoContenido(ruta);
    r.cuerpo = contenido.str();
    return r;
}

// ================= SOCKETS =================

static void enviarTodo(SOCKET s, const string& datos) {
    size_t enviado = 0;
    while (enviado < datos.size()) {
        int n = send(s, datos.data() + enviado, (int)(datos.size() - enviado), 0);
        if (n <= 0) return;
        enviado += (size_t)n;
    }
}

static void atender(SOCKET cliente) {
    string pedido;
    char buf[4096];
    while (pedido.find("\r\n\r\n") == string::npos && pedido.size() < 65536) {
        int n = recv(cliente, buf, sizeof(buf), 0);
        if (n <= 0) break;
        pedido.append(buf, n);
    }
    // Primera linea: "GET /api/x?a=1 HTTP/1.1"
    size_t esp1 = pedido.find(' ');
    size_t esp2 = esp1 == string::npos ? string::npos : pedido.find(' ', esp1 + 1);
    if (esp2 == string::npos) return;
    string objetivo = pedido.substr(esp1 + 1, esp2 - esp1 - 1);
    size_t interr = objetivo.find('?');
    string ruta = objetivo.substr(0, interr);
    string query = interr == string::npos ? "" : objetivo.substr(interr + 1);

    Respuesta r = ruta.compare(0, 5, "/api/") == 0 ? despacharApi(ruta, query) : archivoEstatico(ruta);
    if (ruta.compare(0, 5, "/api/") == 0)
        cout << "  " << ruta << (query.empty() ? "" : "?" + query) << "\n";

    ostringstream cab;
    cab << "HTTP/1.1 " << r.codigo << (r.codigo == 200 ? " OK" : " Error") << "\r\n"
        << "Content-Type: " << r.tipo << "\r\n"
        << "Content-Length: " << r.cuerpo.size() << "\r\n"
        << "Cache-Control: no-store\r\n"
        << "Connection: close\r\n\r\n";
    enviarTodo(cliente, cab.str() + r.cuerpo);
}

static string buscarCarpetaWeb() {
    const char* candidatas[] = { "web", "../web", "../../web" };
    for (int i = 0; i < 3; i++) {
        ifstream f((string(candidatas[i]) + "/index.html").c_str());
        if (f.is_open()) return candidatas[i];
    }
    return "web";
}

int iniciarServidorGui(int puerto, bool abrirNavegador) {
    cout << "=== MOTOR DE RECOMENDACIONES - INTERFAZ GRAFICA ===\n";
    if (!cargarDatos()) {
        cout << "ERROR: no se pudo cargar data/peliculas.txt\n";
        return 1;
    }
    carpetaWeb = buscarCarpetaWeb();

    WSADATA wsa;
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
        cout << "ERROR: no se pudo iniciar Winsock\n";
        return 1;
    }
    SOCKET servidor = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    sockaddr_in dir;
    dir.sin_family = AF_INET;
    dir.sin_addr.s_addr = htonl(INADDR_LOOPBACK);      // solo esta PC

    // Si el puerto esta ocupado se prueban los 10 siguientes
    int elegido = -1;
    for (int p = puerto; p < puerto + 10; p++) {
        dir.sin_port = htons((unsigned short)p);
        if (bind(servidor, (sockaddr*)&dir, sizeof(dir)) == 0) { elegido = p; break; }
    }
    if (elegido < 0 || listen(servidor, 16) != 0) {
        cout << "ERROR: no hay puerto libre entre " << puerto << " y " << puerto + 9 << "\n";
        closesocket(servidor);
        WSACleanup();
        return 1;
    }

    ostringstream url;
    url << "http://127.0.0.1:" << elegido << "/";
    cout << "Catalogo: " << totalPeliculas() << " peliculas | Usuarios: " << totalUsuarios() << "\n";
    cout << "Interfaz lista en " << url.str() << "  (paginas en " << carpetaWeb << "/)\n";
    cout << "Deja esta ventana abierta. Para terminar usa el boton Apagar o Ctrl+C.\n\n";
    if (abrirNavegador) {
        string abrir = "start \"\" \"" + url.str() + "\"";
        system(abrir.c_str());
    }

    while (seguirSirviendo) {
        SOCKET cliente = accept(servidor, nullptr, nullptr);
        if (cliente == INVALID_SOCKET) continue;
        atender(cliente);
        shutdown(cliente, SD_SEND);
        closesocket(cliente);
    }
    closesocket(servidor);
    WSACleanup();
    guardarDatos();
    cout << "Motor apagado. Datos guardados.\n";
    return 0;
}
