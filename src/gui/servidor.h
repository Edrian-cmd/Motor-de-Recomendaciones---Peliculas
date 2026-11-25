#ifndef SERVIDOR_H
#define SERVIDOR_H

// Interfaz grafica: servidor HTTP local (solo 127.0.0.1) que sirve las paginas
// de la carpeta web/ y una API JSON que llama a las funciones del contrato
// (modulos.h). No contiene estructuras de datos del curso: solo traduce
// peticiones del navegador a llamadas del motor.
//
// Uso: motor.exe --gui [puerto] [--sin-navegador]   (puerto por defecto 8080)

// abrirNavegador = false con --sin-navegador (util para pruebas)
int iniciarServidorGui(int puerto, bool abrirNavegador);

#endif
