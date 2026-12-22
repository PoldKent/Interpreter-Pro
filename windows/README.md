# Interpreter Pro para Windows

Esta carpeta contiene el código nativo de la versión para Windows 11, que obtiene el texto de los subtítulos
en directo de Windows (Live Captions) y lo muestra en la interfaz web de Interpreter Pro. La aplicación web
sigue siendo la interfaz principal y la versión para todos los demás equipos.

| Carpeta | Contenido |
| --- | --- |
| `InterpreterPro/` | Programa portable para Windows 10 (2004 o posterior) y 11 (versión 0.10). Muestra la aplicación web publicada en una ventana (WebView2) y le entrega el sonido de los altavoces sin compartir la pantalla, de la salida predeterminada o de la que se elija por su nombre de Windows (`SpeakerCapture.cs`, WASAPI *loopback* con NAudio; `js/native-audio.js`). En Windows 11 abre además dos Live Captions ocultas (inglés y español; solo una, sin cerrar la de la persona, si se eligió un solo idioma) y envía su texto a la página, que lo usa como texto en vivo mientras nuestro motor escribe la frase definitiva (modo híbrido, `js/lc-hybrid.js` y `js/lc-bridge.js`). La ventana flotante es una ventana propia, siempre encima y con transparencia real (`FloatWindow.cs`, WebView2CompositionControl); con «En dos ventanas» hay una para el inglés y otra para el español. Guarda sus datos en `datos/`, junto al programa (`Portable.cs`), y se actualiza solo desde el último release (`Updater.cs`, `js/program-update.js`). Con `--registro` guarda cada lectura de Live Captions para ajustar el modo. |

## Compilación y publicación

GitHub Actions compila el programa en Windows (`.github/workflows/windows-programa.yml`) y lo publica como artefacto
descargable de cada ejecución.

El programa se publica con muy pocos archivos: `InterpreterPro.exe` lleva dentro .NET, WPF, WebView2 y NAudio, y a su lado
solo quedan las bibliotecas nativas que WPF y WebView2 no pueden cargar desde dentro del .exe (`*_cor3.dll` y
`WebView2Loader.dll`), más `LEEME.txt`. El .exe no está comprimido ni se descomprime en una carpeta temporal al abrirse:
ese formato era el que Chrome bloqueaba como «peligroso». Las opciones están en `InterpreterPro.csproj`, y los flujos de
compilación fallan si la carpeta llega a tener más de 10 archivos. Al actualizarse desde la versión 0.5 o anterior, el
programa traslada a `version-anterior` las bibliotecas sueltas que ya no usa (`Updater.cs`).

Cada versión nueva de la web que llega a `main` se publica además como release de GitHub
(`.github/workflows/release.yml`) con dos archivos de nombre fijo: `InterpreterPro-Windows.zip` (el programa, en la
carpeta `InterpreterPro`) e `InterpreterPro-Windows.json` (versión del programa, dirección del ZIP y huella
SHA-256), que el programa consulta para actualizarse. El número del release es el de la web (`index.html`,
`id="app-version"`); el del programa es el de `InterpreterPro.csproj` y solo cambia cuando cambia el programa, así que
el programa se descarga solo cuando hay una versión suya nueva. Para compilarlo a mano se necesita el SDK de .NET 10:

```
dotnet publish windows/InterpreterPro -c Release -o publicar/InterpreterPro
```

## Origen

La forma de abrir, ocultar y leer Live Captions sigue el método de
[LiveCaptions-Translator](https://github.com/SakiRinn/LiveCaptions-Translator) (SakiRinn y colaboradores,
licencia Apache-2.0). Véase [AVISOS.md](AVISOS.md).
