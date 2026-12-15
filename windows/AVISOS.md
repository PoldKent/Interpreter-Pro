# Avisos de terceros

## LiveCaptions-Translator

Partes del código de esta carpeta se basan en LiveCaptions-Translator:
<https://github.com/SakiRinn/LiveCaptions-Translator>

Copyright (c) 2024 SakiRinn and other contributors.

Licencia Apache 2.0: <https://www.apache.org/licenses/LICENSE-2.0>

Cambios respecto del original: reescritura en el programa para Windows (`InterpreterPro`), que envía el texto a la
aplicación web en lugar de mostrarlo, y lectura de dos ventanas de Live Captions a la vez (inglés y español). Las pruebas
de la fase 0 (cambio de idioma, latencia, segunda instancia) se hicieron con el programa `PruebaLiveCaptions`, retirado
en la versión 1.2.8 del repositorio; sigue en el historial de git.

Live Captions es un componente de Microsoft Windows; este proyecto no lo modifica ni lo redistribuye.

## NAudio

El programa `InterpreterPro` usa NAudio (paquetes `NAudio.Wasapi` y `NAudio.Core`) para escuchar los altavoces de
Windows en modo *loopback*: <https://github.com/naudio/NAudio>

Copyright (c) Mark Heath y colaboradores.

Licencia MIT: <https://opensource.org/license/mit>. Se distribuye sin modificar, dentro de `InterpreterPro.exe`.
