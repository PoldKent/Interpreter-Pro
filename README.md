<div align="center">

# Interpreter Pro

### Subtítulos en vivo en inglés y español, directamente en el navegador.

Sin costo, sin anuncios y sin registro. El reconocimiento de voz se realiza en su propio equipo.

**Versión 1.0.0** · [Cambios](CHANGELOG.md)

[**▶ Abrir Interpreter Pro**](https://poldkent.github.io/Interpreter-Pro/) · [**♥ Apoyar el proyecto**](SUPPORT.md) · [Reportar un problema](https://github.com/PoldKent/Interpreter-Pro/issues)

![Portada de Interpreter Pro](docs/portada.png)

</div>

## Descripción

Interpreter Pro transcribe en tiempo real el micrófono, el sonido del equipo o ambos, y muestra el texto **en inglés y en español a la vez**, en la misma ventana junto a los ajustes o en una ventana flotante, de forma similar a los subtítulos en directo de Windows.

El texto puede seleccionarse y copiarse como cualquier otro texto, sin botones adicionales, para pegarlo en DeepL, Google Translate u otra aplicación.

| | |
| --- | --- |
| 🌎 **Inglés y español a la vez** | Un modelo de inglés y otro de español escuchan a la vez; cada frase aparece en el idioma en que se dijo, sin elegirlo. |
| ⚡ **Texto mientras se habla, con o sin tarjeta gráfica** | Las palabras aparecen aproximadamente un segundo después de decirlas, también en un portátil de 2012 con 4 GB (Intel Core i5/i7 de 3.ª generación). Con una tarjeta gráfica rápida, Whisper large-v3-turbo corrige cada frase sin detener el texto en vivo. |
| 🪟 **En esta ventana o flotante** | Los subtítulos se muestran junto a los ajustes o en una ventana flotante siempre visible; se cambia con un clic, también mientras se escucha. |
| 📋 **Texto seleccionable** | Se copia con Ctrl+C. El texto nuevo no interrumpe una selección activa. |
| 💾 **Historial** | Automático (un historial continuo) o Manual con grabación (cada llamada por separado, con su texto y una copia del audio). |
| 🔇 **Reducción de ruido** | RNNoise limpia el micrófono dentro de la aplicación, sin instalar nada. |
| 🔒 **Privacidad** | El audio, el texto y las grabaciones no salen del equipo. Compartir información técnica para el desarrollo es opcional y anónimo, y todo lo guardado se borra con un botón. |
| 📱 **Teléfonos y tabletas** | Subtítulos a pantalla completa, con los ajustes a mano, usando el micrófono en Chrome para Android y Safari para iPhone y iPad. |

## Requisitos

| | Mínimo | Recomendado |
| --- | --- | --- |
| Navegador | Chrome o Edge 109 (Windows 7 o posterior), Chrome para Android, Safari 15.4 o posterior | Chrome o Edge 116 o posterior (ventana siempre visible) |
| Procesador | 2 núcleos con SSE4.1, por ejemplo Intel Core i5 de 3.ª generación | 6 núcleos o más |
| Memoria | 4 GB | 8 GB |
| Conexión | Necesaria para abrir la página y, la primera vez, para descargar los modelos (unos 225 MB) | — |
| Tarjeta gráfica | No se necesita | — |

- La pestaña de la aplicación usa alrededor de 0,5 GB de memoria con los modelos cargados. Si los modelos no pueden cargarse, la aplicación usa automáticamente el modelo ligero (Moonshine) y lo indica.
- En un ordenador con tarjeta gráfica compatible con WebGPU y más de 4 GB de memoria, Whisper large-v3-turbo corrige cada frase en la GPU (unos 1,4 GB más de descarga, en segundo plano, sin retrasar el inicio). Solo se usa si la tarjeta gráfica es lo bastante rápida; si no, el equipo funciona como uno sin tarjeta gráfica (ver Motores).
- En teléfonos y tabletas se usa el modelo ligero (Moonshine, unos 130 MB).
- En Chrome 109 (Windows 7) no existen las ventanas siempre visibles: los subtítulos se abren en una ventana convencional.
- La página debe abrirse por `https://` (GitHub Pages) para poder usar el micrófono.

## Uso

1. Abra **[poldkent.github.io/Interpreter-Pro](https://poldkent.github.io/Interpreter-Pro/)** en Chrome o Edge.
2. En la portada, elija dónde ver los subtítulos: **En esta ventana** (junto a los ajustes) o **En una ventana flotante** (siempre visible sobre las demás aplicaciones). Se puede cambiar en cualquier momento, también mientras se escucha, con los botones «Ventana flotante» y «Acoplar».
3. Pulse **Empezar** (o **Grabar** en el modo Manual). La primera vez, la aplicación pregunta qué desea subtitular: el sonido del equipo, el micrófono o ambos. Puede cambiarse después con «Cambiar» en la portada o en Ajustes → Qué escuchar.
4. Si eligió el sonido del equipo y no tiene VB-Cable, una guía ilustrada indica cómo compartirlo: pulse **Compartir el sonido**, elija **«Toda la pantalla»**, active **«Compartir también el audio del sistema»** (viene desactivado) y pulse **«Compartir»**. Si falta un paso, la guía señala cuál.
5. La primera vez se descargan los modelos; las siguientes veces se cargan desde el equipo.

> **Dispositivos predeterminados:** se utiliza el micrófono configurado en Windows como *predeterminado para comunicaciones*. Puede cambiarse en Ajustes → Qué escuchar.
>
> **Sonido del equipo sin compartir la pantalla (Windows):** instale [VB-Cable](https://vb-audio.com/Cable/) (gratuito) con la guía ilustrada de la aplicación: Ajustes → Qué escuchar → «Instalar VB-Cable», o «Configurar VB-Cable» en el pie de la portada. Son cuatro pasos con el dibujo de cada ventana de Windows; el último comprueba que todo funciona. En resumen:
>
> 1. Instale VB-Cable como administrador («Install Driver») y reinicie el equipo.
> 2. En `mmsys.cpl` → **Reproducción**, seleccione **CABLE Input** y pulse **Predeterminar**.
> 3. En **Grabación** → doble clic en **CABLE Output** → **Escuchar**, marque *Escuchar este dispositivo* y elija sus auriculares o altavoces.
> 4. Compruebe en la guía que el sonido llega y que su micrófono real sigue siendo el micrófono predeterminado.
>
> La aplicación también detecta VoiceMeeter y la *Mezcla estéreo* de Windows.
>
> **Sin VB-Cable**, el sonido del equipo se obtiene compartiendo la pantalla con la guía integrada. Solo se utiliza el sonido: la imagen no se graba ni sale del equipo. Funciona en Chrome y Edge en Windows y ChromeOS; en macOS requiere macOS 14.2 y Chrome 142 o posteriores; en Linux solo se comparte el sonido de una pestaña. Firefox y Safari no permiten compartir el sonido.

### Historial: Automático o Manual con grabación

El Historial es una pestaña junto a «Subtítulos» (y un botón en la portada). Muestra «Todo el texto», agrupado por día, y cada grabación por separado, con búsqueda en el texto. El modo se elige en Ajustes → Historial y grabaciones.

- **Automático** (predeterminado): todo el texto se agrega a un único historial continuo, que puede descargarse en formato .txt.
- **Manual con grabación:** el botón principal pasa a ser *Grabar*. Cada grabación, por ejemplo cada llamada, se guarda por separado con su texto y una copia del audio original en Opus: unos 11 MB por hora con una fuente y 14 MB por hora con dos (estéreo, con el micrófono a la izquierda y el sistema a la derecha).
  - En la pestaña **Historial** puede escucharla: seleccione una frase y pulse «Escuchar desde aquí», o pulse su hora. La frase que suena queda resaltada. También puede cambiarle el nombre, descargar el texto y el audio, o borrarla.
  - Puede activar el borrado automático de las grabaciones con más de 7, 30, 90 o 365 días.
- Todo se guarda solo en este equipo (almacenamiento del navegador). Si borra los datos de navegación, también se borran las grabaciones: exporte las importantes.
- Antes de grabar una llamada, informe a los participantes y obtenga su consentimiento cuando la ley lo exija.

### Privacidad y datos

Se configura en Ajustes → Privacidad y datos.

- **Compartir información técnica para mejorar la aplicación** (opcional, desactivado de forma predeterminada). Al detener los subtítulos se envía un informe anónimo que permite saber en qué equipos la aplicación funciona bien y en cuáles va lenta:
  - Equipo: sistema operativo, navegador, número de núcleos, memoria (redondeada por el navegador), tarjeta gráfica y, si la persona lo escribe, el modelo del equipo (por ejemplo, «Asus Zenbook UX32VD»; los navegadores de ordenador no lo informan).
  - Configuración: perfil de reconocimiento, fuente de audio (micrófono, sistema o ambos, y si el sistema llega por cable virtual, Mezcla estéreo o pantalla compartida), idioma y modo del historial.
  - Tiempos: carga de los modelos y megabytes descargados, tiempo desde que termina cada frase hasta que se muestra (mediana, percentil 90 y máximo), velocidad de cada modelo, prueba de la tarjeta gráfica, corrección de Whisper, errores y avisos técnicos.
  - **Nunca** se envía audio, texto transcrito, nombres de dispositivos (los micrófonos suelen llevar el nombre de su dueño) ni identificadores persistentes, y los informes se guardan sin la dirección IP. Cada informe lleva un número aleatorio propio, distinto en cada envío.
  - En «Ver la información que se comparte» se muestra el informe exacto, que también puede copiarse o descargarse. Sin conexión, el informe se envía en la siguiente visita.
  - Los informes se guardan en una base de datos Supabase del proyecto. La aplicación solo puede añadir informes: no puede leerlos, modificarlos ni borrarlos (ver `docs/supabase-informes.sql`).
- **Borrar todos los datos de la aplicación:** elimina de este navegador los modelos descargados, el historial, las grabaciones con su audio y los ajustes, previa confirmación. Solo se borra lo que pertenece a Interpreter Pro: otras páginas publicadas en la misma dirección (poldkent.github.io) conservan sus datos. La caché general del navegador no es accesible para las páginas web; se vacía con la opción «Borrar datos de navegación» del navegador.

### Teléfonos y tabletas

En Chrome para Android y Safari para iPhone y iPad, los subtítulos se muestran a pantalla completa (el botón ⚙ abre los ajustes y ‹ vuelve a la portada) y la pantalla permanece encendida mientras se transcribe. Los navegadores móviles solo permiten capturar el micrófono: el audio de otras aplicaciones y de las llamadas no está disponible.

### Precisión medida

Error por palabra con cuatro llamadas reales (atención al cliente en inglés y en español, 22 minutos) y una consulta médica con intérprete en la que el inglés y el español se alternan cada pocos segundos (10:52). Referencias: para las llamadas, la transcripción de Vibe (Whisper large-v3-turbo, lo que favorece al perfil que corrige con ese mismo modelo); para la consulta, el texto aportado por el usuario. Mismo evaluador para todos los perfiles ([detalles y método](bench/streaming/README.md#cuatro-tipos-de-equipo-frente-a-live-captions-rc17)).

| Equipo | Motor | 4 llamadas | Consulta con intérprete | Texto en vivo (mediana) |
| --- | --- | --- | --- | --- |
| CPU potente sin tarjeta gráfica | Kroko inglés + español | 20,5 % | 20,2 % | 1,1 s |
| CPU modesta con tarjeta gráfica modesta | Kroko (Whisper si la tarjeta gráfica es lo bastante rápida) | 20,5 % | 20,2 % | 1,2–1,4 s |
| CPU y tarjeta gráfica potentes | Kroko + corrección con Whisper large-v3-turbo | 14,8 % | 17,5–18,6 % | 1,1 s |
| CPU modesta sin tarjeta gráfica (Zenbook) | Kroko inglés + español | 20,5 % | 20,2 % | 1,2–1,4 s |

**Comparación con Windows Live Captions.** Solo se ha medido un tramo de 70 s en inglés de una de las llamadas (139 palabras): Live Captions 7,2 %, Kroko 9,4 %, Kroko + Whisper 7,9 %. Con un único tramo no puede afirmarse que Interpreter Pro supere a Live Captions; la comparación con la consulta bilingüe está pendiente. Live Captions transcribe un solo idioma a la vez, mientras que Interpreter Pro escribe cada tramo en el idioma en que se dijo.

Las mediciones de versiones anteriores (Moonshine, Parakeet v3, audio sintético) se conservan en [`bench/README.md`](bench/README.md) y [`bench/streaming/README.md`](bench/streaming/README.md).

### Limitaciones conocidas

- **Precisión:** con audio telefónico, acentos marcados o varias voces a la vez, los modelos que funcionan en la CPU cometen errores con frecuencia (alrededor de un 20 % de las palabras). Revise el texto antes de utilizarlo en contextos sensibles.
- **Frases con los dos idiomas:** cuando una misma frase mezcla inglés y español sin pausa, parte del texto puede aparecer en el idioma equivocado.
- **Sonido del equipo:** solo en Chrome y Edge de escritorio (compartiendo la pantalla) o con un cable virtual como VB-Cable. Firefox, Safari y los navegadores de teléfonos y tabletas solo permiten el micrófono.
- **Tarjeta gráfica:** la corrección con Whisper requiere WebGPU y se desactiva sola si la tarjeta gráfica es lenta. Su velocidad en gráficas integradas no se ha medido en equipos reales.
- **Conexión:** la página y, la primera vez, los modelos se descargan de Internet (GitHub Pages, Hugging Face y jsDelivr). Después, los modelos se cargan desde el equipo.

### Solución de problemas

| Problema | Solución |
| --- | --- |
| No aparece texto del sonido del equipo | Abra la guía de VB-Cable (Ajustes → Qué escuchar → «Comprobar VB-Cable») y siga el paso 4: indica si VB-Cable está instalado y muestra una barra que se mueve con el sonido que llega. Si no se mueve, repita el paso 2 («CABLE Input» como dispositivo predeterminado). |
| Al compartir la pantalla no llega ningún sonido | En la ventana del navegador, elija «Toda la pantalla» y active «Compartir también el audio del sistema», que viene desactivado. La guía integrada señala el paso que falta. En macOS se necesita macOS 14.2 y Chrome 142 o posteriores. |
| Se oye su propia voz dos veces en el texto | El micrófono y el sonido del equipo son el mismo dispositivo. Elija entradas distintas. |
| El texto llega con retraso | Ajustes → Opciones avanzadas → Información técnica indica cuánto tarda cada frase. Cierre otras pestañas y aplicaciones pesadas. |
| La ventana flotante no queda encima | Requiere Chrome o Edge 116 o posterior. En versiones anteriores se abre una ventana convencional; también puede ver los subtítulos en la ventana principal («En esta ventana»). |
| «No se pudo completar la descarga del modelo…» | La conexión con huggingface.co se interrumpió varias veces seguidas. Cada descarga se reintenta y continúa donde se cortó; si aun así no termina, Kroko sigue escribiendo el texto en la CPU y el modelo de la tarjeta gráfica se descarga en segundo plano. Cuando termina, la corrección con la tarjeta gráfica se activa sola. Si el aviso se repite, compruebe que la red, un proxy o el antivirus no bloquean huggingface.co ni hf.co. |
| «La tarjeta gráfica de este equipo tardó … s en revisar una frase de prueba» | La tarjeta gráfica (por ejemplo, una gráfica integrada antigua) es más lenta que el habla con Whisper large-v3-turbo. El texto sigue apareciendo mientras se habla con Kroko, como en un equipo sin tarjeta gráfica. La aplicación lo recuerda durante 30 días y no vuelve a cargar el modelo de la tarjeta gráfica en ese equipo. |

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

- **Perfil por equipo:** en todos los ordenadores, Kroko (en la CPU) escribe el texto mientras se habla y da cada frase por definitiva. En un ordenador con tarjeta gráfica real (WebGPU) y más de 4 GB de memoria, además, [Whisper large-v3-turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo) en fp16 en la GPU vuelve a transcribir cada frase. Whisper se carga en segundo plano después de empezar. Su versión solo sustituye a la de Kroko si coinciden razonablemente (al menos una cuarta parte de las palabras en común, o todas las palabras si Kroko escribió solo una o dos) y no es más corta (al menos el 90 % de las palabras de Kroko: en una frase con inglés y español, Whisper escribe un solo idioma y omite o traduce el otro); si en las primeras frases casi nunca coinciden (por ejemplo, porque la tarjeta gráfica da resultados incorrectos), se sigue solo con Kroko durante esa sesión. Si Whisper termina antes que Kroko, se compara con el texto en vivo y la frase queda definitiva al momento; si termina después, la frase se corrige en su sitio (nunca mientras está seleccionada). Velocidad mínima: una frase de prueba de 3 s en menos de 1,5 s al cargar el modelo (si no, se usa solo Kroko y se recuerda 30 días para esa tarjeta gráfica) y, durante el uso, correcciones con una mediana de menos de 5 s después de cada frase. En los demás equipos (por ejemplo, el Zenbook o un Core i7-3517U), solo Kroko.
- **Ordenador sin tarjeta gráfica (Kroko):** dos modelos Zipformer transducer en streaming de [Kroko ASR](https://huggingface.co/Banafo/Kroko-ASR) (Banafo, licencia [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), uno de inglés (70 MB) y otro de español (155 MB), en la exportación de sherpa-onnx ([inglés](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06), [español](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-es-kroko-2025-08-06)), sin modificar. Cada modelo funciona en su propio Web Worker con ONNX Runtime Web 1.22 (un hilo cada uno) y recibe todo el audio sin cortes, en bloques de 1,28 s: el texto provisional aparece unos 0,9 s después de cada palabra (más el cálculo: se estiman 0,3–0,5 s en un Core i5/i7 de 3.ª generación). Al cerrarse cada frase se toman las palabras que cada modelo escribió en ese tramo, se divide en las pausas de 0,3 s en las que ningún modelo escribe nada (con intérprete, una misma frase suele llevar los dos idiomas) y cada tramo elige su idioma con las palabras más frecuentes de cada idioma y la confianza de cada modelo; un tramo de menos de tres palabras mantiene el idioma del anterior, y cada idioma va en su propia línea. La frase queda definitiva 1,1–1,6 s después de terminar (medido en tiempo real: 1,4 s de mediana con la CPU completa, 1,5–1,7 s con la CPU limitada como la de un Zenbook). El banco de filtros de Kaldi, el estado del codificador y la decodificación voraz están en `js/kroko.js` (resultado idéntico al de sherpa-onnx). Cálculo en WebAssembly: 0,10 s (inglés) y 0,16 s (español) por segundo de audio en un Xeon actual; se estima 0,2–0,4 en un Core i7-3517U, en núcleos distintos.
- **Parakeet (solo en el modo de pruebas):** [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) de NVIDIA (CC-BY-4.0), exportación int8 de [sherpa-onnx](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8), ejecutado con ONNX Runtime Web 1.22 en WebAssembly. El preprocesado (espectrograma mel de 128 bandas) y la decodificación voraz TDT están en `js/parakeet.js`. El modelo se guarda en la caché del navegador tras la primera descarga.
- **Varios núcleos:** `coi-sw.js` es un service worker que añade las cabeceras COOP/COEP (GitHub Pages no permite configurarlas). Con el aislamiento de origen, ONNX Runtime usa hasta 8 hilos en el ordenador (todos los núcleos menos uno) y hasta 4 en el teléfono (Moonshine). En los motores que transcriben frase por frase (Moonshine, Whisper y Parakeet), el codificador se ejecuta una sola vez por frase y, si se acumulan más de 2 s de audio pendiente, las frases en espera se transcriben en modo ligero.
- **Frases con los dos idiomas en los motores por frases (Whisper, Moonshine y Parakeet):** si una frase tiene poco texto para su duración, se corta en la pausa interna más larga y cada parte se transcribe por separado (`js/score.js`). Si las partes están en idiomas distintos, cada una va en su propia línea. El idioma de cada línea se deduce del texto.
- **Texto provisional con Parakeet (modo de pruebas):** se recalcula cada segundo de audio nuevo solo si el equipo procesa la frase en menos del 30 % de su duración; en equipos lentos la CPU se reserva para el texto final.
- **Teléfonos y modelo de respaldo:** Moonshine base en inglés y en español con Transformers.js 3.8.1 (`js/moonshine-worker.js`), cada frase con los dos motores y la versión más probable.
- **Modo de pruebas:** con `?pruebas` en la dirección vuelven a aparecer los selectores de motor y de modelo (Kroko, Parakeet, Moonshine más Whisper, Moonshine). La tarjeta gráfica solo se usa con Whisper, con un adaptador WebGPU real que responda en menos de 3 s, y nunca con 4 GB de memoria o menos.

### Segmentación de frases

Detector de voz por energía con un nivel de ruido de fondo que se recalcula de forma continua. Una pausa corta solo cierra la frase cuando esta ya dura el mínimo establecido; una pausa larga la cierra siempre. Se conservan 600 ms después de la última voz para no cortar la última palabra. Modo único, *Respuesta inmediata* (`SEGMENTATION` en `js/main.js`): sensibilidad 6, pausa 400 ms, mínimo 1,5 s, pausa larga 0,9 s, máximo 6 s.

Comparación con Parakeet en cuatro llamadas reales (error total / tiempo desde el final de la frase hasta el texto en el Zenbook): Respuesta inmediata 23,4 % / ~4 s; Frases completas (5 / 700 ms / 4 s / 1,4 s / 15 s) 21,0 % / ~9 s; Llamadas y ruido (3 / 700 ms / 4 s / 1,4 s / 12 s) 22,6 % / ~8 s.

### Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Portada, modo acoplado (subtítulos con los ajustes al lado, también en teléfonos), pestaña Historial, Ajustes, guías y plantilla de la ventana flotante |
| `js/main.js` | Ajustes, dispositivos, inicio y detención, motores, modo acoplado y ventana flotante, guías y modo Manual |
| `js/share-guide.js` | Guía ilustrada para compartir el sonido del equipo con la pantalla |
| `js/cable-guide.js` | Guía ilustrada de VB-Cable (dibujos de las ventanas de Windows) y medidor de la comprobación |
| `js/audio.js` | Captura a 16 kHz, reducción de ruido, medidores por fuente, audio para la grabación y segmentación de frases |
| `js/kroko.js` | Kroko en streaming: banco de filtros de Kaldi, codificador con estado, decodificación voraz y elección del idioma por tramos de cada frase |
| `js/kroko-worker.js` | Descarga, caché y ejecución de un modelo Kroko (inglés o español) en un Web Worker |
| `js/kroko-models.js` | Direcciones, tamaños y metadatos de los dos modelos Kroko |
| `js/parakeet.js` | Parakeet v3: espectrograma mel, decodificación TDT, idioma del texto y división de frases |
| `js/parakeet-worker.js` | Descarga, caché y ejecución de Parakeet en un Web Worker |
| `js/download.js` | Descargas de modelos con reintentos, reanudación tras un corte (cabecera Range) y caché del navegador |
| `coi-sw.js` | Service worker de aislamiento de origen (varios núcleos) |
| `js/moonshine-worker.js` | Moonshine (inglés y español) con Transformers.js, para teléfonos y como respaldo |
| `js/asr-worker.js` | Whisper con Transformers.js en un Web Worker: large-v3-turbo para la corrección con tarjeta gráfica; tiny, base y small solo en el modo de pruebas |
| `js/score.js` | Puntuación por probabilidad y división de frases con los dos idiomas (motores por frases) |
| `js/beam.js` | Búsqueda en haz para la segunda pasada de Moonshine |
| `js/sessions.js` | Grabaciones del modo Manual en IndexedDB (MediaRecorder, Opus) |
| `js/diagnostics.js` | Informe técnico opcional y anónimo para el desarrollo: equipo, configuración y tiempos |
| `js/data-reset.js` | Espacio ocupado y «Borrar todos los datos de la aplicación», limitado a los datos propios |
| `js/privacy-ui.js` | Sección «Privacidad y datos» de Ajustes y confirmación del borrado |
| `docs/supabase-informes.sql` | Tabla de informes técnicos en Supabase, con permiso solo para añadir |
| `js/history-ui.js` | Pestaña Historial: todo el texto y las grabaciones, búsqueda y reproducción desde la frase seleccionada |
| `js/captions-view.js` | Representa los subtítulos sin interrumpir la selección |
| `js/transcript.js` | Historial continuo guardado en el navegador y exportación .txt |
| `vendor/noise-suppressor/` | RNNoise en WebAssembly (licencias en su README) |
| `bench/` | Banco de pruebas reproducible de precisión y velocidad |
| `css/` | Estilos de la portada, el modo acoplado, los ajustes, las guías y la ventana flotante |

### Hoja de ruta

1. Vocabulario propio (nombres de productos y clientes) para el reconocimiento en streaming.
2. Traducción inglés ↔ español sin conexión (Opus-MT).
3. Aplicación instalable (PWA) que funcione sin conexión.
4. Volver a transcribir una grabación con un modelo más preciso.

### Créditos y licencias de los modelos

- [Kroko ASR](https://huggingface.co/Banafo/Kroko-ASR), de Banafo: modelos de la comunidad en inglés y español, licencia [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Se usan sin modificar, en la exportación ONNX de [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0).
- [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), de NVIDIA: CC BY 4.0.
- [Whisper large-v3-turbo](https://huggingface.co/openai/whisper-large-v3-turbo), de OpenAI: MIT.
- [Moonshine](https://github.com/moonshine-ai/moonshine), de Moonshine AI (Useful Sensors).
- [ONNX Runtime](https://onnxruntime.ai/) (MIT) y [Transformers.js](https://github.com/huggingface/transformers.js) (Apache-2.0).

</details>

<div align="center">

Hecho con ♥ para intérpretes · [Apoyar el proyecto](SUPPORT.md)

</div>
