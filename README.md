<div align="center">

# Interpreter Pro

### Subtítulos en vivo en inglés y español, directamente en el navegador.

Sin costo, sin anuncios y sin registro. El reconocimiento de voz se realiza en su propio equipo.

**Versión candidata v1.0.0-rc.1** · [Cambios](CHANGELOG.md)

[**▶ Abrir Interpreter Pro**](https://poldkent.github.io/Interpreter-Pro/) · [**♥ Apoyar el proyecto**](SUPPORT.md) · [Reportar un problema](https://github.com/PoldKent/Interpreter-Pro/issues)

![Portada de Interpreter Pro](docs/portada.png)

</div>

## Descripción

Interpreter Pro transcribe en tiempo real el micrófono, el audio del sistema o ambos, y muestra el texto **en inglés y en español en una misma ventana flotante**, de forma similar a los subtítulos en directo de Windows.

El texto puede seleccionarse y copiarse como cualquier otro texto, sin botones adicionales, para pegarlo en DeepL, Google Translate u otra aplicación.

| | |
| --- | --- |
| 🌎 **Inglés y español a la vez** | Cada frase se transcribe con un motor en inglés y otro en español, y se conserva la versión más probable. Si una frase contiene los dos idiomas, se divide y cada parte aparece en su propia línea. |
| ⚡ **Tiempo real en equipos modestos** | Funciona en la CPU, sin tarjeta gráfica, incluso en portátiles de 2012 con 4 GB de memoria. |
| 🪟 **Ventana flotante** | Discreta, con el tamaño de letra, los colores y el tamaño de ventana que se elijan. |
| 📋 **Texto seleccionable** | Se copia con Ctrl+C. El texto nuevo no interrumpe una selección activa. |
| 💾 **Historial** | Automático (un historial continuo) o Manual con grabación (cada llamada por separado, con su texto y una copia del audio). |
| 🔇 **Reducción de ruido** | RNNoise limpia el micrófono dentro de la aplicación, sin instalar nada. |
| 🔒 **Privacidad** | El audio, el texto y las grabaciones no salen del equipo. |
| 📱 **Teléfonos y tabletas** | Subtítulos a pantalla completa con el micrófono en Chrome para Android y Safari para iPhone y iPad. |

## Requisitos

| | Mínimo | Recomendado |
| --- | --- | --- |
| Navegador | Chrome o Edge 109 (Windows 7 o posterior), Chrome para Android, Safari 15.4 o posterior | Chrome o Edge 116 o posterior (ventana siempre visible) |
| Procesador | 2 núcleos con SSE4.1, por ejemplo Intel Core i5 de 3.ª generación | 4 núcleos o más |
| Memoria | 4 GB | 8 GB |
| Conexión | Necesaria para abrir la página y, la primera vez, para descargar los modelos (unos 130 MB) | — |
| Tarjeta gráfica | No se necesita | — |

- La aplicación usa unos 0,9 GB de memoria con los dos motores cargados.
- En Chrome 109 (Windows 7) no existen las ventanas siempre visibles: los subtítulos se abren en una ventana convencional.
- La página debe abrirse por `https://` (GitHub Pages) para poder usar el micrófono.

## Uso

1. Abra **[poldkent.github.io/Interpreter-Pro](https://poldkent.github.io/Interpreter-Pro/)** en Chrome o Edge.
2. En **Ajustes → Básico**, elija la fuente de audio (micrófono, audio del sistema o ambos) y, si lo desea, el micrófono y la entrada del sistema.
3. Pulse **Empezar** (o **Grabar** en el modo Manual). La primera vez se descargan los modelos; las siguientes veces se cargan desde el equipo.

> **Dispositivos predeterminados:** se utiliza el micrófono configurado en Windows como *predeterminado para comunicaciones*. Puede cambiarse en Ajustes → Básico → Fuente de audio.
>
> **Audio del sistema sin compartir la pantalla:** la aplicación detecta automáticamente un cable virtual (VB-Cable, VoiceMeeter) o la *Mezcla estéreo* de Windows. Configuración recomendada con [VB-Cable](https://vb-audio.com/Cable/):
>
> 1. En `mmsys.cpl` → **Reproducción**, establezca **CABLE Input** como dispositivo predeterminado.
> 2. En **Grabar** → propiedades de **CABLE Output** → **Escuchar**, active *Escuchar este dispositivo* y seleccione sus auriculares o altavoces.
> 3. Verifique que su micrófono real sea el dispositivo de comunicaciones predeterminado.
>
> Compartir la pantalla («Toda la pantalla» con «Compartir también el audio del sistema») se reserva como último recurso.

### Historial: Automático o Manual con grabación

Se elige en Ajustes → Más opciones → Historial y grabaciones.

- **Automático** (predeterminado): todo el texto se agrega a un único historial continuo, que puede descargarse en formato .txt.
- **Manual con grabación:** el botón principal pasa a ser *Grabar*. Cada grabación, por ejemplo cada llamada, se guarda por separado con su texto y una copia del audio original en Opus: unos 11 MB por hora con una fuente y 14 MB por hora con dos (estéreo, con el micrófono a la izquierda y el sistema a la derecha).
  - En Historial → Grabaciones puede escucharla, hacer clic en la hora de una frase para oír ese momento, cambiarle el nombre, descargar el texto y el audio, o borrarla.
  - Puede activar el borrado automático de las grabaciones con más de 7, 30, 90 o 365 días.
- Todo se guarda solo en este equipo (almacenamiento del navegador). Si borra los datos de navegación, también se borran las grabaciones: exporte las importantes.
- Antes de grabar una llamada, informe a los participantes y obtenga su consentimiento cuando la ley lo exija.

### Teléfonos y tabletas

En Chrome para Android y Safari para iPhone y iPad, los subtítulos se muestran a pantalla completa y la pantalla permanece encendida mientras se transcribe. Los navegadores móviles solo permiten capturar el micrófono: el audio de otras aplicaciones y de las llamadas no está disponible.

### Precisión medida

Pruebas con frases de atención telefónica en inglés y español, con la configuración predeterminada ([detalles](bench/README.md)):

| Condición | Error por palabra |
| --- | --- |
| Audio de llamada con ruido de oficina | 0,6 % |
| Frases que cambian de inglés a español sin pausa | 0,8 % |
| Voces de fondo 10 dB más bajas que la voz principal | 6,1 % |
| Voces de fondo casi tan fuertes como la voz principal (3 dB) | 40 % |

El audio de prueba es sintético. Con voces de fondo casi tan fuertes como la principal, ningún modelo que funcione en tiempo real en una CPU antigua es fiable.

### Recomendaciones

- **Reducción de ruido externa (opcional):** además de la reducción integrada, puede utilizar **[NoiseClear v0.2.1](https://getnoiseclear.com/NoiseClear-Setup-0.2.1.exe)** (se recomienda esta versión, no la más reciente) junto con **VB-Cable**, y configurar «CABLE Output» como micrófono predeterminado para comunicaciones. En ese caso, desactive la reducción integrada para no procesar la voz dos veces. Mientras VB-Cable esté ocupado por NoiseClear, la aplicación no lo usa como audio del sistema; para los altavoces utilice Mezcla estéreo, otro cable virtual o «Compartir audio del sistema».
- **Segmentación:** el modo predeterminado, *Respuesta inmediata*, muestra cada frase casi al instante. En Ajustes → Más opciones, *Frases completas* agrupa el habla en frases de al menos 4 segundos, lo que puede mejorar la precisión en frases largas a cambio de mostrar el texto final más tarde.

### Solución de problemas

| Problema | Solución |
| --- | --- |
| No aparece texto del audio del sistema | Compruebe en Ajustes → Básico que la entrada del sistema sea «CABLE Output», «Mezcla estéreo» o «VoiceMeeter Out», y que Windows envíe el sonido a ese dispositivo. |
| Se oye su propia voz dos veces en el texto | El micrófono y el audio del sistema son el mismo dispositivo. Elija entradas distintas. |
| El texto llega con retraso | Debajo del botón principal se indica cuánto tarda cada frase. Cierre otras pestañas y aplicaciones pesadas. |
| La ventana flotante no queda encima | Requiere Chrome o Edge 116 o posterior. En versiones anteriores se abre una ventana convencional. |

## ♥ Apoyar Interpreter Pro

Interpreter Pro es y seguirá siendo gratuito. Si le resulta útil en su trabajo de interpretación, en clases o en reuniones, puede apoyar voluntariamente al desarrollador para continuar con las mejoras previstas, como la traducción integrada.

**[Ver cómo apoyar →](SUPPORT.md)**

Los aportes no desbloquean funciones ni otorgan prioridad. También es de gran ayuda [reportar problemas](https://github.com/PoldKent/Interpreter-Pro/issues) y recomendar la aplicación.

---

<details>
<summary><strong>Para desarrolladores</strong></summary>

### Probar en local

La página debe servirse por HTTP; al abrirla directamente desde el disco no funciona, porque utiliza Web Workers.

```
python -m http.server 8000
```

A continuación, abra http://localhost:8000. GitHub Pages publica la rama `main`.

### Motores

La configuración está calibrada y no se elige en la interfaz: Moonshine base en inglés ([onnx-community/moonshine-base-ONNX](https://huggingface.co/onnx-community/moonshine-base-ONNX)) y Moonshine base en español ([izaaku16/moonshine-base-es-ONNX](https://huggingface.co/izaaku16/moonshine-base-es-ONNX)), cuantizados en q8, con Transformers.js 3.8.1 en WebAssembly (CPU). No se usa la tarjeta gráfica.

- **Inglés y español en paralelo:** cada frase se transcribe con los dos motores. Para cada versión se calcula la log-probabilidad media de sus tokens y se conserva la más probable. Con un solo idioma elegido, lo que se diga en el otro se omite. El texto provisional usa solo el motor del idioma ya decidido para esa frase.
- **Frases con los dos idiomas:** si una frase tiene poco texto para su duración o los dos idiomas quedan casi empatados, se corta en la pausa interna más larga y cada parte se transcribe por separado (`js/score.js`).
- **Segunda pasada:** las frases con confianza baja se decodifican de nuevo con búsqueda en haz de 3 hipótesis (`js/beam.js`), porque Transformers.js solo ofrece decodificación voraz.
- **Modo de pruebas:** con `?pruebas` en la dirección vuelven a aparecer los selectores de motor y de modelo (Moonshine más Whisper, solo Moonshine, solo Whisper). La tarjeta gráfica solo se usa con un adaptador WebGPU real que responda en menos de 3 s, y nunca con 4 GB de memoria o menos.

### Segmentación de frases

Detector de voz por energía con un nivel de ruido de fondo que se recalcula de forma continua. Una pausa corta solo cierra la frase cuando esta ya dura el mínimo establecido; una pausa larga la cierra siempre. Se conservan 600 ms después de la última voz para no cortar la última palabra. Modos (sensibilidad / pausa / mínimo / pausa larga / máximo):

- Respuesta inmediata: 6 / 400 ms / 1,5 s / 0,9 s / 6 s (predeterminado)
- Frases completas: 5 / 700 ms / 4 s / 1,4 s / 15 s
- Llamadas y ruido: 3 / 700 ms / 4 s / 1,4 s / 12 s

### Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Portada, Ajustes, Historial, vista de grabación, vista a pantalla completa para móviles y plantilla de la ventana flotante |
| `js/main.js` | Ajustes, dispositivos, inicio y detención, motores, ventana flotante y modo Manual |
| `js/audio.js` | Captura a 16 kHz, reducción de ruido, medidores por fuente, audio para la grabación y segmentación de frases |
| `js/moonshine-worker.js` | Moonshine (inglés y español) con Transformers.js en un Web Worker |
| `js/asr-worker.js` | Whisper con Transformers.js en un Web Worker (solo en el modo de pruebas) |
| `js/score.js` | Elección del idioma por probabilidad y división de frases con los dos idiomas |
| `js/beam.js` | Búsqueda en haz para la segunda pasada |
| `js/sessions.js` | Grabaciones del modo Manual en IndexedDB (MediaRecorder, Opus) |
| `js/recordings-ui.js` | Lista de grabaciones y vista con audio y texto |
| `js/captions-view.js` | Representa los subtítulos sin interrumpir la selección |
| `js/transcript.js` | Historial continuo guardado en el navegador y exportación .txt |
| `vendor/noise-suppressor/` | RNNoise en WebAssembly (licencias en su README) |
| `bench/` | Banco de pruebas reproducible de precisión y velocidad |
| `css/` | Estilos de la portada, los ajustes y la ventana flotante |

### Hoja de ruta

1. Usar los dos núcleos del procesador: motores de inglés y español en paralelo y WebAssembly multihilo.
2. Traducción inglés ↔ español sin conexión (Opus-MT).
3. Aplicación instalable (PWA) que funcione sin conexión.
4. Volver a transcribir una grabación con un modelo más preciso.

</details>

<div align="center">

Hecho con ♥ para intérpretes · [Apoyar el proyecto](SUPPORT.md)

</div>
