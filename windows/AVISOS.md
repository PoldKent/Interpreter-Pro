# Avisos de terceros

## LiveCaptions-Translator

Partes del código de esta carpeta se basan en LiveCaptions-Translator:
<https://github.com/SakiRinn/LiveCaptions-Translator>

Copyright (c) 2024 SakiRinn and other contributors.

Licencia Apache 2.0: <https://www.apache.org/licenses/LICENSE-2.0>

Cambios respecto del original: reescritura en un programa de consola de prueba (`PruebaLiveCaptions`) y en el
programa para Windows 11 (`InterpreterPro`), que envía el texto a la aplicación web en lugar de mostrarlo; lectura de varias ventanas de
Live Captions a la vez; automatización del cambio de idioma; mediciones de tiempo, consumo y ajustes.

Live Captions es un componente de Microsoft Windows; este proyecto no lo modifica ni lo redistribuye.

## NAudio

El programa `InterpreterPro` usa NAudio (paquetes `NAudio.Wasapi` y `NAudio.Core`) para escuchar los altavoces de
Windows en modo *loopback*: <https://github.com/naudio/NAudio>

Copyright (c) Mark Heath y colaboradores.

Licencia MIT: <https://opensource.org/license/mit>. Se distribuye sin modificar, como bibliotecas dentro de la
carpeta del programa.
