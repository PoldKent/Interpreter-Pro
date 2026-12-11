# Interpreter Pro para Windows 11 (etapa 2)

Esta carpeta contiene el código nativo de la versión para Windows 11, que obtiene el texto de los subtítulos
en directo de Windows (Live Captions) y lo muestra en la interfaz web de Interpreter Pro. La aplicación web
sigue siendo la interfaz principal y la versión para todos los demás equipos.

| Carpeta | Contenido |
| --- | --- |
| `PruebaLiveCaptions/` | Programa de prueba de la fase 0: dos instancias, idioma por instancia, tiempo de cambio de idioma, consumo y dispositivos. |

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
