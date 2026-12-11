# Interpreter Pro para Windows 11 (etapa 2)

Esta carpeta contiene el código nativo de la versión para Windows 11, que obtiene el texto de los subtítulos
en directo de Windows (Live Captions) y lo muestra en la interfaz web de Interpreter Pro. La aplicación web
sigue siendo la interfaz principal y la versión para todos los demás equipos.

| Carpeta | Contenido |
| --- | --- |
| `PruebaLiveCaptions/` | Programa de prueba de la fase 0. La versión 0.1 comprobó dos instancias, idioma por instancia, consumo, dispositivos y dónde se guarda el idioma; la 0.2 mide las palabras perdidas en cada cambio de idioma por tres vías, la latencia de Live Captions y dos trucos para abrir una segunda instancia; la 0.3 añade la vía con el proceso preparado, la investigación de cómo Live Captions impide una segunda copia y tres trucos más (otro escritorio de Windows, cerrar sus objetos de instancia única y ambos a la vez). |

## Compilación

GitHub Actions compila el programa en Windows (`.github/workflows/windows-prueba.yml`) y lo publica como
artefacto descargable de cada ejecución. Para compilarlo a mano se necesita el SDK de .NET 10:

```
dotnet publish windows/PruebaLiveCaptions -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true
```

## Origen

La forma de abrir, ocultar y leer Live Captions sigue el método de
[LiveCaptions-Translator](https://github.com/SakiRinn/LiveCaptions-Translator) (SakiRinn y colaboradores,
licencia Apache-2.0). Véase [AVISOS.md](AVISOS.md).
