# Interpreter Pro para Windows

Esta carpeta contiene el código nativo de la versión para Windows 11, que obtiene el texto de los subtítulos
en directo de Windows (Live Captions) y lo muestra en la interfaz web de Interpreter Pro. La aplicación web
sigue siendo la interfaz principal y la versión para todos los demás equipos.

| Carpeta | Contenido |
| --- | --- |
| `InterpreterPro/` | Programa portable para Windows 10 (2004 o posterior) y 11 (versión 0.5). Muestra la aplicación web publicada en una ventana (WebView2) y le entrega el sonido de los altavoces sin compartir la pantalla, de la salida predeterminada o de la que se elija por su nombre de Windows (`SpeakerCapture.cs`, WASAPI *loopback* con NAudio; `js/native-audio.js`). En Windows 11 abre además dos Live Captions ocultas (inglés y español) y envía su texto a la página, que lo usa como texto en vivo mientras nuestro motor escribe la frase definitiva (modo híbrido, `js/lc-hybrid.js` y `js/lc-bridge.js`). La ventana flotante es una ventana propia, siempre encima y con transparencia real (`FloatWindow.cs`, WebView2CompositionControl). Guarda sus datos en `datos/`, junto al programa (`Portable.cs`), y se actualiza solo desde el último release (`Updater.cs`, `js/program-update.js`). Con `--registro` guarda cada lectura de Live Captions para ajustar el modo. |
| `PruebaLiveCaptions/` | Programa de prueba. Por defecto mide la precisión de Live Captions sobre el audio de referencia (`referencia-prueba.wav`, el mismo que mide la página `prueba.html`), para compararla con el motor web; desde la 0.6.0 pregunta si hacer la prueba estándar o la exigente (`prueba-exigente.wav`, o `--exigente`). Con `--fase0` ejecuta la prueba técnica de la fase 0 (dos instancias, cambio de idioma, latencia). |

## Compilación y publicación

GitHub Actions compila cada programa en Windows (`.github/workflows/windows-prueba.yml` y
`.github/workflows/windows-programa.yml`) y lo publica como artefacto descargable de cada ejecución.

Cada versión nueva de la web que llega a `main` se publica además como release de GitHub
(`.github/workflows/release.yml`) con dos archivos de nombre fijo: `InterpreterPro-Windows.zip` (el programa, en la
carpeta `InterpreterPro`) e `InterpreterPro-Windows.json` (versión del programa, dirección del ZIP y huella
SHA-256), que el programa consulta para actualizarse. El número del release es el de la web (`index.html`,
`id="app-version"`); el del programa es el de `InterpreterPro.csproj` y solo cambia cuando cambia el programa, así que
el programa se descarga solo cuando hay una versión suya nueva. Para compilarlo a mano se necesita el SDK de .NET 10:

```
dotnet publish windows/PruebaLiveCaptions -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true
```

## Origen

La forma de abrir, ocultar y leer Live Captions sigue el método de
[LiveCaptions-Translator](https://github.com/SakiRinn/LiveCaptions-Translator) (SakiRinn y colaboradores,
licencia Apache-2.0). Véase [AVISOS.md](AVISOS.md).
