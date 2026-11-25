#ifndef INTERPRETE_H
#define INTERPRETE_H

#include <string>
#include "ast.h"

class Interprete {
public:
    Interprete();
    void ejecutar();                    // bucle principal (consola)

    // Procesa una sola linea de comando y devuelve la respuesta como texto
    // (incluye los mensajes de error del parser). La usa la interfaz grafica.
    // esSalir queda en true si la linea era "salir".
    std::string procesarLinea(const std::string& linea, bool& esSalir);

private:
    bool modoDev;
    std::string despachar(const Comando& cmd);
    std::string textoAyuda() const;
};

#endif