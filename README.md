<div align="center">

# Interpreter Pro

### Subtítulos en vivo en inglés y español, directamente en el navegador.

Sin costo, sin anuncios y sin registro. El reconocimiento de voz se realiza en su propio equipo.

**Versión 1.5.0** · [Cambios](CHANGELOG.md) · Programa para Windows 0.8 · [Ayuda y soluciones](https://poldkent.github.io/Interpreter-Pro/ayuda.html) · [English](README.en.md)

[**▶ Abrir Interpreter Pro**](https://poldkent.github.io/Interpreter-Pro/) · [**⬇ Programa para Windows**](https://github.com/PoldKent/Interpreter-Pro/releases/latest) · [**♥ Apoyar el proyecto**](SUPPORT.md) · [Reportar un problema](https://github.com/PoldKent/Interpreter-Pro/issues)

![Portada de Interpreter Pro](docs/portada.png)

</div>

## Descripción

Interpreter Pro transcribe en tiempo real el micrófono, el sonido del equipo o ambos, y muestra el texto **en inglés y en español a la vez**, en la misma ventana junto a los ajustes o en una ventana flotante, de forma similar a los subtítulos en directo de Windows.

El botón «Copiar texto» copia todo el texto de una vez, sin etiquetas ni horas, para pegarlo en DeepL, Google Translate u otra aplicación. También puede seleccionarse y copiarse una parte como cualquier otro texto.

| | |
| --- | --- |
| 🌎 **Inglés y español a la vez** | Un modelo de inglés y otro de español escuchan a la vez; cada frase aparece en el idioma en que se dijo, sin elegirlo. El selector de la barra superior permite dejar solo uno, también durante la sesión. |
| ⚡ **Texto mientras se habla, con o sin tarjeta gráfica** | Las palabras aparecen aproximadamente un segundo después de decirlas, también en un portátil de 2012 con 4 GB (Intel Core i5/i7 de 3.ª generación). Con una tarjeta gráfica rápida, Whisper large-v3-turbo corrige cada frase sin detener el texto en vivo. |
| 🪟 **En esta ventana o flotante** | Los subtítulos se muestran junto a los ajustes o en una ventana flotante siempre visible; se cambia con un clic, también mientras se escucha. El inglés y el español pueden ir juntos, en dos columnas o en dos ventanas flotantes. |
| 📋 **Texto fácil de copiar** | «Copiar texto» lo copia todo de una vez; una parte se selecciona y se copia con Ctrl+C. El texto nuevo no interrumpe una selección activa. |
| ☎️ **Datos dictados** | Los correos, teléfonos y direcciones que se dictan aparecen en su forma (nombre@yahoo.com, 305-555-0198), en inglés y en español. Conviene confirmarlos siempre con la persona. |
| 💾 **Historial** | «Solo el texto» (un historial continuo) o «El texto y el audio» (cada llamada por separado, con su texto y una copia del audio, que se escucha desde la frase elegida). |
| 🔇 **Reducción de ruido** | RNNoise limpia el micrófono dentro de la aplicación, sin instalar nada. Opcionalmente limpia también el sonido del equipo, para escuchar con música de fondo. |
| 🔒 **Privacidad** | El audio, el texto y los registros no salen del equipo. Compartir información técnica para el desarrollo es opcional y anónimo, y todo lo guardado se borra con un botón. |
| 🖥️ **Programa para Windows (opcional)** | Portable, sin instalar: escucha los altavoces sin compartir la pantalla ni instalar VB-Cable y, en Windows 11, usa Live Captions para que el texto en vivo aparezca antes. Se actualiza solo. |
| 🎯 **Prueba de precisión** | Mide la precisión y la velocidad en su propio equipo, con un audio de prueba o con el suyo, y la compara con Live Captions dentro del programa para Windows 11. |
| 🗣️ **En español o en inglés** | Los menús, los avisos y la ayuda pueden verse en español o en inglés (en la pantalla de inicio, en la portada o al final de Ajustes). No cambia el idioma que se transcribe. |
| 📱 **Teléfonos y tabletas** | Subtítulos a pantalla completa, con los ajustes a mano, usando el micrófono en Chrome para Android y Safari para iPhone y iPad. |

## Requisitos

| | Mínimo | Recomendado |
| --- | --- | --- |
| Navegador | Chrome o Edge 109 (Windows 7 o posterior), Chrome para Android, Safari 15.4 o posterior | Chrome o Edge 116 o posterior (ventana siempre visible) |
| Procesador | 2 núcleos con SSE4.1, por ejemplo Intel Core i5 de 3.ª generación | 6 núcleos o más |
| Memoria | 4 GB | 8 GB |
| Conexión | Necesaria para abrir la página y, la primera vez, para descargar los modelos (unos 225 MB) | — |
| Tarjeta gráfica | No se necesita | — |
| Programa para Windows (opcional) | Windows 10 versión 2004 o posterior | Windows 11 con Live Captions (inglés y español descargados) |

- La pestaña de la aplicación usa alrededor de 0,5 GB de memoria con los modelos cargados. Si los modelos no pueden cargarse, la aplicación usa automáticamente el modelo ligero (Moonshine) y lo indica.
- En un ordenador con tarjeta gráfica compatible con WebGPU y más de 4 GB de memoria, Whisper large-v3-turbo corrige cada frase en la GPU (unos 1,4 GB más de descarga, en segundo plano, sin retrasar el inicio). Solo se usa si la tarjeta gráfica es lo bastante rápida; si no, el equipo funciona como uno sin tarjeta gráfica (ver Motores).
- En teléfonos y tabletas con Chrome, más de 4 GB de memoria y 8 núcleos se usa el mismo modelo que en el ordenador (Kroko, unos 225 MB); en los demás, el ligero (Moonshine, unos 130 MB).
- En Chrome 109 (Windows 7) no existen las ventanas siempre visibles: los subtítulos se abren en una ventana convencional.
- La página debe abrirse por `https://` (GitHub Pages) para poder usar el micrófono.

## Uso

1. Abra **[poldkent.github.io/Interpreter-Pro](https://poldkent.github.io/Interpreter-Pro/)** en Chrome o Edge.
2. En la barra superior, elija dónde ver los subtítulos con el botón **Ventana flotante**: activado, en una ventana siempre visible sobre las demás aplicaciones; desactivado, en esta misma ventana, junto a los ajustes. Se puede cambiar en cualquier momento, también mientras se escucha. Con la ventana flotante abierta, la página muestra solo el estado de la sesión, sin repetir el texto.
3. Pulse **Iniciar**. Mientras se escucha, **Pausar** deja de escuchar sin cerrar la sesión (**Reanudar** sigue en el mismo registro) y **Finalizar** la cierra. Para guardar también el audio, elija antes «El texto y el audio» en el botón «Solo el texto» de la barra superior. La primera vez, la aplicación pregunta qué desea subtitular: el sonido del equipo, el micrófono o ambos. Puede cambiarse después con «Cambiar» en la portada o en Ajustes → Audio.
4. Si eligió el sonido del equipo en el navegador, una guía ilustrada indica cómo compartirlo: pulse **Compartir el sonido**, elija **«Toda la pantalla»**, active **«Compartir también el audio del sistema»** (viene desactivado) y pulse **«Compartir»**. Si falta un paso, la guía señala cuál.
5. La primera vez se descargan los modelos; las siguientes veces se cargan desde el equipo.

> **Dispositivos predeterminados:** se utiliza el micrófono configurado en Windows como *predeterminado para comunicaciones*. Puede cambiarse en Ajustes → Audio.
>
> **Sonido del equipo sin compartir la pantalla (Windows):** la forma más sencilla es el [programa para Windows](#programa-para-windows), que escucha directamente los altavoces. En el navegador, instale [VB-Cable](https://vb-audio.com/Cable/) (gratuito) con la guía ilustrada de la aplicación: Ajustes → Audio → «Instalar VB-Cable». Son cuatro pasos con el dibujo de cada ventana de Windows; el último comprueba que todo funciona. En resumen:
>
> 1. Instale VB-Cable como administrador («Install Driver») y reinicie el equipo.
> 2. En `mmsys.cpl` → **Reproducción**, seleccione **CABLE Input** y pulse **Predeterminar**.
> 3. En **Grabación** → doble clic en **CABLE Output** → **Escuchar**, marque *Escuchar este dispositivo* y elija sus auriculares o altavoces.
> 4. Compruebe en la guía que el sonido llega y que su micrófono real sigue siendo el micrófono predeterminado.
>
> La aplicación también detecta VoiceMeeter y la *Mezcla estéreo* de Windows.
>
> **Sin VB-Cable**, el sonido del equipo se obtiene compartiendo la pantalla con la guía integrada. Solo se utiliza el sonido: la imagen no se graba ni sale del equipo. Funciona en Chrome y Edge en Windows y ChromeOS; en macOS requiere macOS 14.2 y Chrome 142 o posteriores; en Linux solo se comparte el sonido de una pestaña. Firefox y Safari no permiten compartir el sonido.

### Programa para Windows

El programa muestra la misma aplicación que la página web y añade dos cosas:

- **Sonido de los altavoces sin compartir la pantalla ni instalar VB-Cable** (Windows 10 versión 2004 o posterior y Windows 11). En Ajustes, «Sonido del equipo» elige por defecto «Altavoces de Windows». La precisión y la velocidad son las mismas que con el micrófono.
- **Modo híbrido con Live Captions (Windows 11):** dos Live Captions ocultas (inglés y español) escriben el texto en vivo, que aparece antes, y la frase definitiva la sigue escribiendo Interpreter Pro, que comete menos errores. Con un solo idioma elegido se abre solo la de ese idioma y la Live Captions que la persona ya tenga abierta no se cierra. Se desactiva en Ajustes → Opciones avanzadas. En Windows 10, o sin Live Captions, todo el texto lo escribe Interpreter Pro.

Cómo usarlo:

1. Descargue **InterpreterPro-Windows.zip** del [último release](https://github.com/PoldKent/Interpreter-Pro/releases/latest).
2. Descomprímalo y abra `InterpreterPro.exe`, dentro de la carpeta InterpreterPro. No se instala nada: la carpeta solo contiene el programa, seis bibliotecas de Windows que necesita a su lado y las instrucciones.
3. Pulse Iniciar como en la página web.

El historial, los ajustes y los modelos se guardan en la carpeta «datos», junto al programa, así que la carpeta puede copiarse a otro equipo o a una memoria USB. El programa comprueba al abrirse, y cada 6 horas, si hay una versión nueva; la descarga en segundo plano y ofrece «Reiniciar y actualizar», nunca en medio de una transcripción. Para usar Live Captions, configúrelo antes con el inglés y el español descargados (Live Captions → Ajustes → Cambiar idioma). Más detalles en [`windows/InterpreterPro/LEEME.txt`](windows/InterpreterPro/LEEME.txt).

### Historial: solo el texto, o el texto y el audio

Los subtítulos y el Historial son una sola vista: debajo del texto en vivo sigue «Todo el texto», agrupado por día, con búsqueda; el botón «Registro» muestra cada registro por separado. Lo que se guarda se elige en la barra superior o en Ajustes → Historial.

- **Solo el texto** (predeterminado): cada sesión queda en el Registro con la hora de cada frase. «Registro nuevo» o «Continuar el último» decide qué ocurre al pulsar *Iniciar*; mientras se escucha, «Nuevo registro» separa dos llamadas sin finalizar.
- **El texto y el audio**: al pulsar *Iniciar* se guarda también el audio; lo que ocurre durante una pausa no se guarda. Cada registro, por ejemplo cada llamada, se guarda por separado con su texto y una copia del audio original en Opus: unos 11 MB por hora con una fuente y 14 MB por hora con dos (estéreo, con el micrófono a la izquierda y el sistema a la derecha).
  - En el **Historial** puede escucharlo: seleccione una frase y pulse «Escuchar desde aquí», o pulse su hora. La frase que suena queda resaltada. También puede cambiarle el nombre, descargar el texto o el audio, o borrarlo.
  - Puede activar el borrado automático de los registros con más de 7, 30, 90 o 365 días.
- Todo se guarda solo en este equipo (almacenamiento del navegador). Si borra los datos de navegación, también se borran los registros: exporte los importantes.
- Antes de registrar el audio de una llamada, informe a los participantes y obtenga su consentimiento cuando la ley lo exija.

### Privacidad y datos

Se configura en Ajustes → Privacidad y datos.

- **Compartir información técnica para mejorar la aplicación** (opcional, desactivado de forma predeterminada). Al finalizar la sesión se envía un informe anónimo que permite saber en qué equipos la aplicación funciona bien y en cuáles va lenta:
  - Equipo: sistema operativo, navegador, número de núcleos, memoria (redondeada por el navegador), tarjeta gráfica y, si la persona lo escribe, el modelo del equipo (por ejemplo, «Asus Zenbook UX32VD»; los navegadores de ordenador no lo informan).
  - Configuración: perfil de reconocimiento, fuente de audio (micrófono, sistema o ambos, y si el sistema llega por cable virtual, Mezcla estéreo o pantalla compartida), idioma y modo del historial.
  - Tiempos: carga de los modelos y megabytes descargados, tiempo desde que termina cada frase hasta que se muestra (mediana, percentil 90 y máximo), velocidad de cada modelo, prueba de la tarjeta gráfica, corrección de Whisper, errores y avisos técnicos.
  - **Nunca** se envía audio, texto transcrito, nombres de dispositivos (los micrófonos suelen llevar el nombre de su dueño) ni identificadores persistentes, y los informes se guardan sin la dirección IP. Cada informe lleva un número aleatorio propio, distinto en cada envío.
  - En «Ver la información que se comparte» se muestra el informe exacto, que también puede copiarse o descargarse. Sin conexión, el informe se envía en la siguiente visita.
  - Los informes se guardan en una base de datos Supabase del proyecto. La aplicación solo puede añadir informes: no puede leerlos, modificarlos ni borrarlos (ver `docs/supabase-informes.sql`).
- **Borrar todos los datos de la aplicación:** elimina de este navegador los modelos descargados, el historial, los registros con su audio y los ajustes, previa confirmación. Solo se borra lo que pertenece a Interpreter Pro: otras páginas publicadas en la misma dirección (poldkent.github.io) conservan sus datos. La caché general del navegador no es accesible para las páginas web; se vacía con la opción «Borrar datos de navegación» del navegador.

### Teléfonos y tabletas

En Chrome para Android y Safari para iPhone y iPad, los subtítulos se muestran a pantalla completa (el botón de Ajustes los abre y ‹ vuelve a la portada) y la pantalla permanece encendida mientras se transcribe. Los navegadores móviles solo permiten capturar el micrófono: el audio de otras aplicaciones y de las llamadas no está disponible.

### Precisión medida

Error por palabra con cuatro llamadas reales (atención al cliente en inglés y en español, 22 minutos) y una consulta médica con intérprete en la que el inglés y el español se alternan cada pocos segundos (10:52). Referencias: para las llamadas, la transcripción de Vibe (Whisper large-v3-turbo, lo que favorece al perfil que corrige con ese mismo modelo); para la consulta, el texto aportado por el usuario. Mismo evaluador para todos los perfiles ([detalles y método](bench/streaming/README.md#cuatro-tipos-de-equipo-frente-a-live-captions-rc17)).

| Equipo | Motor | 4 llamadas | Consulta con intérprete | Texto en vivo (mediana) |
| --- | --- | --- | --- | --- |
| CPU potente sin tarjeta gráfica | Kroko inglés + español | 20,5 % | 20,2 % | 1,1 s |
| CPU modesta con tarjeta gráfica modesta | Kroko (Whisper si la tarjeta gráfica es lo bastante rápida) | 20,5 % | 20,2 % | 1,2–1,4 s |
| CPU y tarjeta gráfica potentes | Kroko + corrección con Whisper large-v3-turbo | 14,8 % | 17,5–18,6 % | 1,1 s |
| CPU modesta sin tarjeta gráfica (Zenbook) | Kroko inglés + español | 20,5 % | 20,2 % | 1,2–1,4 s |

Tabla medida con la versión 1.0.0. La versión 1.1.2 mejoró el corte entre idiomas cuando una persona responde sin pausa: en la consulta con intérprete, el error bajó del 21,0 % al 18,8 % en la medición de esa versión, sin empeorar las llamadas en un solo idioma.

**Comparación con Windows Live Captions.** En la *prueba exigente* (una consulta de urgencias de 3 minutos con seis voces y acentos, respuestas sin pausa, ruido de sala de espera y una voz por teléfono), las frases definitivas de Interpreter Pro tienen un 12,1 % de error, frente al 19,0 % de dos Live Captions a la vez (una en inglés y otra en español). Live Captions escribe antes: por eso el programa para Windows 11 usa su texto en vivo y deja la frase definitiva a Interpreter Pro. Con Live Captions simuladas en la aplicación, cada palabra aparece 0,79 s después de decirse (mediana), frente a 1,6–1,7 s del texto en vivo propio en el mismo equipo. En un tramo anterior de 70 s en inglés de una llamada real (139 palabras): Live Captions 7,2 %, Kroko 9,4 %, Kroko + Whisper 7,9 %.

**Medir en su equipo:** Ajustes → Opciones avanzadas → «Pruebas de este equipo» (o [`prueba.html`](https://poldkent.github.io/Interpreter-Pro/prueba.html)). Un solo botón responde tres preguntas: **Subtítulos** (cuántas palabras acierta y cuánto tardan, con el equipo en calma; en el programa para Windows 11, también Live Captions), **Uso real** (lo mismo, traduciendo y con un vídeo reproduciéndose: la carga, el audio saltado y las palabras que cuesta) y **Traducción** (compara los traductores con 64 frases). Al final dice qué conviene hacer, qué cambió desde la vez anterior y da un resumen para el chat. La prueba rápida dura unos 5 minutos; la completa, unos 12, con acentos, ruido y teléfono, y busca el reparto de hilos más rápido con el equipo ocupado.

Las mediciones de versiones anteriores (Moonshine, Parakeet v3, audio sintético) se conservan en [`bench/README.md`](bench/README.md) y [`bench/streaming/README.md`](bench/streaming/README.md).

### Limitaciones conocidas

- **Precisión:** con audio telefónico, acentos marcados o varias voces a la vez, los modelos que funcionan en la CPU cometen errores con frecuencia (alrededor de un 20 % de las palabras). Revise el texto antes de utilizarlo en contextos sensibles.
- **Frases con los dos idiomas:** cuando una misma frase mezcla inglés y español sin pausa, parte del texto puede aparecer en el idioma equivocado.
- **Sonido del equipo:** en el navegador, solo en Chrome y Edge de escritorio (compartiendo la pantalla) o con un cable virtual como VB-Cable; en Windows, sin nada de eso con el programa para Windows. Firefox, Safari y los navegadores de teléfonos y tabletas solo permiten el micrófono.
- **Programa para Windows:** no está firmado digitalmente, así que Chrome y Windows SmartScreen pueden avisar al descargarlo o abrirlo (ver Solución de problemas). Live Captions solo existe en Windows 11.
- **Tarjeta gráfica:** la corrección con Whisper requiere WebGPU y se desactiva sola si la tarjeta gráfica es lenta. Su velocidad en gráficas integradas no se ha medido en equipos reales.
- **Conexión:** la página y, la primera vez, los modelos se descargan de Internet (GitHub Pages, Hugging Face y jsDelivr). Después, los modelos se cargan desde el equipo.

### Solución de problemas

| Problema | Solución |
| --- | --- |
| No aparece texto del sonido del equipo | Abra la guía de VB-Cable (Ajustes → Audio → «Comprobar VB-Cable») y siga el paso 4: indica si VB-Cable está instalado y muestra una barra que se mueve con el sonido que llega. Si no se mueve, repita el paso 2 («CABLE Input» como dispositivo predeterminado). |
| Al compartir la pantalla no llega ningún sonido | En la ventana del navegador, elija «Toda la pantalla» y active «Compartir también el audio del sistema», que viene desactivado. La guía integrada señala el paso que falta. En macOS se necesita macOS 14.2 y Chrome 142 o posteriores. |
| Chrome bloquea la descarga del programa («este archivo es peligroso») | Es una falsa alarma: el programa no está firmado digitalmente. En `chrome://downloads`, pulse los tres puntos del archivo y elija «Conservar», o descárguelo con Microsoft Edge. |
| «Windows protegió su PC» al abrir el programa | Pulse «Más información» y luego «Ejecutar de todas formas». |
| Se oye su propia voz dos veces en el texto | El micrófono y el sonido del equipo son el mismo dispositivo. Elija entradas distintas. |
| El texto llega con retraso | Ajustes → Opciones avanzadas → Información técnica indica cuánto tarda cada frase. Cierre otras pestañas y aplicaciones pesadas. Sin tarjeta gráfica, si falta procesador se atiende primero el idioma que se está hablando y, si aun así se junta más de 1,3 s de audio, se salta a lo más reciente y «…» marca lo que falta. |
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

A continuación, abra http://localhost:8000. GitHub Pages publica la rama `main`. Cada versión nueva que llega a `main` (número en `index.html`, `id="app-version"`) se publica además como release de GitHub con el programa para Windows adjunto (`.github/workflows/release.yml`).

### Motores

La configuración está calibrada y no se elige en la interfaz:

- **Perfil por equipo:** en todos los ordenadores, Kroko (en la CPU) escribe el texto mientras se habla y da cada frase por definitiva. En un ordenador con tarjeta gráfica real (WebGPU) y más de 4 GB de memoria, además, [Whisper large-v3-turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo) en fp16 en la GPU vuelve a transcribir cada frase. Whisper se carga en segundo plano después de empezar. Su versión solo sustituye a la de Kroko si coinciden razonablemente (al menos una cuarta parte de las palabras en común, o todas las palabras si Kroko escribió solo una o dos) y no es más corta (al menos el 90 % de las palabras de Kroko: en una frase con inglés y español, Whisper escribe un solo idioma y omite o traduce el otro); si en las primeras frases casi nunca coinciden (por ejemplo, porque la tarjeta gráfica da resultados incorrectos), se sigue solo con Kroko durante esa sesión. Si Whisper termina antes que Kroko, se compara con el texto en vivo y la frase queda definitiva al momento; si termina después, la frase se corrige en su sitio (nunca mientras está seleccionada). Velocidad mínima: una frase de prueba de 3 s en menos de 1,5 s al cargar el modelo (si no, se usa solo Kroko y se recuerda 30 días para esa tarjeta gráfica) y, durante el uso, correcciones con una mediana de menos de 5 s después de cada frase. En los demás equipos (por ejemplo, el Zenbook o un Core i7-3517U), solo Kroko.
- **Ordenador sin tarjeta gráfica (Kroko):** dos modelos Zipformer transducer en streaming de [Kroko ASR](https://huggingface.co/Banafo/Kroko-ASR) (Banafo, licencia [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)), uno de inglés (70 MB) y otro de español (155 MB), en la exportación de sherpa-onnx ([inglés](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06), [español](https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-es-kroko-2025-08-06)), sin modificar. Cada modelo funciona en su propio Web Worker con ONNX Runtime Web 1.22 (un hilo cada uno) y recibe todo el audio sin cortes, en bloques de 1,28 s: el texto provisional aparece unos 0,9 s después de cada palabra (más el cálculo: se estiman 0,3–0,5 s en un Core i5/i7 de 3.ª generación). Al cerrarse cada frase se toman las palabras que cada modelo escribió en ese tramo, se divide en las pausas de 0,3 s en las que ningún modelo escribe nada (con intérprete, una misma frase suele llevar los dos idiomas) y cada tramo elige su idioma con las palabras más frecuentes de cada idioma y la confianza de cada modelo; un tramo de menos de tres palabras mantiene el idioma del anterior, y cada idioma va en su propia línea. La frase queda definitiva 1,1–1,6 s después de terminar (medido en tiempo real: 1,4 s de mediana con la CPU completa, 1,5–1,7 s con la CPU limitada como la de un Zenbook). El banco de filtros de Kaldi, el estado del codificador y la decodificación voraz están en `js/kroko.js` (resultado idéntico al de sherpa-onnx). Cálculo en WebAssembly: 0,10 s (inglés) y 0,16 s (español) por segundo de audio en un Xeon actual; se estima 0,2–0,4 en un Core i7-3517U, en núcleos distintos.
- **Parakeet (solo en el modo de pruebas):** [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) de NVIDIA (CC-BY-4.0), exportación int8 de [sherpa-onnx](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8), ejecutado con ONNX Runtime Web 1.22 en WebAssembly. El preprocesado (espectrograma mel de 128 bandas) y la decodificación voraz TDT están en `js/parakeet.js`. El modelo se guarda en la caché del navegador tras la primera descarga.
- **Varios núcleos:** `coi-sw.js` es un service worker que añade las cabeceras COOP/COEP (GitHub Pages no permite configurarlas). Con el aislamiento de origen, ONNX Runtime usa hasta 8 hilos en el ordenador (todos los núcleos menos uno) y hasta 4 en el teléfono (Moonshine). En los motores que transcriben frase por frase (Moonshine, Whisper y Parakeet), el codificador se ejecuta una sola vez por frase y, si se acumulan más de 2 s de audio pendiente, las frases en espera se transcriben en modo ligero.
- **Frases con los dos idiomas en los motores por frases (Whisper, Moonshine y Parakeet):** si una frase tiene poco texto para su duración, se corta en la pausa interna más larga y cada parte se transcribe por separado (`js/score.js`). Si las partes están en idiomas distintos, cada una va en su propia línea. El idioma de cada línea se deduce del texto.
- **Texto provisional con Parakeet (modo de pruebas):** se recalcula cada segundo de audio nuevo solo si el equipo procesa la frase en menos del 30 % de su duración; en equipos lentos la CPU se reserva para el texto final.
- **Teléfonos con menos potencia y modelo de respaldo:** Moonshine base en inglés y en español con Transformers.js 3.8.1 (`js/moonshine-worker.js`), cada frase con los dos motores y la versión más probable.
- **Modo de pruebas:** con `?pruebas` en la dirección vuelven a aparecer los selectores de motor y de modelo (Kroko, Parakeet, Moonshine más Whisper, Moonshine). La tarjeta gráfica solo se usa con Whisper, con un adaptador WebGPU real que responda en menos de 3 s, y nunca con 4 GB de memoria o menos.

### Segmentación de frases

Detector de voz por energía con un nivel de ruido de fondo que se recalcula de forma continua. Una pausa corta solo cierra la frase cuando esta ya dura el mínimo establecido; una pausa larga la cierra siempre. Se conservan 600 ms después de la última voz para no cortar la última palabra. Modo único, *Respuesta inmediata* (`SEGMENTATION` en `js/main.js`): sensibilidad 6, pausa 400 ms, mínimo 1,5 s, pausa larga 0,9 s, máximo 6 s.

Comparación con Parakeet en cuatro llamadas reales (error total / tiempo desde el final de la frase hasta el texto en el Zenbook): Respuesta inmediata 23,4 % / ~4 s; Frases completas (5 / 700 ms / 4 s / 1,4 s / 15 s) 21,0 % / ~9 s; Llamadas y ruido (3 / 700 ms / 4 s / 1,4 s / 12 s) 22,6 % / ~8 s.

### Estructura

| Archivo | Qué hace |
| --- | --- |
| `index.html` | Portada, modo acoplado (subtítulos e historial con los ajustes al lado, también en teléfonos), Ajustes, guías y plantilla de la ventana flotante |
| `js/i18n.js`, `js/i18n-en.js` | Idioma de la interfaz: los textos se escriben en español con `ui('…')` y su traducción al inglés va en `i18n-en.js`. La ayuda está en `ayuda.html` y `help.html`. Lo comprueba `bench/interfaz/claves.mjs` |
| `js/main.js` | Ajustes, dispositivos, inicio y detención, motores, modo acoplado y ventana flotante, guías y modo Manual |
| `prueba.html`, `js/bench-page.js` | Página única de pruebas: subtítulos, uso real y traducción, con un resumen para el chat y un informe completo |
| `js/bench-perf.js` | Prueba de uso real: subtítulos, traducción y un vídeo a la vez, y comparación de repartos de hilos con esa carga |
| `js/bench-score.js`, `js/bench-history.js` | Puntuación: palabras perdidas y cambiadas, cifras y negaciones, margen de error y comparación con la vez anterior |
| `js/mt-bench.js`, `js/mt-bench-data.js` | Prueba de traducción: traductores, frases y puntuación |
| `js/bench-*.js` | Prueba de precisión: motor, referencias, medición del texto en vivo, decisión Kroko o Whisper y Live Captions |
| `js/engine-lock.js` | Aviso cuando otra pestaña de Interpreter Pro ya está trabajando |
| `js/dictation.js`, `js/dictation-words.js` | Correos, teléfonos y direcciones dictados: palabras que se buscan con ventaja y forma en que se escriben |
| `js/formal-es.js` | Retoques de la traducción con reglas: de «tú» a «usted» y cifras que no se pierden |
| `js/text-lang.js` | En qué idioma está escrito un texto: decide la etiqueta EN o ES del inglés con acento |
| `js/level.js` | Iguala el volumen del micrófono y del sonido del equipo antes de mezclarlos |
| `js/lc-bridge.js` | Conexión con el programa para Windows (mensajes con la ventana WebView2) |
| `js/lc-hybrid.js` | Modo híbrido de Windows 11: texto en vivo de Live Captions y frase definitiva de Interpreter Pro |
| `js/native-audio.js` | Altavoces de Windows recibidos del programa, convertidos en una pista de audio normal |
| `js/program-update.js` | Aviso de versión nueva del programa y «Reiniciar y actualizar» |
| `js/share-guide.js` | Guía ilustrada para compartir el sonido del equipo con la pantalla |
| `js/cable-guide.js` | Guía ilustrada de VB-Cable (dibujos de las ventanas de Windows) y medidor de la comprobación |
| `js/audio.js` | Captura a 16 kHz, reducción de ruido, medidores por fuente, audio para la grabación y segmentación de frases |
| `js/kroko.js` | Kroko en streaming: banco de filtros de Kaldi, codificador con estado, decodificación voraz y elección del idioma por tramos de cada frase |
| `js/kroko-worker.js` | Descarga, caché y ejecución de un modelo Kroko (inglés o español) en un Web Worker |
| `js/kroko-models.js` | Direcciones, tamaños y metadatos de los dos modelos Kroko |
| `js/parakeet.js` | Parakeet v3: espectrograma mel, decodificación TDT, idioma del texto y división de frases |
| `js/parakeet-worker.js` | Descarga, caché y ejecución de Parakeet en un Web Worker |
| `js/download.js` | Descargas de modelos con reintentos, reanudación tras un corte (cabecera Range) y caché del navegador |
| `js/moonshine-worker.js` | Moonshine (inglés y español) con Transformers.js, para teléfonos con menos potencia y como respaldo |
| `js/asr-worker.js` | Whisper con Transformers.js en un Web Worker: large-v3-turbo para la corrección con tarjeta gráfica; tiny, base y small solo en el modo de pruebas |
| `js/phrase-text.js` | Limpieza y comparación de textos de una frase, común a la aplicación y a la prueba de precisión |
| `coi-sw.js` | Service worker: aislamiento de origen (varios núcleos) y copia de la página para usarla sin conexión |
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
| `bench/` | Herramientas de medición de precisión y velocidad (texto en vivo, modo híbrido, ruido, altavoces) |
| `windows/` | Programa portable para Windows (`InterpreterPro/`); ver [`windows/README.md`](windows/README.md) |
| `.github/workflows/` | Compilación del programa de Windows y publicación de cada versión como release con el programa adjunto |
| `css/` | Estilos de la portada, el modo acoplado, los ajustes, las guías y la ventana flotante |

### Hoja de ruta

1. Vocabulario propio (nombres de productos y clientes) para el reconocimiento en streaming.
2. Aplicación instalable (PWA). Desde la v1.12.0 la página ya se abre sin conexión.
3. Volver a transcribir una grabación con un modelo más preciso.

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
