#include "interprete.h"
#include "servidor.h"
#include <string>
#include <cstdlib>

// motor.exe                                  -> interprete de comandos en la consola
// motor.exe --gui [puerto] [--sin-navegador] -> interfaz grafica en el navegador
int main(int argc, char* argv[]) {
    if (argc > 1 && std::string(argv[1]) == "--gui") {
        int puerto = 8080;
        bool abrir = true;
        for (int i = 2; i < argc; i++) {
            std::string a = argv[i];
            if (a == "--sin-navegador") abrir = false;
            else if (std::atoi(a.c_str()) > 0) puerto = std::atoi(a.c_str());
        }
        return iniciarServidorGui(puerto, abrir);
    }

    Interprete interprete;
    interprete.ejecutar();
    return 0;
}