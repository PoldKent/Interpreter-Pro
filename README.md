<div align="center">

# Interpreter Pro

### Subtítulos en vivo en inglés y español, directamente en el navegador.

Sin costo, sin anuncios y sin registro. El reconocimiento de voz se realiza en su propio equipo.

**Versión candidata v1.0.0-rc.8** · [Cambios](CHANGELOG.md)

[**▶ Abrir Interpreter Pro**](https://poldkent.github.io/Interpreter-Pro/) · [**♥ Apoyar el proyecto**](SUPPORT.md) · [Reportar un problema](https://github.com/PoldKent/Interpreter-Pro/issues)

![Portada de Interpreter Pro](docs/portada.png)

</div>

## Descripción

Interpreter Pro transcribe en tiempo real el micrófono, el audio del sistema o ambos, y muestra el texto **en inglés y en español en una misma ventana flotante**, de forma similar a los subtítulos en directo de Windows.

El texto puede seleccionarse y copiarse como cualquier otro texto, sin botones adicionales, para pegarlo en DeepL, Google Translate u otra aplicación.

| | |
| --- | --- |
| 🌎 **Inglés y español a la vez** | Parakeet v3 (NVIDIA) reconoce los dos idiomas con un solo modelo, sin elegir el idioma. Si una frase contiene los dos idiomas, se divide y cada parte aparece en su propia línea. |
| ⚡ **Sin tarjeta gráfica** | Funciona en la CPU y aprovecha todos sus núcleos. En un ordenador actual el texto llega en 1 o 2 segundos; en un portátil de 2012 con 4 GB tarda más, pero conserva la misma precisión. |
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
| Procesador | 2 núcleos con SSE4.1, por ejemplo Intel Core i5 de 3.ª generación | 6 núcleos o más |
| Memoria | 4 GB | 8 GB |
| Conexión | Necesaria para abrir la página y, la primera vez, para descargar el modelo (unos 670 MB) | — |
| Tarjeta gráfica | No se necesita | — |

- La pestaña de la aplicación usa unos 2,2 GB de memoria con el modelo cargado. Con 4 GB conviene cerrar otras pestañas y programas. Si el modelo no puede cargarse, la aplicación usa automáticamente el modelo ligero (Moonshine) y lo indica.
- En teléfonos y tabletas se usa el modelo ligero (Moonshine, unos 130 MB).
- En Chrome 109 (Windows 7) no existen las ventanas siempre visibles: los subtítulos se abren en una ventana convencional.
- La página debe abrirse por `https://` (GitHub Pages) para poder usar el micrófono.

## Uso

1. Abra **[poldkent.github.io/Interpreter-Pro](https://poldkent.github.io/Interpreter-Pro/)** en Chrome o Edge.
2. En **Ajustes**, elija la fuente de audio (micrófono, audio del sistema o ambos) y, si lo desea, el micrófono y la entrada del sistema.
3. Pulse **Empezar** (o **Grabar** en el modo Manual). La primera vez se descargan los modelos; las siguientes veces se cargan desde el equipo.

> **Dispositivos predeterminados:** se utiliza el micrófono configurado en Windows como *predeterminado para comunicaciones*. Puede cambiarse en Ajustes → Fuente de audio.
>
> **Audio del sistema sin compartir la pantalla:** la aplicación detecta automáticamente un cable virtual (VB-Cable, VoiceMeeter) o la *Mezcla estéreo* de Windows. Configuración recomendada con [VB-Cable](https://vb-audio.com/Cable/):
>
> 1. En `mmsys.cpl` → **Reproducción**, establezca **CABLE Input** como dispositivo predeterminado.
> 2. En **Grabar** → propiedades de **CABLE Output** → **Escuchar**, active *Escuchar este dispositivo* y seleccione sus auriculares o altavoces.
> 3. Verifique que su micrófono real sea el dispositivo de comunicaciones predeterminado.
>
> Compartir la pantalla («Toda la pantalla» con «Compartir también el audio del sistema») se reserva como último recurso.

### Historial: Automático o Manual con grabación

Se elige en Ajustes → Historial y grabaciones.

- **Automático** (predeterminado): todo el texto se agrega a un único historial continuo, que puede descargarse en formato .txt.
- **Manual con grabación:** el botón principal pasa a ser *Grabar*. Cada grabación, por ejemplo cada llamada, se guarda por separado con su texto y una copia del audio original en Opus: unos 11 MB por hora con una fuente y 14 MB por hora con dos (estéreo, con el micrófono a la izquierda y el sistema a la derecha).
  - En Historial → Grabaciones puede escucharla, hacer clic en la hora de una frase para oír ese momento, cambiarle el nombre, descargar el texto y el audio, o borrarla.
  - Puede activar el borrado automático de las grabaciones con más de 7, 30, 90 o 365 días.
- Todo se guarda solo en este equipo (almacenamiento del navegador). Si borra los datos de navegación, también se borran las grabaciones: exporte las importantes.
- Antes de grabar una llamada, informe a los participantes y obtenga su consentimiento cuando la ley lo exija.

### Teléfonos y tabletas

En Chrome para Android y Safari para iPhone y iPad, los subtítulos se muestran a pantalla completa y la pantalla permanece encendida mientras se transcribe. Los navegadores móviles solo permiten capturar el micrófono: el audio de otras aplicaciones y de las llamadas no está disponible.

### Precisión medida

**Llamada real** (atención al cliente en inglés, audio telefónico de 70 s, [detalles](bench/README.md)). Referencia: la transcripción de Vibe (Whisper large-v3-turbo) de la misma grabación. Error por palabra:

| Sistema | Error |
| --- | --- |
| Windows Live Captions (tramo que muestra su ventana) | 7,1 % |
| **Interpreter Pro con Parakeet v3** (mismo tramo / llamada completa) | **11,4 % / 10,6 %** |
| Moonshine base (motor anterior) | 18–20 % |
| Whisper small | 19 % |
| Whisper base | 25 % |

Parte de la diferencia con Live Captions son muletillas y repeticiones que Vibe omite y Parakeet escribe («I I», «uh»), y frases en las que la propia referencia probablemente se equivoca.

**Otras tres llamadas reales** (referencia: Vibe; sin contar muletillas ni palabras repetidas):

| Llamada | Parakeet v3 | Moonshine base |
| --- | --- | --- |
| En español, 13 min | 18,4 % | 20,3 % |
| En inglés, 3 min (incluye la anterior) | 16,6 % | 19,9 % |
| En inglés con acento y voces superpuestas, 5 min | 32,3 % | 35,9 % |

Con audio telefónico real, los modelos que funcionan en la CPU quedan lejos de Whisper large-v3-turbo (el modelo de Vibe). Por eso, en un ordenador con tarjeta gráfica la frase final se transcribe con ese mismo modelo (ver Motores).

**Audio sintético** (frases de atención telefónica en inglés y español):

| Condición | Parakeet v3 | Moonshine base |
| --- | --- | --- |
| Audio de llamada con ruido de oficina | 1,4 % | 0,8 % |
| Frases que cambian de inglés a español sin pausa | 1,2 % | 0,8 % |
| Voces de fondo casi tan fuertes como la voz principal (3 dB) | 68 % | 40 % |

En el audio sintético los dos motores son casi perfectos; en la llamada real, que es lo que importa, Parakeet comete la mitad de errores. Con voces de fondo casi tan fuertes como la principal, ningún modelo que funcione en una CPU es fiable.

### Recomendaciones

- **Reducción de ruido externa (opcional):** además de la reducción integrada, puede utilizar **[NoiseClear v0.2.1](https://getnoiseclear.com/NoiseClear-Setup-0.2.1.exe)** (se recomienda esta versión, no la más reciente) junto con **VB-Cable**, y configurar «CABLE Output» como micrófono predeterminado para comunicaciones. En ese caso, desactive la reducción integrada para no procesar la voz dos veces. Mientras VB-Cable esté ocupado por NoiseClear, la aplicación no lo usa como audio del sistema; para los altavoces utilice Mezcla estéreo, otro cable virtual o «Compartir audio del sistema».
- **Segmentación:** la aplicación utiliza un único modo, *Respuesta inmediata*, que muestra cada frase casi al instante. Se evaluaron también frases más largas (4–15 s): eran ligeramente más precisas (21 % de error frente a 23 % en cuatro llamadas reales), pero el texto tardaba el doble en aparecer, sobre todo en equipos modestos.

### Solución de problemas

| Problema | Solución |
| --- | --- |
| No aparece texto del audio del sistema | Compruebe en Ajustes → Fuente de audio que la entrada del sistema sea «CABLE Output», «Mezcla estéreo» o «VoiceMeeter Out», y que Windows envíe el sonido a ese dispositivo. |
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

La configuración está calibrada y no se elige en la interfaz:

- **Perfil por equipo:** en un ordenador con tarjeta gráfica real (WebGPU) y más de 4 GB de memoria, la aplicación usa *Rápido y preciso*: Parakeet escribe el texto provisional y [Whisper large-v3-turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo) en fp16 en la GPU transcribe cada frase final. Si la GPU no está disponible, usa Parakeet solo. Parakeet y Whisper transcriben cada frase a la vez: la versión de Whisper solo se muestra si coincide razonablemente con la de Parakeet (al menos una cuarta parte de las palabras en común, o todas las palabras si Parakeet escribió solo una o dos); si no, se muestra la de Parakeet. Si en las primeras frases casi nunca coinciden (por ejemplo, porque la tarjeta gráfica da resultados incorrectos), la aplicación sigue solo con Parakeet durante esa sesión. En los demás equipos (por ejemplo, el Zenbook), Parakeet en la CPU.
- **Ordenador sin tarjeta gráfica:** [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) de NVIDIA (CC-BY-4.0), exportación int8 de [sherpa-onnx](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8), ejecutado con ONNX Runtime Web 1.22 en WebAssembly. El preprocesado (espectrograma mel de 128 bandas) y la decodificación voraz TDT están en `js/parakeet.js`. El modelo se guarda en la caché del navegador tras la primera descarga.
- **Varios núcleos:** `coi-sw.js` es un service worker que añade las cabeceras COOP/COEP (GitHub Pages no permite configurarlas). Con el aislamiento de origen, ONNX Runtime usa hasta 8 hilos en el ordenador (todos los núcleos menos uno) y hasta 4 en el teléfono (Moonshine). La corrección de cada frase reutiliza el resultado del codificador; si se acumulan más de 2 s de audio por corregir, las frases en espera se corrigen con una sola pasada en el idioma ya reconocido.
- **Frases con los dos idiomas:** si una frase tiene poco texto para su duración, se corta en la pausa interna más larga y cada parte se transcribe por separado (`js/score.js`). Si las partes están en idiomas distintos, cada una va en su propia línea. El idioma de cada línea se deduce del texto.
- **Texto provisional:** se recalcula cada segundo de audio nuevo solo si el equipo procesa la frase en menos del 30 % de su duración; en equipos lentos la CPU se reserva para el texto final.
- **Teléfonos y modelo de respaldo:** Moonshine base en inglés y en español con Transformers.js 3.8.1 (`js/moonshine-worker.js`), cada frase con los dos motores y la versión más probable.
- **Modo de pruebas:** con `?pruebas` en la dirección vuelven a aparecer los selectores de motor y de modelo (Parakeet, Moonshine más Whisper, Moonshine). La tarjeta gráfica solo se usa con Whisper, con un adaptador WebGPU real que responda en menos de 3 s, y nunca con 4 GB de memoria o menos.

### Segmentación de frases

Detector de voz por energía con un nivel de ruido de fondo que se recalcula de forma continua. Una pausa corta solo cierra la frase cuando esta ya dura el mínimo establecido; una pausa larga la cierra siempre. Se conservan 600 ms después de la última voz para no cortar la última palabra. Modo único, *Respuesta inmediata* (`SEGMENTATION` en `js/main.js`): sensibilidad 6, pausa 400 ms, mínimo 1,5 s, pausa larga 0,9 s, máximo 6 s.

Comparación con Parakeet en cuatro llamadas reales (error total / tiempo desde el final de la frase hasta el texto en el Zenbook): Respuesta inmediata 23,4 % / ~4 s; Frases completas (5 / 700 ms / 4 s / 1,4 s / 15 s) 21,0 % / ~9 s; Llamadas y ruido (3 / 700 ms / 4 s / 1,4 s / 12 s) 22,6 % / ~8 s.

### Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Portada, Ajustes, Historial, vista de grabación, vista a pantalla completa para móviles y plantilla de la ventana flotante |
| `js/main.js` | Ajustes, dispositivos, inicio y detención, motores, ventana flotante y modo Manual |
| `js/audio.js` | Captura a 16 kHz, reducción de ruido, medidores por fuente, audio para la grabación y segmentación de frases |
| `js/parakeet.js` | Parakeet v3: espectrograma mel, decodificación TDT, idioma del texto y división de frases |
| `js/parakeet-worker.js` | Descarga, caché y ejecución de Parakeet en un Web Worker |
| `coi-sw.js` | Service worker de aislamiento de origen (varios núcleos) |
| `js/moonshine-worker.js` | Moonshine (inglés y español) con Transformers.js, para teléfonos y como respaldo |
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

1. Reducir la memoria del modelo (formato ORT con los pesos sin duplicar) para equipos de 4 GB.
2. Traducción inglés ↔ español sin conexión (Opus-MT).
3. Aplicación instalable (PWA) que funcione sin conexión.
4. Volver a transcribir una grabación con un modelo más preciso.

</details>

<div align="center">

Hecho con ♥ para intérpretes · [Apoyar el proyecto](SUPPORT.md)

</div>
