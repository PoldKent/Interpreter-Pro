# Interpreter Pro para Windows 11 (etapa 2)

Esta carpeta contiene el código nativo de la versión para Windows 11, que obtiene el texto de los subtítulos
en directo de Windows (Live Captions) y lo muestra en la interfaz web de Interpreter Pro. La aplicación web
sigue siendo la interfaz principal y la versión para todos los demás equipos.

| Carpeta | Contenido |
| --- | --- |
| `InterpreterPro/` | Programa para Windows 11 (versión de prueba 0.1). Muestra la aplicación web publicada en una ventana (WebView2), abre dos Live Captions ocultas (inglés y español) y envía su texto a la página, que lo usa como texto en vivo mientras nuestro motor escribe la frase definitiva (modo híbrido, `js/lc-hybrid.js` y `js/lc-bridge.js`). Con `--registro` guarda cada lectura de Live Captions para ajustar el modo. |
| `PruebaLiveCaptions/` | Programa de prueba. Por defecto mide la precisión de Live Captions sobre el audio de referencia (`referencia-prueba.wav`, el mismo que mide la página `prueba.html`), para compararla con el motor web; desde la 0.6.0 pregunta si hacer la prueba estándar o la exigente (`prueba-exigente.wav`, o `--exigente`). Con `--fase0` ejecuta la prueba técnica de la fase 0 (dos instancias, cambio de idioma, latencia). |

## Compilación

GitHub Actions compila cada programa en Windows (`.github/workflows/windows-prueba.yml` y
`.github/workflows/windows-programa.yml`) y lo publica como artefacto descargable de cada ejecución. Para compilarlo a mano se necesita el SDK de .NET 10:

```
dotnet publish windows/PruebaLiveCaptions -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true
```

## Origen

La forma de abrir, ocultar y leer Live Captions sigue el método de
[LiveCaptions-Translator](https://github.com/SakiRinn/LiveCaptions-Translator) (SakiRinn y colaboradores,
licencia Apache-2.0). Véase [AVISOS.md](AVISOS.md).
