#ifndef PERSISTENCIA_H
#define PERSISTENCIA_H

// Integrante 5 (Edrian): persistencia de usuarios y calificaciones.
// cargarDatos(), guardarDatos() y cambiarUsuario() estan en modulos.h.
// Aqui va lo propio del modulo, que usa el interprete para sus mensajes.

#include <string>

int totalUsuarios();                         // usuarios leidos de data/usuarios.txt (+ nuevos)
int totalCalificacionesCargadas();           // filas validas leidas al iniciar
std::string nombreUsuario(int idUsuario);    // "" si no existe
// Recorre la lista de usuarios por posicion (0..totalUsuarios()-1), para la
// interfaz grafica. false si i esta fuera de rango. O(i)
bool usuarioEnPosicion(int i, int& id, std::string& nombre);

// Copia en destino (hasta max) las calificaciones de TODOS los usuarios:
// las pendientes de la lista + las del usuario activo. Devuelve cuantas copio
// (si devuelve max, puede haber mas: pedir de nuevo con un arreglo mayor).
// La usa el mapa de peliculas para el parecido colaborativo. O(P + H)
int calificacionesComunidad(Calificacion* destino, int max);

#endif
