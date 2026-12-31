# Cambios

Todas las versiones de Interpreter Pro. El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [1.29.4] - 2026-12-31

### Página de pruebas: ¿cabe un segundo modelo que corrige?
- **Nueva parte «Corrector (a prueba)», sin marcar al abrir.** Mide si un equipo sin tarjeta gráfica puede con TinyASR, un modelo de 32 MB que vuelve a oír cada turno cuando termina y corrige sus líneas. La aplicación no lo usa y no cambia nada en ella.
- Repite la medición de «Uso real», con el vídeo y la traducción, sin el corrector y con él. Dice si cabe, cuánto tarda en corregir, cuánta carga añade, si por su culpa se salta audio y los errores antes y después.
- Se abre directamente con `prueba.html#corrector`. El modelo se descarga la primera vez de Hugging Face y queda guardado en el equipo.
- Medido fuera de la aplicación, en ocho grabaciones: el error medio baja de 16,8 % a 15,1 %, y en tres casos sube algo. Lo que falta por saber, y para eso es esta prueba, es si un portátil antiguo puede con él.
- Motor TinyASR de Telegram, licencia Apache 2.0, en `vendor/tinyasr`.

## [1.29.3] - 2026-12-31

### Las palabras ya no se parten entre dos líneas
- **Una frase cortada a mitad de una palabra espera a tenerla entera.** Antes podía quedar «como el mexi» en una línea y «cano» en la siguiente.
- Medido en cinco grabaciones: esperan entre 0 y 12 de cada 100 frases, y la frase más lenta pasa de 1,7 s a 1,9 s. El texto en vivo no se retrasa y la precisión queda igual o algo mejor.

## [1.29.2] - 2026-12-31

### Menos errores al pasar de inglés a español en equipos con poco procesador
- **Corregido un fallo que estropeaba el comienzo de algunas frases en español.** Mientras se habla inglés, la aplicación prepara el modelo de español para el cambio de idioma. Si el procesador iba justo, esa preparación podía llegar tarde, con la persona ya hablando en español. Ahora, si llega con más de 2,5 s de retraso, se ignora.
- Medido en una simulación en la que todas llegan tarde, no en el equipo real. Error en español, tres repeticiones de cada audio: estándar de 5,0 % a 2,5 %; exigente de 15,2 % a 11,6 %; consulta médica de 21,2 % a 20,9 %. En una llamada normal la mejora será menor, porque ese retraso solo ocurre a veces.
- No usa más procesador ni cambia nada cuando el equipo va sobrado.

## [1.29.1] - 2026-12-30

### Menos palabras perdidas en equipos con poco procesador
- **Si el procesador se satura unos segundos, la aplicación ya no se salta ese audio: lo escribe un poco más tarde y se pone al día.** Antes descartaba lo que llevaba más de 1,3 s esperando; ahora, solo a partir de 8 s. En un atasco, el texto puede llegar hasta unos 9 s tarde.
- El modelo del idioma que no se habla ya no deja de escuchar durante los atascos. Así no se pierden las primeras palabras cuando la conversación cambia de idioma.
- Al finalizar o pausar, se termina de escribir lo que faltaba, durante 8 s como mucho (antes, 3 s).
- Medido en una simulación con la carga de un portátil con i7-3517U, no en el equipo real. Error en inglés y español: consulta médica de 28 % y 35 % a 14 % y 21 %; llamada en español de 32 % a 19 %; llamada en inglés de 23 % a 12 %.
- Si el procesador sigue saturado mucho tiempo, todavía se salta audio y «…» marca lo que falta.
- No cambia nada cuando el equipo va sobrado ni cuando se usa la tarjeta gráfica.

## [1.29.0] - 2026-12-30

### Whisper corrige turnos completos (solo con tarjeta gráfica)
- **Al acabar cada turno, Whisper vuelve a oírlo entero y corrige sus líneas.** Hasta ahora solo oía frases de unos 6 segundos, a veces cortadas a mitad de una idea. El texto en vivo aparece igual de rápido, y cada línea conserva su sitio y su hora.
- Si Whisper se salta una frase, se conserva lo que oyó el modelo en vivo. Si añade varias palabras al final que ese modelo no oyó, se quitan.
- Con mucho audio en espera, la tarjeta gráfica se reserva para las frases nuevas y los turnos se quedan como estaban.
- Medido en una simulación con el modelo Whisper en el procesador, no en una tarjeta gráfica real. Error en español: consulta médica de 16,8 % a 14,1 %; prueba exigente de 11,6 % a 3,4 %; llamada de 13 minutos de 14,3 % a 9,1 %; prueba estándar de 4,1 % a 2,1 %. Error en inglés: consulta médica de 13,8 % a 10,5 %; exigente de 8,2 % a 8,5 %; estándar de 3,8 % a 1,3 %; llamada en inglés de 10,1 % a 5,1 %.
- Sin tarjeta gráfica no cambia nada.

## [1.28.1] - 2026-12-29

### Mejor español cuando el sonido del equipo llega bajo
- **El volumen del sonido del equipo ya no sube y baja mientras se habla.** Cuando ese sonido llega bajo, la aplicación lo sube sola; si se hablaba sin pausas, confundía la voz con ruido de fondo y cambiaba el volumen continuamente. El modelo de español era el más afectado.
- Medido en una simulación con sonido bajo y micrófono abierto, no en un equipo real. En la consulta médica, el error en español baja de 28 % a 17 % y en inglés no empeora. No aumenta el uso del procesador.

## [1.28.0] - 2026-12-24

### Sin la opción de compartir información técnica
- **Se retiró «Compartir información técnica para mejorar la aplicación»** de Ajustes › Privacidad y datos. La aplicación ya no prepara ni envía informes técnicos en segundo plano, y los que estuvieran pendientes en el navegador se descartan.
- Los comentarios se reciben como hasta ahora: haciendo una prueba en la página de pruebas y eligiendo enviar el informe por correo.
- «Borrar todos los datos de la aplicación» y el apartado Información técnica de las Opciones avanzadas siguen igual.

## [1.27.0] - 2026-12-24

### Interpreter Pro también en inglés
- **Nuevo selector «Español | English»** en la pantalla de inicio, al pie de la portada y al final de Ajustes. Cambia los menús, los avisos, las guías, la ayuda y la página de pruebas. La elección se recuerda.
- El español sigue siendo el idioma predeterminado, y el selector **no cambia el idioma que se transcribe**: eso se elige, como antes, con ES, EN o Ambos en la barra superior.
- Si se cambia durante una sesión, no la interrumpe: se aplica al volver a abrir la página.
- Ayuda en inglés (`help.html`), con los mismos temas, y guía de uso en inglés (`README.en.md`).
- El informe técnico completo de la página de pruebas sigue en español.

## [1.26.0] - 2026-12-23

### Al finalizar se ve solo la sesión que acaba de terminar
- **«Finalizar» abre el registro de esa sesión**, no el texto de todas las llamadas. «Copiar texto», la descarga y «Borrar registro» afectan solo a ella.
- **«‹ Todo el texto»**, encima del nombre del registro, vuelve al texto completo.
- Al pulsar «Iniciar» se vuelve a los subtítulos en vivo, aunque se estuviera viendo un registro.
- Si está elegido «Continuar el último», el registro incluye también lo que ya tenía.

## [1.25.7] - 2026-12-23

### «Finalizar» muestra el texto directamente
- **Al finalizar se abre el texto**, sin pasar por la pantalla «Sesión finalizada» ni pulsar «Ver el texto». Desde ahí se puede copiar, descargar o iniciar otra sesión. El aviso «Sesión finalizada» queda en la barra superior.
- También al finalizar desde la ventana flotante: el texto aparece en la ventana principal. Si se inicia otra sesión desde la flotante, los subtítulos siguen solo en ella.
- Si no se detectó ninguna frase, el aviso lo dice.

## [1.25.6] - 2026-12-23

### Depuración general: ya no se pierden cifras ni respuestas cortas
- **Las cifras repetidas de un dato se conservan.** «three zero five five five five zero one nine eight» se escribía 30550198 porque la limpieza de repeticiones quitaba dos cincos. Ahora sale 305-555-0198. Afectaba también a cuentas, códigos postales y direcciones, en los dos idiomas.
- **Una respuesta de solo cifras ya no desaparece** («305-555-0198», «911»). Pasaba con los modelos que escriben las cifras con números: Whisper y Moonshine.
- **«No, no, no.» y «Sí, sí, sí.» se escriben.** Se borraban por parecer un tartamudeo inventado por el modelo.
- **Las frases de una llamada anterior no entran en el registro de la siguiente** al activar la traducción durante la escucha.
- **Un registro borrado no reaparece** si su última frase aún se estaba transcribiendo.
- La corrección de la traducción que no se pudo cargar se vuelve a intentar en la sesión siguiente, como decía el aviso. Antes había que recargar la página.
- «Texto nuevo ↓» ya no aparece cuando no hay texto nuevo.
- Se quitó código y estilos sin uso.

## [1.25.5] - 2026-12-23

### Los celulares con potencia suficiente usan el modelo del ordenador
- **Kroko en lugar de Moonshine** en los celulares con más de 4 GB de memoria y 8 núcleos, si el navegador informa de la memoria (Chrome). Con la consulta médica: 16,0 % de error frente a 31,5 % de Moonshine, contando que Moonshine acertara siempre el idioma (medido fuera de la aplicación, sin su división de frases con dos idiomas). En otras siete grabaciones gana en seis y en una empatan (18,0 y 17,9 %). La primera vez descarga unos 225 MB, después de pulsar «Descargar y continuar».
- Medido en un Android de 8 núcleos y 8 GB: carga 0,24, sin audio saltado. En iPhone, Firefox y celulares con menos memoria sigue Moonshine.
- **Si el celular no da abasto** (más de 15 s de audio saltado), lo avisa y vuelve al modelo ligero durante 7 días.

## [1.25.4] - 2026-12-23

### Mejor español en conversaciones con los dos idiomas
- **El sonido del equipo muy bajo se sube solo**, también cuando es la única fuente. «Mezcla estéreo» de algunas tarjetas graba con el volumen de Windows ya aplicado y, con la señal baja, el español falla mucho antes que el inglés. Con la consulta médica 30 dB más baja el error baja de 30,4 a 19,1 %; con 40 dB, de 52,4 a 21,3 %. Simulado; el micrófono solo no se toca.
- **El modelo de español recuerda cómo terminó la última frase en español.** Después de oír inglés fallaba en las primeras palabras del turno siguiente. No añade cálculo y solo actúa si ya hubo tres frases en español.
- **La elección de idioma da más peso a la seguridad de cada modelo.**
- Consulta médica con audio limpio: de 18,1 a 16,0 % de error (español 20,6 → 14,3; inglés 16,2 → 17,4). Otras siete grabaciones: tres mejoran, tres no cambian y una, la prueba exigente, sube de 10,9 a 11,8 %.
- Información técnica muestra el volumen de la señal del equipo y cuánto se sube.

## [1.25.3] - 2026-12-23

### El celular no puede cargar Gemma en la página de pruebas
- **Los modelos grandes quedan bloqueados en un celular o con 4 GB de memoria o menos.** En la 1.25.2 los traductores con Gemma y Qwen solo quedaban sin marcar; ahora no se pueden elegir y, si algo los pidiera, no se cargan.
- **Android con «Sitio de escritorio» se reconoce como celular**, en la prueba y en la aplicación. Antes se tomaba por un ordenador con Linux y cargaba los modelos grandes.
- **Una página de pruebas que quedó abierta se actualiza sola** al pulsar «Empezar» si hay una versión nueva. La versión se ve arriba.

## [1.25.2] - 2026-12-23

### La página de pruebas ya no se cierra en el celular por cargar Whisper
- **La prueba solo usa la tarjeta gráfica donde la usa la aplicación.** En un celular Android con tarjeta gráfica descargaba Whisper (1,6 GB), que la aplicación nunca usa en celulares, y el navegador cerraba la página. Tampoco lo carga ya con 4 GB de memoria o menos. La regla de qué es un celular es ahora la misma en los dos sitios (`js/device.js`).
- **Si el navegador cierra la página a mitad de la prueba, no se pierde lo medido.** Al volver a cargarla dice en qué paso se cerró y conserva las partes terminadas.
- En un celular avisa de que mide el modelo del ordenador; la aplicación usa ahí uno más ligero.
- La barra avanza mientras se descarga Whisper; antes se quedaba llena.
- Prueba nueva: `bench/pruebas/celular.mjs`, con un celular simulado. No se ha medido en un celular real.

## [1.25.1] - 2026-12-23

### Más precisión con micrófono y sonido del equipo a la vez, sin auriculares
- **El micrófono ya no repite lo que suena por los altavoces.** Con las dos fuentes activas y sin auriculares, los modelos oían la misma voz dos veces, la segunda con el eco de la sala. Ahora se reconoce ese eco y el micrófono se baja mientras suena el equipo, salvo que la persona hable claramente más fuerte. Tarda unos 12 s de voz en reconocerlo. Con auriculares no actúa.
- Consulta médica de 652 s (inglés y español), con el eco simulado, porcentaje de palabras con error:

| | Antes | Ahora |
|---|---|---|
| Altavoces a volumen normal | 28,8 % | 18,5 % |
| Altavoces a volumen bajo | 21,1 % | 17,3 % |
| Persona y equipo por turnos, con eco | 24,1 % | 19,3 % |
| Audio limpio, sin micrófono (referencia) | 18,1 % | 18,1 % |

- Si los dos hablan a la vez sin parar y sin auriculares, el micrófono también se baja durante parte de lo que dice la persona (entre el 13 y el 33 % del tiempo en las pruebas). Con auriculares, nada.
- **La prioridad del idioma que se habla (1.23.0) solo actúa si de verdad se acumula audio.** Bastaba un bloque lento para que el otro modelo dejara de escuchar, y se perdían los comienzos al cambiar de idioma. En la simulación con apuros moderados, el error baja de 19,2 a 18,1 % y de 20,8 a 19,2 %; con apuros fuertes queda igual (0,3 a 0,5 puntos más). La frase final tarda entre 0,1 y 0,4 s más en los peores casos.
- **Información técnica** dice qué fuentes de audio se escuchan y si el micrófono oye los altavoces.
- Pruebas: `bench/volumen/navegador.mjs`. No se ha medido con altavoces y micrófono reales.

## [1.25.0] - 2026-12-23

### Pruebas de este equipo: miden el uso real y se entienden
- **Parte nueva, «Uso real».** Repite el audio con lo que hay abierto en una llamada: la traducción, los subtítulos dibujados y un vídeo como los de YouTube, y se salta lo atrasado con las mismas reglas que la aplicación. Antes se medía con el equipo en calma: un portátil salía con una carga de 0,50 y 0,57, y en la llamada real llegaba a 0,95 y se saltaba 63 s. En el servidor, con el procesador limitado a 0,7 núcleos, la carga del modelo más ocupado pasa de 0,37 en calma a 0,59 en uso real, y el vídeo pierde el 22 % de las imágenes.
- **Los repartos de hilos se comparan con esa carga.** En ese mismo servidor limitado, un hilo por modelo da 0,50 a 0,59, y dos en español, 0,93. Sustituye a la parte «Rendimiento» y solo busca en la prueba completa y si el equipo no va sobrado.
- **Dice qué falla.** Palabras que faltan, cambiadas y de más; cifras y negaciones conservadas; confusiones más frecuentes; palabras en vivo que cambian después de mostrarse. También puntúa la traducción de la llamada y la que saldría con subtítulos perfectos, para saber si hay que mejorar los subtítulos o el traductor (en el servidor, 72,2 y 80,9 de 100 con la prueba rápida).
- **Compara con la vez anterior** en el mismo equipo y con el mismo audio. En la precisión solo dice «mejor» o «peor» si la diferencia no puede ser casualidad (remuestreo por frases, 95 %).
- **Página más corta:** dos duraciones, tres preguntas con su respuesta en la misma tarjeta y «Qué conviene hacer». Las opciones quedan plegadas.
- **Resumen de unos 800 caracteres** para el chat; el informe completo se descarga aparte. Las frases traducidas van de peor a mejor.
- Se quitan del informe los experimentos ya decididos: márgenes del corte de idioma, regla anterior de Whisper y la nota de las 48 frases antiguas.
- El retraso en pantalla se calculaba con el efecto palabra a palabra anterior a la 1.23.0; ahora usa el actual.
- La carga se calcula por bloque escuchado, como en Información técnica.
- Para el desarrollo: `bench/rapidas.mjs` lanza las 12 pruebas que no necesitan modelos, también en cada cambio propuesto en GitHub. Nuevas: `bench/pruebas/reglas.mjs`, y en `bench/pruebas/navegador.mjs`, un equipo saturado simulado.
- No medido: un portátil antiguo real y una tarjeta gráfica. «Uso real» no incluye la corrección de Whisper ni la de Gemma. No cambia el reconocimiento ni la aplicación.
## [1.24.2] - 2026-12-23

### Menos procesador en los portátiles modestos
- **El modelo de español usa un hilo en vez de dos** en los equipos con menos de 8 procesadores lógicos. Con dos tardaba un 15 % menos, pero gastaba un 55 % más de procesador, y con otro programa ocupando el equipo tardaba más. La prueba de rendimiento no lo mostraba porque mide sin nada más abierto. No cambia el modelo.
- Con vídeos VP9 de 1080p en marcha y dos núcleos, en la aplicación completa, los dos modelos gastan un 29 a 33 % menos y el vídeo pierde menos fotogramas.
- Simulación con los modelos reales, 100 s de una consulta interpretada (315 palabras) en un equipo siempre ocupado:

| Núcleos libres (en los peores momentos) | | Palabras que faltan | Palabras que cambian |
|---|---|---|---|
| 1,0 (0,6) | Antes | 62 | 28 |
| | Ahora | 1 | 11 |
| 0,8 (0,4) | Antes | 91 | 34 |
| | Ahora | 64 | 20 |

- El efecto palabra a palabra y los indicadores de volumen obligaban a redibujar la página aunque no cambiara nada a la vista. Ahora solo cuando cambia.
- Descartado por precisión: que el modelo del idioma que no se habla descanse siempre en estos equipos. Gasta un 34 % menos, pero pierde o cambia una de cada cuatro palabras.
- No se ha medido en el portátil real.

## [1.24.1] - 2026-12-23

### Pruebas de este equipo: menos carga propia y un veredicto que cuenta la prueba larga
- La página de pruebas actualizaba el progreso 50 veces por segundo y cada vez redibujaba la pantalla, justo mientras medía. Ahora lo hace 2 veces por segundo. En el servidor de pruebas, sin tarjeta gráfica, el consumo total de la página baja del 38 % al 28 % de un núcleo. En un portátil antiguo, parte de la carga y del retraso que daba el informe era de la propia página. Las cifras no se pueden comparar con las de informes anteriores.
- El informe indica en qué momento se atrasó el motor más de 2 s, durante cuánto tiempo, cuánto más lentos iban los modelos y si el procesador estaba al límite, la página parada o la pestaña oculta. También compara la carga del primer minuto con la del último y dice si el equipo está enchufado.
- El veredicto usa una sola escala en todo el informe y tiene en cuenta la prueba larga y el mayor atraso. Antes, el mismo informe podía decir «va justo» y «va sobrado».
- No cambia el reconocimiento ni la aplicación.

## [1.24.0] - 2026-12-23

### Selector de idioma en la barra superior
- **Español, Inglés o Ambos, a un clic**, en la barra superior, en la portada y durante la sesión. Es el mismo ajuste que «Idioma» en Ajustes › Transcripción. En pantallas estrechas se lee ES, EN y Ambos.
- **El cambio se aplica al momento**, sin detener la sesión: vale desde la frase en curso, y las frases terminadas justo antes no se pierden. Con un solo idioma, lo que se diga en el otro no se escribe.
- En el programa para Windows, si falta la Live Captions del idioma elegido, se abre sola; mientras tanto escribe Interpreter Pro. Con un solo idioma, lo que Live Captions escribe mientras se habla el otro ya no se muestra en cuanto se reconoce el idioma.
- Los dos modelos siguen escuchando con un solo idioma elegido: así se reconoce y se omite el otro. No reduce el uso del procesador.
- Para que quepa todo, en ventanas de menos de 1600 px los indicadores de audio muestran solo el punto y el nivel, y por debajo de 1180 px los botones de la derecha, solo su icono.
- Prueba: `bench/subtitulos/sesion.mjs`, con modelos y Live Captions simulados.

## [1.23.0] - 2026-12-23

### Menos palabras perdidas y acumuladas cuando falta procesador
- **El efecto palabra a palabra ya no se queda atrás.** Mostraba como mucho 3 palabras por fotograma, así que con la pantalla lenta se acumulaban. Con 2 fotogramas por segundo, de 30 palabras se veían 12 a los 2,3 s; ahora, las 30.
- **El idioma que se está hablando tiene prioridad.** Si el procesador no alcanza, el modelo del otro idioma deja pasar lo atrasado, como mucho hasta el final de la frase; en la siguiente vuelven a escuchar los dos. Antes, si uno de los dos se atrasaba, se descartaba ese tramo en ambos. Si alguien cambia de idioma a mitad de una frase justo durante un atasco, pueden faltar las primeras palabras. Sin atascos, los dos escuchan siempre.
- El audio atrasado se descarta a partir de 1,3 s (antes, 2 s).
- Si se juntan varias frases por traducir, se traduce primero la más reciente.
- Simulación con los modelos reales, 100 s de una consulta interpretada (315 palabras) y otros programas ocupando el procesador 15 de cada 45 s:

| Núcleos libres en el atasco | | Palabras que faltan | Texto en vivo, percentil 90 | Frase final, percentil 90 |
|---|---|---|---|---|
| 0,8 de 2 | Antes | 8 | 2,92 s | 3,49 s |
| | Ahora | 1 | 2,52 s | 2,38 s |
| 0,4 de 2 | Antes | 61 | 3,72 s | 5,27 s |
| | Ahora | 46 | 2,38 s | 4,93 s |

- En la aplicación completa, con cada bloque frenado a propósito a 1,7 s en español y 1,2 s en inglés durante unos 55 s: 5 s de audio saltado (antes, 12 s) y la última frase a los 3,2 s (antes, 4,8 s).
- En otro tramo de la misma consulta, con 0,8 núcleos libres, las palabras que faltan no mejoraron (7 antes, 8 ahora) y cambiaron 11 (antes, ninguna), a cambio de menos retraso (2,84 s a 2,08 s en vivo). No se ha medido en el portátil real.
- Pruebas: `bench/streaming/apuros.mjs` (nueva) y `bench/subtitulos/muchas.mjs`.

## [1.22.0] - 2026-12-22

### Iniciar, Pausar y Finalizar
- «Empezar» y «Detener» se sustituyen por los mandos de una sesión: **Iniciar**; mientras se escucha, **Pausar** y **Finalizar**; en pausa, **Reanudar**. También están en la ventana flotante.
- En pausa no se escucha, no se transcribe y no se guarda nada. La sesión sigue abierta: «Reanudar» es inmediato, continúa en el mismo registro y no vuelve a pedir que se comparta la pantalla. El audio guardado omite las pausas y cada frase conserva su posición en él.
- «Finalizar» cierra el registro y vuelve a la portada, con el texto a un clic («Ver el texto»).

### Una sola barra y una portada que dice el estado
- La barra superior es siempre la misma y reúne qué se guarda (solo el texto, o el texto y el audio; registro nuevo o continuar el último), «Ventana flotante», «Registro» y «Ajustes». Estas opciones ya no están en la portada.
- La portada indica el estado: «Listo para escuchar», «Escuchando», «En pausa» o «Sesión finalizada», y ofrece solo lo que corresponde a cada uno. En la pantalla de preparación, el botón pasa a llamarse «Descargar y continuar».
- **Con la ventana flotante abierta, el texto ya no se repite en la página.** «Registro» muestra las frases terminadas cuando se necesitan, sin el texto en vivo; al pulsarlo de nuevo se vuelve al estado de la sesión.
- Prueba nueva: `bench/subtitulos/sesion.mjs`. No se ha probado en el programa para Windows ni con una ventana siempre visible real.

## [1.21.1] - 2026-12-22

### Información técnica explica los atascos
- Si el equipo se atrasa y se salta audio, Información técnica indica la hora de los últimos atascos, dónde estaba la ventana de Interpreter Pro (delante, detrás de otra u oculta), la carga de los modelos en cada caso y la carga de todo el procesador en ese momento (Chrome 125 o posterior). Sirve para distinguir si otro programa ocupa el procesador o si Windows frena la página cuando no está delante. No cambia el reconocimiento.

## [1.21.0] - 2026-12-22

### El texto ya no se atrasa en los equipos modestos
- Con un historial largo, la página dibujaba todas las frases guardadas (hasta 5 000) y las repasaba con cada palabra nueva. En un portátil de 2 núcleos sin tarjeta gráfica eso le quitaba a los modelos el procesador que necesitan. La página de pruebas no carga el historial, así que allí no se notaba. Ahora se dibujan solo las últimas 150; las anteriores aparecen al subir, al buscar y con Ctrl+A o Ctrl+F. El historial las conserva todas.
- Los indicadores de sonido ya no tienen animaciones continuas, que obligaban a redibujar la página durante toda la llamada.
- Medido en la aplicación real con los modelos reales, 3 000 frases, la traducción activada y un procesador limitado (% de un núcleo del servidor de pruebas):

| | Antes | Ahora |
| --- | --- | --- |
| Página (dibujo y lógica) | 27 % | 5 % |
| Total de la aplicación | 87 % | 48 % |
| Frase definitiva | 2,9 s | 1,0 s |

- **Si aun así el equipo no da abasto**, ya no se acumula: cuando esperan más de 2 segundos de audio, los modelos saltan a lo más reciente. Donde falta audio aparece «…», e Información técnica indica cuántos segundos se saltaron. Con un modelo frenado a propósito, el retraso subía sin parar (12,5 s a los 40 s); ahora se queda entre 3 y 4 s. Solo se aplica cuando Kroko trabaja sin corrección con tarjeta gráfica y sin Live Captions.
- Si la frase se cierra antes de que lleguen sus palabras, se muestran según llegan, sin esperar a la frase definitiva.
- Al pulsar **Detener**, lo que no esté escrito en 3 segundos se descarta.
- Si el equipo va al día, el texto reconocido es idéntico al de la versión anterior (comprobado con los dos audios de prueba).
- Prueba nueva: `bench/subtitulos/muchas.mjs`. No se ha medido todavía en un portátil de 2 núcleos real.

## [1.20.0] - 2026-12-22

### La traducción trata de «usted» también sin tarjeta gráfica
- Firefox Translations y el traductor de Chrome tutean en muchas frases («¿Trajiste tu tarjeta de seguro contigo?»). Ahora la aplicación lo pasa a «usted» («¿Trajo su tarjeta de seguro con usted?») con reglas, sin ningún modelo: menos de 0,1 ms por frase en las pruebas.
- **Teléfonos, números largos y correos:** si la traducción cambia una cifra (Firefox escribió 305-55-0198 por 305-555-0198), se devuelve el dato original. Vale en los dos sentidos.
- Ante la duda, el texto no se toca. En 15 900 frases españolas de noticias y textos web cambia 54, casi todas porque sí tutean.
- Con las 64 frases de la prueba, Firefox pasa de 72,5 a 73,7 puntos y de 9 a 0 frases en «tú». La página de pruebas mide ya la traducción con estos retoques.
- Prueba nueva: `bench/traduccion/usted.mjs`.

## [1.19.0] - 2026-12-22

### Gemma 4 E2B corrige la traducción
- **Gemma 4 E2B** (Apache 2.0) sustituye a Qwen3 4B como modelo predeterminado para corregir la traducción con la tarjeta gráfica. Resultado en un equipo con una tarjeta AMD, dentro del programa para Windows, con 64 frases:

| Traductor | Precisión (chrF) | Datos conservados | Frases en «tú» | Tiempo por frase |
| --- | --- | --- | --- | --- |
| Firefox | 72,5 | 37 de 38 | 9 de 39 | 0,03 s |
| Firefox + Qwen3 4B | 75,0 | 38 de 38 | 1 de 39 | 1,8 s |
| Firefox + Gemma 4 E2B | 78,6 | 38 de 38 | 0 de 39 | 1,0 s |

- **Modelo que la corrige** (Ajustes › Traducción): permite volver a Qwen3 4B.
- Gemma ocupa unos 3,1 GB y se descarga una sola vez. En un equipo que ya estaba preparado no se descarga al abrir la página, sino con la primera frase traducida; mientras tanto se usa la traducción rápida. Qwen3 4B, si estaba descargado, se conserva.
- La página de pruebas mide ahora Gemma de forma predeterminada, también con el traductor de Chrome; Qwen3 4B queda como opción.
- «Borrar todos los datos» borra también los archivos de ONNX Runtime que se guardan junto a Gemma.

## [1.18.0] - 2026-12-22

### El inglés con acento ya no se marca como español
- Una frase dicha en inglés con acento hispano podía salir escrita en inglés pero con la etiqueta ES y en la columna de español («Thank you for calling Ricoma»). Ocurría sobre todo después de una frase en español. El modelo de español entiende bien ese inglés y lo escribe en inglés, a veces con más seguridad que el modelo de inglés, y la aplicación se quedaba con su etiqueta. Ahora se mira en qué idioma está lo que escribió.
- Una frase en inglés marcada como español también se le pedía en español a la corrección con tarjeta gráfica, que entonces la traducía («Gracias por llamar a Ricoma»). Ahora Whisper comprueba si oye inglés antes de escribirla en español.
- Última comprobación en cada frase: un texto claramente en inglés va siempre a inglés, y uno claramente en español, a español. Con un solo idioma elegido en Ajustes no cambia nada.
- Medido con cuatro llamadas reales en inglés (2 900 palabras) y las piezas de Kroko:

| Palabras en inglés marcadas como español | Antes | Ahora |
| --- | --- | --- |
| Llamadas tal como fueron | 92 | 3 |
| Con una frase en español antes de cada frase (caso difícil) | 265 | 28 |

- La precisión del texto queda casi igual (consulta con intérprete 17,8 → 17,6 %, prueba exigente 11,5 → 10,9 %, llamadas en un idioma entre −0,3 y +0,4 puntos). En la llamada en español, las palabras marcadas como inglés pasan de 40 a 46 (casi todas son la grabación en inglés del principio) y en el caso difícil bajan de 120 a 62. La corrección con una tarjeta gráfica real no se ha podido medir: se probó Whisper en el procesador.
- Prueba nueva: `bench/idioma/etiquetas.mjs`.

## [1.17.0] - 2026-12-22

### Registros también con solo texto
- Cada sesión queda en el **Registro**, aunque no se guarde el audio. Los de solo texto muestran la hora de cada frase y, con la traducción activada, también la traducción.
- **Registro nuevo**, junto a «Registrar audio» en la portada (y en Ajustes › Historial › «Al pulsar Empezar»): activado, cada Empezar crea un registro; apagado, el texto continúa en el último. Con audio, cada sesión es siempre un registro nuevo.
- **Nuevo registro**, en la lista mientras se escucha: cierra el actual y sigue en otro sin detener. Una frase dicha antes del corte se queda en el registro anterior.
- Una sesión sin ninguna frase no deja un registro vacío.
- «Limpiar historial» borra el texto y los registros de solo texto. Los que tienen audio se borran uno a uno.
- El borrado automático a los 7, 30, 90 o 365 días vale también para los registros de solo texto.
- Prueba nueva: `bench/subtitulos/registros.mjs`.

## [1.16.0] - 2026-12-22

### Una sola página de pruebas
- `prueba.html` reúne las pruebas de precisión y de traducción y una nueva de rendimiento. Se eligen las partes, se pulsa «Empezar» una vez y sale un solo informe para copiar, descargar o enviar. Hay botón «Detener», y el informe conserva lo que ya se midió. En Ajustes › Opciones avanzadas queda un solo botón, «Abrir las pruebas». La dirección antigua de la prueba de traductores lleva a la página nueva.
- **Rendimiento** (pensada para la Zenbook): mide el mismo audio con varios repartos de hilos entre el modelo de inglés y el de español, y después traduciendo a la vez con Firefox Translations y con el traductor de Chrome si está listo. Si un reparto es claramente mejor (al menos un 10 % menos de carga, más que la variación del propio equipo y sin retrasar el texto), se puede guardar con un botón e Interpreter Pro lo usa desde entonces.
- **Traducción**: compara lo que usa hoy la aplicación (Firefox, Chrome y cada uno con la corrección de Qwen3 4B) y un candidato nuevo opcional, Gemma 4 E2B, todavía sin probar en ningún equipo. A las 48 frases de antes se suman 16 inventadas con dosis, fechas, correos, teléfonos y direcciones. Además de la precisión, cuenta los datos que se conservan y las frases que tutean. Se retiran los modelos que perdieron en las pruebas anteriores.
- Prueba nueva: `bench/pruebas/navegador.mjs`.

### Historial
- El menú de tres puntos desaparece: **Limpiar historial** es un botón a la vista, que pide un segundo clic. Con un registro elegido dice «Borrar registro», y al lado aparece el de descargar su audio.
- El botón «Grabaciones» de la barra se llama ahora **Registro**, y «Grabar el audio», **Registrar audio**. El resto de la aplicación usa las mismas palabras.

## [1.15.0] - 2026-12-22

### Correos, teléfonos y direcciones dictados
- Los datos dictados se escriben en su forma: `kds40@yahoo.com`, `305-555-0198`, `7079 Park Road, apartment 4B, zip code 33125`, `Calle Flores, número 1234`. Funciona en inglés y en español, en el texto en vivo y en el definitivo, y entiende el deletreo («Kilo Delta Sierra», «B as in boy», «V de Victor», «raya baja», «guion bajo»).
- Mientras se dicta un dato, el reconocimiento busca con más cuidado las cifras, las letras y los servicios de correo: antes se perdían sobre todo las cifras repetidas («three three», «cero cero»).
- Una pausa corta entre grupos de cifras ya no parte el dato en dos líneas.
- No se completa nada: si falta una cifra, el teléfono sale sin ella y sin guiones. Un correo dudoso se deja con las palabras oídas. Solo se corrige el nombre de un servicio de correo conocido que salió casi igual («hotmill.com»).
- Con corrección de la tarjeta gráfica: un teléfono escrito en cifras por Whisper y con palabras por Kroko ya cuenta como el mismo texto; antes la versión de Whisper podía descartarse.
- Medido solo con el procesador:

| Prueba | Antes | Ahora |
| --- | --- | --- |
| Datos bien escritos en pantalla (144 dictados sintéticos, sonido de teléfono) | 0 | 84 |
| De ellos, teléfonos (48) | 0 | 32 |
| Direcciones (48) | 0 | 32 |
| Correos (48) | 0 | 20 |
| Con aspecto correcto pero equivocados | 0 | 3 |
| Correo de una llamada real (letras cambiadas aquí) | `KDS for zero at Yahoo.com` | `kds40@yahoo.com` |

- En seis grabaciones de llamadas reales, el error del resto del texto queda igual (diferencias de 0,3 puntos o menos).
- Pruebas nuevas: `bench/dictado/`.

## [1.14.0] - 2026-12-22

### Inglés y español por separado
- Ajustes › Subtítulos › **Inglés y español**, con tres opciones: **Juntos** (como hasta ahora, la predeterminada), **En dos columnas** (el inglés a la izquierda y el español a la derecha) y **En dos ventanas** (una ventana flotante para cada idioma). El texto en vivo aparece también en su columna o ventana.
- Con la traducción activada, cada columna o ventana muestra toda la conversación en su idioma: lo que se dijo en él y la traducción de lo que se dijo en el otro.
- En el navegador solo una de las dos ventanas puede quedar siempre visible, y puede hacer falta un clic para cada una: mientras falta la segunda, la primera muestra los dos idiomas en columnas. Al cerrar la segunda ocurre lo mismo, así que ningún idioma deja de verse.
- La opción aparece con «Inglés y español» elegido como idioma. En ventanas estrechas de la aplicación, las columnas vuelven a una sola lista.
- Prueba nueva: `bench/subtitulos/idiomas.mjs` (17/17).

### Programa 0.10.0 para Windows
- Las dos ventanas flotantes son propias del programa: siempre encima, con transparencia, y se abren una al lado de la otra si caben.

## [1.13.0] - 2026-12-22

### El volumen de las dos voces se iguala solo
- Con «Micrófono y sonido del equipo», si una de las dos fuentes llega más baja, la aplicación la sube (hasta 14 dB) antes de transcribir. Una voz baja junto a otra alta perdía palabras, sobre todo al empezar cada turno. No hay nada que configurar; con una sola fuente el audio no cambia.
- Medido con una llamada real en inglés de 11 minutos, separando las dos voces y bajando la del agente (referencia: Vibe):

| Voz del agente | Error de esa voz, antes | Ahora | Palabras perdidas |
| --- | --- | --- | --- |
| Volumen original | 14,6 % | 13,9 % | 30 → 29 |
| 10 dB más baja | 27,1 % | 14,9 % | 103 → 38 |
| 10 dB más baja y con eco de la otra voz | 27,6 % | 16,2 % | 94 → 36 |

- La otra voz queda igual (alrededor del 11 %).
- Prueba nueva: `bench/volumen/navegador.mjs`.

### Su Live Captions sigue abierta con un solo idioma (programa 0.9.0 para Windows)
- Al pulsar Empezar, el programa cerraba la ventana de Live Captions que la persona tuviera abierta. Ahora, con solo **Inglés** o solo **Español** elegido en Ajustes, abre únicamente la de ese idioma y no cierra la de la persona, que puede seguir usándola en el otro idioma.
- Con «Inglés y español» no cambia: se necesitan las dos, y la de la persona se cierra y vuelve a abrirse al terminar.

## [1.12.1] - 2026-12-21

### La descarga empieza al pulsar «Empezar»
- La pantalla de inicio ya no descarga nada al abrir la página. La primera vez (o si los modelos se borraron) muestra el equipo comprobado, qué se descargará y cuánto ocupa, los primeros pasos y el programa para Windows, y espera a que se pulse **«Empezar»**. Al pulsarlo, descarga los modelos con su progreso y, cuando el reconocimiento de voz está listo, se cierra sola.
- Con los modelos ya en el equipo, se cargan del disco al abrir la página, como antes.
- Prueba: `bench/inicio/pantalla.mjs` 17/17.

## [1.12.0] - 2026-12-21

Revisión completa del código: página web, base de datos y programa para Windows.

### Funciona de verdad sin conexión
- Hasta ahora los modelos quedaban guardados en el equipo, pero la propia página no: sin internet no se abría. Ahora se guarda una copia de la página, de la ayuda y de las bibliotecas que usa. Con conexión se usa siempre la versión más reciente.

### Se recupera sola
- Si el proceso del reconocimiento de voz se cerraba a mitad de la escucha, los subtítulos dejaban de aparecer sin ningún aviso. Ahora se vuelve a cargar solo, sigue escribiendo y lo explica.
- Los reinicios automáticos ya no se limitan a uno por visita: pueden repetirse cada 10 minutos.
- Si se desconecta el micrófono, la escucha continúa sola con el predeterminado de Windows.
- Si el sistema suspende el audio (reposo del equipo, una llamada en el teléfono), se reanuda solo.
- La corrección de la traducción con la tarjeta gráfica se vuelve a cargar si falla tres veces seguidas o deja de responder.

### Errores corregidos
- Desactivar la corrección con la tarjeta gráfica mientras cargaba y activarla de nuevo la dejaba «cargando» para siempre.
- Con la grabación activada, pulsar Detener y Empezar enseguida podía apagar el audio de la sesión nueva.
- Al reiniciar la escucha, la última frase podía quedarse atenuada, sin versión definitiva.
- Una línea en vivo seleccionada justo al terminar la frase se quedaba repetida en pantalla.
- La última frase podía perderse al cerrar la página enseguida, y el historial podía pasar de su máximo de 5000 frases.
- La pantalla de inicio marcaba el traductor como «Listo» aunque su descarga hubiera fallado.
- Un aviso podía desaparecer solo porque la traducción volvía a funcionar, aunque tratara de otra cosa.
- Un informe técnico rechazado por el servidor bloqueaba el envío de los siguientes.
- Un fallo de memoria de la tarjeta gráfica hacía descargar otra vez 1,3 GB del modelo.
- «Borrar todos los datos» no borraba los modelos de la prueba de traductores.
- Si el audio de una grabación no se puede guardar (disco lleno), ahora se avisa, con su tema en la ayuda.
- Programa 0.8.3 para Windows: al abrir de nuevo la ventana flotante, el cierre de la anterior podía acoplar la nueva.

### Más ligero
- Al desactivar la traducción se liberan su memoria y la de la tarjeta gráfica (unos 2,8 GB con Qwen3 4B).
- En equipos lentos, el texto atrasado sale de forma continua, bloque a bloque, en lugar de todo junto.
- El historial se guarda como mucho una vez cada 1,5 s en lugar de tras cada cambio.
- Se retiró código sin uso, y la prueba de precisión comparte ahora con la aplicación las reglas de comparación de textos (`js/phrase-text.js`) en lugar de una copia.

- Pruebas nuevas: `bench/depuracion/navegador.mjs` 11/11 y `bench/depuracion/sin-conexion.mjs` 10/10. Repetidas: orden 19/19, ajustes 21/21, traducción 15/15 y 13/13, motor 8/8, avisos 23/23, inicio 17/17, tramos 5/5; precisión de la prueba estándar sin cambios (3,6 % de error).

## [1.11.0] - 2026-12-21

### Ajustes reordenados
- Las secciones siguen ahora el orden de uso: **Audio, Transcripción, Traducción, Subtítulos, Historial** y, plegado al final, Privacidad, Versión y Opciones avanzadas.
- Nueva sección **Transcripción**: el idioma, «Mostrar el texto mientras se habla», el texto en vivo de Windows (en el programa) y la corrección con la tarjeta gráfica.
- **Subtítulos** empieza por dónde mostrarlos (esta ventana o ventana flotante), sigue con la vista previa, el tamaño de letra y los colores. El tipo de letra, el grosor, el espacio entre líneas, la opacidad, la etiqueta de idioma y la hora quedan en «Más opciones de aspecto», plegado.
- El tamaño de la traducción pasa a la sección Traducción. Textos de las explicaciones («i») mucho más breves.

### Corrección con la tarjeta gráfica, a elección
- Nuevo interruptor **«Corregir cada frase con la tarjeta gráfica»** (Ajustes › Transcripción), igual que el de la traducción: activado, Whisper corrige cada frase cuando hay una tarjeta gráfica compatible; desactivado, todo funciona solo en el procesador con Kroko y la tarjeta gráfica queda libre. Se recuerda y se aplica al pulsar Empezar.
- Los dos interruptores de la tarjeta gráfica (transcripción y traducción) se ven siempre en el ordenador; sin una tarjeta compatible aparecen desactivados y dicen por qué.

### Ayuda más simple
- La página de ayuda muestra solo la lista de temas; cada uno se abre con un clic, con lo esencial a la vista y los detalles técnicos en «Más detalles». Tiene un buscador, y los avisos de la aplicación siguen abriendo directamente su tema.
- Nuevos temas: «Qué audio escucha y cómo elegirlo» y «Corrección con la tarjeta gráfica».

- Pruebas: `bench/subtitulos/orden.mjs` 19/19, `bench/subtitulos/ajustes.mjs` 21/21, `bench/traduccion/navegador.mjs` 15/15, `bench/traduccion/correccion.mjs` 13/13, `bench/motor/navegador.mjs` 8/8, `bench/avisos/navegador.mjs` 23/23, `bench/inicio/pantalla.mjs` 17/17.

## [1.10.0] - 2026-12-21

### Pantalla de inicio y primeros pasos
- Al abrir la aplicación aparece una **pantalla de inicio** con el progreso de la preparación, para que el inicio nunca parezca detenido: comprueba el equipo (procesador y tarjeta gráfica) y descarga, o carga del disco, los modelos que ese equipo va a usar, cada uno con su barra, los megabytes y el porcentaje total.
  - Imprescindible: el reconocimiento de voz en inglés y español (Kroko, unos 225 MB; Moonshine en teléfonos). Queda cargado, así que «Empezar» responde al momento.
  - Opcionales, en segundo plano: la corrección de alta precisión con la tarjeta gráfica (Whisper large-v3-turbo) y, con la traducción activada, el traductor y su corrección (Qwen3 4B). Si se continúa antes de que terminen, su progreso sigue en la portada y se usan en cuanto están listos; «Empezar» ya no descarga Whisper por segunda vez.
  - Si la descarga se interrumpe: «Reintentar» continúa donde quedó, o «Continuar» para intentarlo al pulsar Empezar.
  - La primera vez espera al botón «Empezar a usar Interpreter Pro»; las siguientes se cierra sola en cuanto todo está listo.
- **Primeros pasos** con dibujos, como las guías de VB-Cable y de compartir la pantalla: qué escuchar, Empezar, leer y copiar el texto, ventana flotante y programa para Windows. Se muestran abiertos la primera vez y siempre desde «Instrucciones», en el pie de la portada.
- **Programa para Windows:** en Windows, la pantalla de inicio y el pie de la portada ofrecen la descarga directa del ZIP (unos 65 MB) y los pasos para usarlo. No aparece dentro del propio programa ni en teléfonos.

### Informes de las pruebas por correo
- La prueba de precisión y la prueba de traductores tienen «Enviar por correo» y «Abrir en Gmail»: abren un correo para pol.d.kent@gmail.com con el informe, lo descargan como archivo para adjuntarlo y lo copian al portapapeles.

- Prueba: `bench/inicio/pantalla.mjs` 17/17.

## [1.9.0] - 2026-12-21

### Ajustes detallados de los subtítulos
- Ajustes › Subtítulos tiene ahora una **vista previa** que muestra al instante cómo se verán los subtítulos, con la traducción si está activada.
- **Letra:** tamaño exacto (de 14 a 80 px, además de los cuatro tamaños rápidos), tipo de letra (Predeterminada, Muy legible, Con serifa, De ancho fijo), grosor (Normal o Negrita) y espacio entre líneas.
- **Colores y fondo:** además de las tres combinaciones, «Personalizados» permite elegir el color del texto y el del fondo; la opacidad del fondo es ajustable.
- **Contenido:** el texto mientras se habla, la etiqueta de idioma y la hora de cada frase pasan de Avanzadas a esta sección; con la traducción activada, también el tamaño de la traducción respecto del original.
- **Ventana:** dónde mostrarlos, estilo y transparencia de la ventana flotante, como antes.
- Botón «Restablecer el aspecto predeterminado» (no toca el audio, el idioma ni la traducción).
- Prueba: `bench/subtitulos/ajustes.mjs` 21/21.

## [1.8.0] - 2026-12-21

### Traducción más precisa: Chrome y corrección con la tarjeta gráfica
- **Traducción rápida**, al instante: en Chrome se usa su traductor integrado cuando está descargado (prueba de traductores: 70,9 frente a 69,2 de Firefox Translations). En el programa para Windows, donde ese traductor no existe, y en otros navegadores sigue Firefox Translations. Ajustes › Traducción › «Traductor»: Automático, Firefox Translations o Traductor de Chrome. Chrome solo deja descargar su traductor tras un clic: botón «Descargar el traductor de Chrome».
- **Corrección con la tarjeta gráfica** (Qwen3 4B, Apache 2.0), unos 2 s después de cada frase, como Whisper corrige el texto en vivo. En inglés → español revisa la traducción rápida y trata de «usted»; en español → inglés traduce directamente con las dos frases anteriores como contexto. Obtuvo 73,5 en la prueba de traductores, igual en Chrome y en el programa para Windows (RX 9070). Se activa sola en equipos con tarjeta gráfica compatible (WebGPU con fp16) y se puede desactivar en Ajustes › Traducción. Descarga unos 2,8 GB la primera vez.
- Si una corrección no parece una traducción, se queda la rápida. Las frases de hace más de 45 s o en exceso (más de 4 en cola) no se corrigen. Si el modelo no carga, se sigue con la traducción rápida.
- «Borrar todos los datos» también borra el modelo Qwen3 4B.
- Pruebas: `bench/traduccion/correccion.mjs` 13/13 (Chrome, WebGPU y Qwen simulados) y `bench/traduccion/navegador.mjs` 15/15.

## [1.7.1] - 2026-12-21

### Prueba de traductores en Ajustes
- Ajustes › Avanzadas tiene el botón «Abrir la prueba de traductores», que también funciona dentro del programa para Windows. Así se puede comparar el programa con el navegador.
- La prueba compara Firefox Translations, el traductor integrado de Chrome y modelos libres que corrigen la traducción con la tarjeta gráfica. Hasta ahora, el mejor es Qwen3 4B en modo mixto: 73,5, frente a 70,9 de Chrome y 69,2 de Firefox, en una RX 9070.

## [1.7.0] - 2026-12-21

### Traducción libre y sin conexión
- **La traducción de cada frase ya no usa DeepL**: ahora se hace en el propio equipo, sin internet y sin enviar nada fuera, con Firefox Translations, el traductor libre de Mozilla (motor Bergamot y los modelos inglés ↔ español «base-memory» que usa Firefox hoy; licencia MPL-2.0). La opción de DeepL queda oculta.
- Rápida en cualquier equipo: unos 33 ms por frase en la CPU (medido con 120 frases de la consulta médica con intérprete), así que la traducción aparece prácticamente a la vez que la frase. La primera vez se descarga el traductor (unos 50 MB) y queda guardado; el avance se ve en Ajustes › Traducción.
- Se mantienen los tres diseños (debajo, en dos columnas o solo la traducción), la actualización cuando Whisper corrige la frase y la copia y descarga con la traducción.
- Si el traductor no carga, el aviso lleva su solución y la aplicación lo vuelve a preparar sola con la frase siguiente.
- Calidad publicada por Mozilla (COMET, Flores): inglés → español 85,3 y español → inglés 85,7, frente a 86,7 y 87,1 de Google Translate.
- Los modelos se copian al repositorio con `.github/workflows/modelos-traduccion.yml` desde el mismo servicio del que los descarga Firefox. Prueba: `bench/traduccion/navegador.mjs` 15/15.

## [1.6.1] - 2026-12-21

### Informes técnicos: nuevo destino
- Los informes técnicos opcionales (Ajustes › Privacidad y datos) se envían al proyecto de Supabase «PolKent Projects», donde también está el puente de la traducción con DeepL. El proyecto anterior estaba pausado y los informes no llegaban. Lo que se envía no cambia.

## [1.6.0] - 2026-12-21

### Traducción de cada frase con DeepL
- **Nuevo ajuste «Traducción»**: con «Traducir cada frase con DeepL» activado, cada frase en inglés se traduce al español y cada frase en español al inglés en cuanto termina. Se usa la clave de la API de DeepL de la propia persona (el plan gratuito permite 500.000 caracteres al mes, unas 9 horas de conversación), que se guarda solo en este equipo. Necesita conexión a internet; el audio nunca sale del equipo.
- **Tres formas de verla**, a elegir en Ajustes: debajo de cada frase (más pequeña, con una barra del color del idioma), en dos columnas (original y traducción) o solo la traducción, en grande, con el original en pequeño. En ventanas estrechas, las dos columnas pasan a mostrarse una debajo de otra. La traducción se puede seleccionar y copiar como el resto del texto.
- Mientras llega la traducción se ve una franja que se ilumina. Si la frase se corrige después (Whisper), se traduce de nuevo solo si el texto cambió, y mientras tanto la traducción anterior queda atenuada, sin parpadeos. La línea en vivo no se traduce.
- Calidad: se envían a DeepL las frases anteriores como contexto (DeepL no las cobra), el idioma de origen ya detectado y el modelo de mayor calidad disponible. Español de Latinoamérica (predeterminado) o de España.
- «Comprobar la clave» muestra los caracteres usados este mes. Los avisos (clave rechazada, caracteres agotados, sin conexión) llevan su solución y la aplicación se recupera sola cuando puede. Nueva sección en la ayuda: cómo obtener una clave gratuita.
- «Copiar texto» y «Descargar texto» incluyen la traducción debajo de cada frase cuando la traducción está activada.
- DeepL no acepta llamadas directas desde un navegador, así que la página usa un pequeño puente (`supabase/functions/deepl`, en el proyecto de Supabase «PolKent Projects») que reenvía cada frase con la clave de la persona y no guarda nada.
- Prueba: `bench/traduccion/navegador.mjs` (DeepL simulado) 17/17.

## [1.5.1] - 2026-12-21

### Live Captions de la persona: se vuelve a abrir
- Si tenía Live Captions abierto, el programa para Windows 11 lo cierra al pulsar Empezar (las dos Live Captions ocultas no pueden abrirse junto a él) y ahora se lo vuelve a abrir, con su idioma, cuando cierra las ocultas: al salir del programa, dos minutos después de Detener o si no se pudieron abrir. Antes quedaba cerrado. Una Live Captions oculta que quedó de una vez anterior no cuenta como suya.
- Al pulsar Detener, el último trozo de audio solo se transcribe si tiene tanta voz como una frase normal: un golpe o el clic del ratón ya no aparecen como frase.

### Simulación del modo de Windows 11
- El idioma de nuestro motor se simula con su retraso real (lo dicho hasta hace 1,3 s) y la frase final con todas sus palabras, también las del otro idioma. Las cifras de la simulación cambian un poco (exigente: idioma correcto en vivo 88,1 → 90,1 % del tiempo); la aplicación no cambia.

### Programa para Windows 0.8.2
- Vuelve a abrir la Live Captions de la persona, como se explica arriba.

## [1.5.0] - 2026-12-21

### Motor nuevo con tarjeta gráfica: el texto final es el de Whisper y la corrección ya no se apaga sola
- **El texto final de cada frase es el de Whisper large-v3-turbo.** Antes, Kroko hacía de juez: la versión de Whisper solo valía si coincidía al menos en una cuarta parte de las palabras con la de Kroko, que se equivoca en una de cada cinco palabras, así que se descartaban correcciones buenas justo donde más falta hacían. Ahora Whisper es la versión final y Kroko solo queda en una frase concreta cuando Whisper no aporta nada válido: no escribió nada, es un ruido (menos de 3 palabras donde Kroko no oyó nada), omitió la parte del otro idioma en una conversación bilingüe, escribió la frase en el otro idioma (una traducción) o no comparte casi ninguna palabra con Kroko (texto sin sentido). Esa decisión vale solo para esa frase.
- **La corrección no se desactiva sola durante la sesión.** Antes podía apagarse por cuatro vías y la precisión se quedaba en la de Kroko hasta el final: tres retrasos seguidos de la tarjeta gráfica, «no coincide con lo que se oye» dos veces, un error al iniciar repetido, o el proceso del modelo bloqueado o cerrado sin que la aplicación lo notara (la información técnica seguía diciendo «corrección con Whisper», pero no llegaba ninguna). Ahora:
  - si las correcciones se retrasan, pasa a corrección diferida (la frase de Kroko se ve al momento y Whisper la corrige en su sitio) y vuelve a la normal cuando se recupera;
  - todas las frases van a Whisper; solo si se acumulan más de 45 s de audio esperando, las más antiguas se quedan con Kroko;
  - si el modelo da errores seguidos, deja de responder 20 s o su proceso se cierra, se vuelve a cargar solo desde la copia guardada en el equipo, sin descargar nada (hasta 5 veces por sesión);
  - un error al iniciar se reintenta solo hasta tres veces.
- **Información técnica**: muestra en cuántas frases el texto final es de Whisper («texto final de Whisper en 42 de 45 frases») y cuántas se quedaron sin corregir por falta de tiempo. El informe técnico opcional lo incluye.
- Precisión medida con las cinco llamadas reales (llamada de 70 s, español 13 min, inglés 3 min, inglés con acento, consulta médica con intérprete) y Whisper large-v3-turbo: solo Kroko 19,3 %, solo Whisper 18,4 %, regla anterior 15,4 % (cuando no se desactivaba), **regla nueva 15,2 %**. Llamada de 70 s 7,9 → 6,7 %; inglés con acento 25,8 → 23,9 %; inglés 3 min 11,3 → 10,9 %; español 14,2 → 14,7 %; consulta con intérprete 14,2 → 14,3 %. La mayor diferencia en uso real es que la corrección sigue funcionando toda la sesión. Reproducir: `bench/streaming/final-whisper.mjs`.

### Los modelos se descargan una sola vez
- Comprobado: el modelo de Whisper (1,3 GB) ya quedaba guardado en el equipo después de la primera descarga. Lo que se veía al pulsar Empezar era la lectura del modelo desde el disco, que mostraba el mismo mensaje que la descarga («descargando… solo la primera vez»); además, cuando la corrección se apagaba, el modelo se descartaba y se volvía a leer entero en el siguiente Empezar.
- Ahora, antes de cargar el modelo, la aplicación comprueba qué archivos ya están guardados: si lo están, dice «cargando el modelo guardado en este equipo (no se descarga de nuevo)»; si falta alguno, «descargando (solo la primera vez)».
- Al terminar la primera descarga, comprueba que el navegador guardó el modelo. Si no pudo (poco espacio en el disco o navegación privada), lo avisa, porque se descargaría en cada sesión, y pide al navegador almacenamiento permanente.
- Si la copia guardada está dañada (por ejemplo, el equipo se apagó mientras se guardaba), se borra y se descarga de nuevo una sola vez, sin intervención.
- Detener y Empezar no vuelve a cargar el modelo: sigue cargado en la tarjeta gráfica mientras la página esté abierta.

### Prueba de precisión
- El bloque «CON tarjeta gráfica» usa la regla nueva y muestra también el resultado con la regla anterior, para comparar en cada equipo.

## [1.4.7] - 2026-12-16

### Arreglos de la revisión de código
- **Altavoces de Windows**: cambiar de salida de audio mientras se escucha ya no se ignora; empezar y detener se hacen en el orden en que se piden, y tras detener no llega audio suelto ni un aviso de «escuchando» tardío. Si se cierra la captura mientras se abría, la apertura termina enseguida en vez de esperar 8 s.
- **Modo de Windows 11 (Live Captions)**: si Live Captions vuelve a escribir el final de la frase anterior con un guion o un signo delante, también se quita del texto en vivo; y se quitan las palabras repetidas por su contenido, no por cuántas eran.
- **Historial**: «Ayer» es correcto también el día del cambio de hora; con una búsqueda activa, un día nuevo sin coincidencias no aparece vacío; una frase en el borde entre dos grabaciones seguidas se enlaza con la grabación correcta; el resaltado de la frase que suena se mantiene al llegar frases nuevas.
- **Prueba de precisión**: no se puede cambiar de prueba mientras se mide; la corrección se puntúa con el texto de la medición en curso; Live Captions se espera de nuevo si se había cerrado; el error global cuenta lo que escribió la Live Captions de un idioma sin texto correcto; las palabras de Kroko separadas solo por un espacio ya no se unen.

### Programa para Windows 0.8.1
- La ventana flotante de subtítulos no se queda vacía si falla al abrirse.
- Los enlaces solo abren páginas web (http y https) en el navegador.
- Si una actualización falla a medias, los archivos nuevos vuelven a la carpeta descargada en vez de borrarse.
- Al cerrar el programa mientras se abrían las Live Captions ocultas, también se cierran; si la apertura falla, se devuelve el idioma de Live Captions de la persona; al cerrar una Live Captions se comprueba que ese proceso sigue siendo Live Captions.
- Se libera el dispositivo de audio al detener la captura de los altavoces.

## [1.4.6] - 2026-12-16

### Cambios de idioma sin pausa: la palabra del borde va a su línea
- En los cambios de idioma sin pausa, la palabra que quedaba junto al corte acababa en la línea del otro idioma o repetida («…have a seat on the» + «[ES] bed. Señor Ramírez»; «[ES] a todos. Thank» + «[EN] Thank you»). Ahora, si la palabra del borde en el lado español es la misma que escribió el modelo de inglés junto al corte, se queda en la línea inglesa. Prueba exigente sin música: español 13,1 → 11,9 %; consulta médica con intérprete: inglés 20,9 → 20,4 %, español 25,7 → 25,2 %; las llamadas en un solo idioma, sin cambios.

### Prueba de precisión: informes más fiables
- **Música de fondo con su propio audio**: el informe avisa de que la música se mezcló también con su audio (si la canción tiene letra, los dos motores la transcriben y esas palabras cuentan como errores), y la página lo advierte al cargar el audio.
- **Corrección con la tarjeta gráfica**: la prueba reproduce ahora lo que hace la aplicación cuando Whisper no coincide con Kroko (deja de usarlo unos minutos y vuelve a probar a los 3 minutos; solo si vuelve a fallar lo desactiva hasta el final), y el informe muestra además el error que se obtendría sin esa regla.
- **Ruta del audio**: el volumen de cada salida se muestra en porcentaje (100 % = al máximo) y se avisa si Interpreter Pro escucha una salida distinta de la predeterminada que oye Live Captions.
- El informe distingue Windows 10 de Windows 11 en Chrome y Edge.

## [1.4.5] - 2026-12-16

### Ruta del audio: dónde suena la llamada y qué oye Live Captions
- **El informe de la prueba de precisión incluye la «Ruta del audio»**: qué se eligió en Ajustes (qué escuchar, micrófono, sonido del equipo), las salidas y los micrófonos de Windows con cuáles son los predeterminados (multimedia y comunicaciones), el volumen con el que sonaba cada salida durante la prueba, qué oye Live Captions (su ajuste de sonido del equipo y micrófono) y los dispositivos virtuales detectados (VB-Cable, VoiceMeeter, NoiseClear). Una casilla nueva, «Cómo llegan las llamadas», añade al informe lo que usted escriba (por ejemplo, «llamadas de Zendesk en los auriculares»).
- **Información técnica › «Comprobar la ruta del audio»**: la misma información durante una llamada real. Si suena audio en una salida que no es la predeterminada de Windows, avisa con un botón para usarla como predeterminada.
- **Live Captions no oye la llamada porque suena en otra salida: se corrige sola.** Live Captions solo escucha la salida predeterminada de Windows. Si la aplicación de llamadas envía el sonido a unos auriculares que no son la salida predeterminada, ahora Interpreter Pro lo detecta, hace de esos auriculares la salida predeterminada (como al elegirlos en la configuración de sonido de Windows) y vuelve a abrir Live Captions. El aviso tiene un botón para volver a la salida anterior. Necesita el programa para Windows 0.8, que se actualiza solo.

### Programa para Windows 0.8
- Mensajes nuevos `audio-info` (dispositivos, predeterminados, pico de volumen de cada salida y modo de Live Captions) y `audio-default` (hacer de una salida la predeterminada de Windows).

## [1.4.4] - 2026-12-16

### Información técnica a la vista
- **La información técnica se muestra debajo de los subtítulos**, sin abrir los Ajustes: el motor en uso, el estado de la corrección con la tarjeta gráfica (incluida la descarga del modelo), el texto en vivo de Live Captions en el programa para Windows 11 y el tiempo de la última frase. Se actualiza sola.
- Se oculta con ✕ y se vuelve a mostrar en Ajustes › Opciones avanzadas › Información técnica («Mostrar la información técnica debajo de los subtítulos»). Está activada de forma predeterminada.

## [1.4.3] - 2026-12-16

### Textos más claros en Ajustes
- **«Qué escuchar» dice ahora «Micrófono y sonido del equipo»** en lugar de «Los dos». En el panel lateral y en pantallas estrechas, las tres opciones se muestran una debajo de otra para que se lean completas.
- **Estilo de la ventana flotante**: «Discreta» y «Con barra de controles» (antes «Solo el texto», que se confundía con la opción del Historial, y «Con barra»).
- «Borrar el historial» y «Borrar la grabación», con artículo, como el resto de la aplicación.

## [1.4.2] - 2026-12-16

### Texto en vivo de Live Captions en el idioma correcto
- En el programa para Windows 11, **cada parte de la frase en curso se muestra con la Live Captions de su idioma**. Antes, toda la frase en vivo se mostraba con la instancia del último idioma que oía Interpreter Pro; en un cambio de turno sin pausa, la parte anterior salía con la otra instancia, que escribe sin sentido lo que oye en el otro idioma (la Live Captions en español escribiendo inglés: 51,9 % de error en la prueba exigente). Ahora se usan los tramos por idioma que ya ve Kroko, situados en el tiempo de Live Captions. Lo mismo para la línea provisional de cada frase hasta que llega su versión definitiva.
- Medido con la simulación de `bench/lc-hybrid/sim.mjs` (prueba exigente): palabras mostradas con la instancia de su idioma, en vivo 72,9 → 98,9 %; en la línea provisional 69,7 → 99,3 %. La prueba estándar ya estaba en 99 %. Las cifras reales dependen de lo que escriba cada Live Captions en Windows.
- Las últimas palabras de un turno nuevo (antes de que Kroko lo detecte, ~1,3 s) siguen saliendo con la instancia anterior unos instantes.

## [1.4.1] - 2026-12-16

### Menos errores en los cambios de idioma (consulta con intérprete)
- **Corrección por tramos con la tarjeta gráfica**: Whisper large-v3-turbo escribe cada frase en un solo idioma, así que en una frase con inglés y español (el paciente responde justo cuando termina la intérprete) omitía o traducía la parte del otro idioma y la corrección se descartaba entera: esas frases, justo las más difíciles, se quedaban con el texto de Kroko. Ahora, cuando Kroko ve un cambio de idioma dentro de la frase, el audio se corta en ese punto (adelantado 0,25 s, lo que tarda Kroko en escribir cada palabra) y Whisper transcribe cada tramo con su idioma. Cada tramo de Whisper sustituye al mismo tramo de Kroko solo si coincide con él y no es más corto. La prueba de precisión (`prueba.html`) hace lo mismo.
- **Las primeras palabras de un turno en español ya no se pierden al final de la frase anterior**: si el modelo de inglés se calla al final de la frase y el de español escribe una o dos palabras («…or your back? ¿Cuándo empezó»), esas palabras forman su propio tramo en español. Antes, con menos de 3 palabras, conservaban el idioma anterior y se perdían. (En el sentido contrario no se aplica: en una llamada solo en español, el modelo de inglés escribe palabras sueltas y empeoraba.)
- Medido con la frase final (error por palabra, mismo evaluador; Whisper int8 en la CPU del servidor de pruebas):

| Audio | Kroko (sin tarjeta gráfica) | Con tarjeta gráfica, v1.4.0 | Con tarjeta gráfica, v1.4.1 |
| --- | --- | --- | --- |
| Prueba exigente (3 min) | 11,6 → 11,5 % | 8,7 % (inglés 8,0 / español 9,5) | **8,0 %** (7,1 / 9,2) |
| Consulta médica real con intérprete (11 min) | 17,8 → 17,8 % | 15,6 % (13,8 / 17,9) | **14,1 %** (11,3 / 17,7) |
| Cuatro llamadas en un solo idioma | sin cambios (inglés con acento 30,9 → 30,7 %) | — | — |

- El español de la consulta real apenas cambia: sus errores no están en los cortes de idioma, sino en lo que Whisper y Kroko entienden del español con esa calidad de audio.

## [1.4.0] - 2026-12-15

### Pantallas más limpias y ordenadas
- **Un solo estilo en toda la aplicación**: la portada, los subtítulos, los Ajustes y las guías comparten ahora los mismos colores oscuros, los mismos iconos y tres tipos de botón (principal, secundario y de herramienta). Antes la portada era oscura y el resto, claro u oscuro según Windows.
- **Ajustes en una sola columna, por secciones**: Audio, Idioma, Subtítulos e Historial, con interruptores y opciones de un clic. Las explicaciones largas ya no se muestran siempre: aparecen al pulsar el botón «i» de cada sección. Privacidad y datos, Versión y actualizaciones y Opciones avanzadas quedan plegados al final. Es igual en la ventana completa y en el panel lateral.
- **Historial más claro**: «Automático» y «Manual con grabación» pasan a llamarse «Solo el texto» y «El texto y el audio», igual que «Grabar el audio» de la portada.
- **Portada más despejada**: solo el botón Empezar, dónde ver los subtítulos, «Grabar el audio» y lo que se va a escuchar. «Cómo funciona» queda plegado y el pie tiene solo cuatro enlaces («Buscar actualizaciones» está en Ajustes › Versión y actualizaciones).
- **Barra del texto más sencilla**: buscar, «Copiar texto» y descargar a la vista; «Descargar el audio» y «Borrar» pasan al menú «⋯». Se quita el botón «Traducción · próximamente», que no hacía nada.
- La guía «¿Qué desea subtitular?» usa iconos dibujados en lugar de emojis.

## [1.3.3] - 2026-12-15

### Los silencios no son un fallo
- **Información técnica ya no confunde un silencio con un problema de Live Captions**: mientras nadie habla, dice «Live Captions listas. Esperando a que alguien hable». Solo avisa de que Live Captions no escribe cuando Interpreter Pro sí oyó hablar después de lo último que escribió Live Captions (con 3 s de margen).
- **La corrección automática de Live Captions cuenta solo las frases dichas después de lo último que escribió**, y necesita al menos 4 frases en 12 s sin respuesta de Live Captions. Antes las frases se acumulaban desde el principio de la sesión, de modo que, tras una pausa larga, la primera frase nueva podía tomarse por «Live Captions no oye».
- Comprobado con un audio con 35 s de silencio en medio: ninguna falsa alarma.

## [1.3.2] - 2026-12-15

### La tarjeta gráfica vuelve a corregir aunque tarde varios segundos
- **Corrección diferida**: si la tarjeta gráfica tarda entre 1,5 y 8 s en revisar la frase de prueba, ya no se descarta. Kroko muestra cada frase al momento y Whisper large-v3-turbo la corrige en su sitio unos segundos después; las frases muy cortas (menos de 1,2 s) se quedan con Kroko para no llenar la cola. Si las correcciones reales llegan pronto, pasa sola a la corrección normal. Solo por encima de 8 s (por ejemplo, una gráfica integrada antigua) se usa únicamente Kroko. En el programa para Windows, la Radeon RX 9070 tardaba 4,0-4,1 s y se quedaba sin corrección.
- Los resultados «tarjeta gráfica lenta» guardados por la v1.3.0 por debajo de 8 s se ignoran: la corrección vuelve al pulsar Empezar.
- **Menos trabajo para la tarjeta gráfica**: cuando Kroko ya sabe el idioma de la frase (casi siempre), Whisper no lo vuelve a detectar; esa detección se descartaba igualmente y costaba una pasada más del modelo.
- **Desglose de la prueba de velocidad** en Ajustes › Opciones avanzadas › Información técnica (preparación del audio, codificador y texto), junto con la tarjeta gráfica que usa el navegador y si admite fp16. Sirve para saber por qué el programa para Windows tarda 4 s donde Chrome tardaba 0,9 s.

### De dónde sale el texto en vivo
- En el programa para Windows 11, **Información técnica dice si el texto en vivo lo escriben las dos Live Captions o Interpreter Pro, y por qué** (abriéndose, no se pudieron abrir, abiertas pero sin escribir desde hace X s, desactivado en Opciones avanzadas…). La línea de estado añade «· texto en vivo de Live Captions» mientras están listas.

## [1.3.1] - 2026-12-15

### Corregido: los nombres de los micrófonos
- **La lista «Micrófono» de Ajustes muestra ahora los nombres de Windows**, como ya lo hacía «Sonido del equipo». El navegador solo da los nombres de los micrófonos después de usar el micrófono una vez; las salidas de audio, en cambio, las nombra el programa para Windows, por eso una lista salía con nombres y la otra con «Entrada de audio 1». Ahora, dentro del programa para Windows (que ya tiene el permiso) y en el navegador cuando el permiso ya se concedió antes, la aplicación pide los nombres sola al abrirse, sin ninguna ventana. Si el navegador aún no tiene el permiso, el botón «Mostrar los nombres de los dispositivos» aparece también con «Micrófono y sonido del equipo» (antes solo con «Micrófono»).

## [1.3.0] - 2026-12-15

### Avisos que se solucionan solos
- **Cada aviso explica qué hizo ya la aplicación para resolver el problema** y lleva un enlace «Cómo solucionarlo» a la nueva página [Ayuda y soluciones](https://poldkent.github.io/Interpreter-Pro/ayuda.html), con lo que hace la aplicación sola y los pasos por si se repite. Cuando hay una solución inmediata, el aviso trae además su botón («Volver a probar la tarjeta gráfica», «Volver a abrir Live Captions», «Detener la otra pestaña», «Reintentar la descarga», «Abrir la ventana flotante», «Volver a empezar la escucha»).
- **Live Captions oye ahora el micrófono sola** (programa para Windows 0.7): al pulsar Empezar, el programa configura Live Captions para que oiga lo mismo que Interpreter Pro (sonido del equipo, micrófono o los dos; también el micrófono cuando la llamada entra por VB-Cable). Si aun así Live Captions no escribe nada, activa «Incluir audio del micrófono» y el sonido del equipo, la vuelve a abrir y lo recuerda. En Windows 11 25H2/26H2 recientes usa el ajuste `AudioCaptureMode` de Live Captions; en compilaciones anteriores marca la casilla «Incluir audio del micrófono» de sus Preferencias. Al cerrar, Live Captions vuelve a oír lo que la persona tenía configurado.
- **Si Live Captions no se abre, se vuelve a intentar sola** una vez antes de avisar.
- **El falso aviso «la tarjeta gráfica no es lo bastante rápida»**: la prueba de velocidad medía también la compilación de una parte del modelo (la detección de idioma), que no se calentaba antes, y una sola prueba lenta descartaba la tarjeta gráfica 30 días. Ahora se calientan los dos caminos del modelo, la prueba se hace dos veces (vale la más rápida) y, si sale lenta, se repite sola a los 8 y a los 30 segundos: basta con una rápida. Solo con tres pruebas lentas y la ventana a la vista se recuerda, y durante 7 días (30 si es cinco veces más lenta que el límite).
- **La tarjeta gráfica ya no se desactiva por un atasco pasajero**: si en plena sesión tarda demasiado (por ejemplo, otro programa la ocupa), la corrección se pausa un minuto y se reanuda sola, sin recordarlo; las medidas con la ventana oculta no cuentan. Si la corrección deja de coincidir con lo que se oye, se aparta 3 minutos y se vuelve a probar.
- **El programa para Windows mantiene la prioridad de la aplicación** con su ventana minimizada o tapada por la llamada (antes, el motor de Edge la ponía en segundo plano y el reconocimiento y la corrección con la tarjeta gráfica se retrasaban).
- **Altavoces de Windows**: si se escucha «la salida predeterminada» y esta cambia (por ejemplo, al conectar unos auriculares), el programa pasa a la nueva sin cortar la sesión; si la salida deja de funcionar, la vuelve a abrir sola tres veces y, si no puede, la página vuelve a empezar la escucha una vez.
- **Error del reconocimiento**: la escucha vuelve a empezar sola una vez, conservando el texto. Un error de la corrección con la tarjeta gráfica ya no detiene nada: esa frase se queda con el texto de Kroko.

### Nuevo: «Buscar actualizaciones»
- **Ajustes › 6 Versión y actualizaciones › Buscar actualizaciones** (y el enlace del pie de la portada): comprueba en el momento si hay una versión nueva de la página (con «Actualizar ahora», nunca en medio de una transcripción) y, en el programa para Windows 0.7 o posterior, si hay una versión nueva del programa, que se descarga y se ofrece con el aviso «Reiniciar y actualizar». Muestra también las versiones de la página y del programa.

### Pruebas
- `bench/avisos/navegador.mjs`: la aplicación real en Chromium con el programa para Windows y la tarjeta gráfica simulados comprueba la corrección automática de Live Captions, el reintento al abrirla, «Buscar actualizaciones», «Detener la otra pestaña» y la repetición de la prueba de la tarjeta gráfica (17 de 17 comprobaciones correctas).

## [1.2.8] - 2026-12-15

### Programa portable para Windows 0.6: de 412 archivos a 8
- **La carpeta del programa tiene ahora 8 archivos** en lugar de 412: `InterpreterPro.exe`, que lleva dentro .NET y todas las bibliotecas, las seis bibliotecas de Windows que WPF y WebView2 necesitan a su lado (`*_cor3.dll` y `WebView2Loader.dll`) y `LEEME.txt`. Ocupa 159 MB en lugar de 175 MB y el ZIP baja de 70 a 63 MB.
- El .exe no está comprimido ni se descomprime en una carpeta temporal al abrirse (el formato que Chrome bloqueaba como «peligroso»), así que arranca igual de rápido que antes.
- Se eliminan las traducciones de .NET a otros idiomas (checo, alemán, japonés…), que el programa no usaba.
- **La versión 0.5 se actualiza sola**: al abrirse por primera vez, la 0.6 traslada a la carpeta `version-anterior` los cerca de 400 archivos sueltos de la versión anterior. La carpeta `datos` (historial, ajustes y modelos) no se toca.

### Repositorio depurado
- Se retira el programa de prueba de Live Captions (`windows/PruebaLiveCaptions`, con dos copias duplicadas de los audios de prueba, 8,9 MB): su medición la hace ahora la prueba de precisión del programa (Ajustes › Opciones avanzadas › «Medir también Live Captions»).
- Se retiran los scripts de medición de la etapa Moonshine y Parakeet (`bench/`) y los de la primera comparación de modelos en streaming. Los resultados siguen documentados en `bench/README.md` y `bench/streaming/README.md`, y los scripts, en el historial de git.
- El repositorio pasa de 147 a 100 archivos.

## [1.2.7] - 2026-12-15

### Nuevo: reducción de ruido también en el sonido del equipo
- **Casilla nueva «Reducir el ruido y la música de fondo del sonido del equipo»**, junto a la del micrófono (aparece con «Sonido del equipo» o «Micrófono y sonido del equipo»). Sirve para trabajar con música de fondo: el mismo filtro RNNoise del micrófono limpia ahora también el sonido de la llamada o del vídeo, venga de un cable virtual, de compartir la pantalla o del programa para Windows. Cada fuente lleva su propio filtro.
- Viene **apagada**: el sonido de una llamada suele llegar limpio, y así no se gasta procesador. Cada filtro usa alrededor de un 2 % de un núcleo.
- Medido con la prueba estándar y música instrumental de fondo: con música fuerte (3 dB por debajo de la voz), el error baja de 55,8 % a 5,9 %; con música a volumen medio (8 dB por debajo), de 4,6 % a 4,0 %. Sin música no cambia (3,3 %). Con ruido constante a volumen medio sube un poco, de 5,6 % a 6,3 %.
- Límites: RNNoise trata el canto como una voz, así que una canción cantada se quita mucho menos que la música instrumental. En el programa para Windows 11, el texto provisional de Live Captions sigue oyendo el sonido sin limpiar; el filtro mejora las frases definitivas de Interpreter Pro.

### Prueba de precisión
- **Música de fondo**: se puede elegir un archivo de música y mezclarlo bajo la voz de la prueba a tres volúmenes (suave, media, fuerte), y marcar «Reducir el ruido y la música de fondo antes de transcribir» para comparar con y sin el filtro. Live Captions, si se mide, oye la mezcla sin limpiar. El informe indica la música y si se usó el filtro (versión de la prueba 8).

## [1.2.6] - 2026-12-15

### Mejorado: el corte entre inglés y español
- Cuando el idioma cambia sin pausa (por ejemplo, el médico en inglés y la intérprete en español justo después), la frase ya no sale entera en un solo idioma: se corta donde cambia el idioma. El modelo español escribe bastante bien el inglés común, así que no se callaba y antes no había silencio que marcara el corte.
- Medido en tiempo real con una consulta médica bilingüe de 11 minutos: error en inglés de 25,4 % a 22,5 %, en español de 31,2 % a 26,5 % y global de 20,9 % a 19,9 %. El texto en vivo no cambia de velocidad: el corte se decide al cerrar cada frase.
- La página de prueba compara ahora el corte sin cambio de idioma con los márgenes 0,25, 0,5 (el de la app) y 0,75.

## [1.2.5] - 2026-12-15

### Programa portable para Windows 0.5.1: menos carga en el equipo
- **Las dos Live Captions ocultas se cierran 2 minutos después de pulsar Detener** y se vuelven a abrir al pulsar Empezar (tardan unos segundos; mientras tanto, el texto en vivo lo escribe Interpreter Pro). Antes quedaban abiertas mientras el programa estuviera abierto y seguían transcribiendo todo el sonido del equipo aunque no se usaran, lo que volvía lento un equipo modesto.
- Con la aplicación detenida, el programa ya no lee las ventanas de Live Captions, y la comprobación de que siguen abiertas pasa de cada 40 ms a cada segundo.
- La versión 0.5 se actualiza sola a esta.

### Tarjeta gráfica muy lenta
- Si la tarjeta gráfica tardó más de cinco veces el límite en la frase de prueba (por ejemplo, 16 s en una gráfica integrada), no se vuelve a probar en 6 meses en lugar de cada mes. Cada prueba carga 1,6 GB en la tarjeta gráfica y la deja ocupada varios segundos.

## [1.2.4] - 2026-12-15

### Mejorado
- «Descargar texto» es ahora solo un icono (↓) junto a «Copiar texto»; al pasar el ratón indica «Descargar el texto (.txt)».

## [1.2.3] - 2026-12-15

### Prueba de precisión: corte de idioma experimental
- **La prueba mide un corte nuevo entre inglés y español**, sin cambiar todavía lo que hace la aplicación. El modelo de español escribe bastante bien el inglés corriente, así que no se calla mientras se habla inglés y la frase entera salía con un solo idioma (por ejemplo, «your weight was good when the nurse checked it. La enfermera checó su peso» como español). El corte nuevo busca, dentro de cada tramo, el punto en que un lado es claramente inglés y el otro claramente español.
- El informe añade «CORTE DE IDIOMA EXPERIMENTAL»: el error con el corte actual y con el nuevo, con tres márgenes, sobre las mismas frases de Kroko.
- Botón nuevo **«Descargar datos del corte de idioma»**: guarda lo que escribieron los dos modelos en cada frase (sin audio), para afinar el corte sin volver a pasar el audio.

## [1.2.2] - 2026-12-15

### Nuevo: «Copiar texto»
- **Un botón copia todo el texto de una vez**, junto a «Descargar texto», para pegarlo en un traductor, un correo o un documento. Copia lo que se está viendo: «Todo el texto» o la grabación elegida en la lista. Solo las frases, una por línea, sin las etiquetas de idioma ni las horas.
- El botón confirma «Copiado ✓» con el número de frases. Si el navegador no deja usar el portapapeles, el texto queda seleccionado en pantalla para copiarlo con Ctrl+C (o con «Copiar» en el teléfono).
- Funciona igual en el programa portable para Windows, que muestra la misma página; el programa no cambia.

## [1.2.1] - 2026-12-15

### Portada: un solo botón para empezar
- **«Empezar» es el único botón principal**, más grande y con su icono. Ya no cambia a «Grabar» en el modo con grabación: la grabación es ahora una opción a la vista, **«Grabar el audio»**, junto a «En esta ventana / En una ventana flotante». Al activarla, el botón muestra un punto rojo y se recuerda pedir el consentimiento de los participantes. Es el mismo ajuste que Historial y grabaciones › «Manual con grabación».
- **Historial** queda arriba a la derecha, con su icono y el número de frases, en lugar de un segundo botón grande junto a «Empezar».

### Dispositivos con los nombres de Windows
- Los micrófonos y las entradas se muestran como en la configuración de sonido de Windows (y en Vibe): «Micrófono (Logi USB Headset)», «CABLE Output (VB-Audio Virtual Cable)», sin el código USB que añade el navegador. El predeterminado aparece como «Comunicaciones - Micrófono (…)» o «Predeterminado - …».
- La portada dice exactamente qué se escucha, por ejemplo «Escucha **Altavoces (Realtek(R) Audio)** y **Micrófono (Logi USB Headset)**».
- En el navegador, «Automático» indica la entrada que se usará (por ejemplo, «Automático - CABLE Output (VB-Audio Virtual Cable)»).

### Programa portable para Windows 0.5
- **«Sonido del equipo» lista las salidas de audio de Windows por su nombre** (altavoces, auriculares, monitores HDMI…). La primera opción, «Predeterminado - Altavoces (…)», sigue a la salida predeterminada aunque cambie; también puede elegirse una salida concreta. Si esa salida se desconecta, se usa la predeterminada.
- La lista se actualiza sola al conectar o desconectar unos auriculares.
- Las versiones 0.3 y 0.4 se actualizan solas a esta.

## [1.2.0] - 2026-12-15

### Mejorado
- **Menos uso del procesador en los silencios largos.** Tras unos segundos sin voz, los dos modelos (inglés y español) dejan de trabajar; en cuanto vuelve a hablarse, se reanudan con el audio de los últimos segundos, de modo que no se pierde el comienzo de la frase. En silencio, la carga de la CPU baja alrededor de un 90 %; mientras se habla no cambia. La precisión no empeora: igual en las llamadas reales, 18,6 % frente a 18,7 % en la consulta médica con intérprete, y menos errores en conversaciones con pausas largas (3,6 % frente a 4,7 %). Puede desactivarse en Ajustes › Opciones avanzadas › «Pausar el reconocimiento en los silencios largos».

### Prueba de precisión (prueba.html)
- Mide igual que la aplicación, con la pausa en los silencios largos (puede desactivarse con la casilla junto a «Usar mi propio audio»). El informe indica cuántas veces se pausó y qué parte del audio no hizo falta procesar.

## [1.1.10] - 2026-12-15

### Subtítulos e historial en una sola vista
- **Ya no hay pestañas separadas.** El texto en vivo sigue debajo de todo lo anterior, separado por días («Hoy», «Ayer», …): basta con subir para leer lo dicho antes. La búsqueda, «Descargar texto» y «Borrar historial» están encima de los subtítulos.
- Las frases con audio grabado llevan ▶: al pulsarlo, o al seleccionar la frase, se escucha desde ese punto y la frase que suena queda resaltada.
- Las grabaciones del modo Manual están en una lista plegable a la izquierda (botón «Grabaciones»). Al elegir una, su texto ocupa el lugar de los subtítulos hasta volver a «Todo el texto». «Historial» en la portada abre la vista con la lista desplegada.

### Programa portable para Windows 0.4
- **Ventana flotante con transparencia real y siempre encima** de las demás aplicaciones, algo que el navegador no permite: el fondo de los subtítulos deja ver lo que hay detrás. La transparencia se regula en Ajustes › Subtítulos (el control solo aparece dentro del programa). La ventana se mueve arrastrando su barra y cambia de tamaño desde los bordes; si se cierra con Alt+F4, los subtítulos vuelven a la ventana principal.
- **Icono propio** del ejecutable y de sus ventanas.
- Las versiones 0.3 se actualizan solas a esta.

## [1.1.9] - 2026-12-15

### Nuevo: programa portable para Windows 0.3 (Windows 10 y 11)
- **Sonido de los altavoces sin compartir la pantalla ni instalar VB-Cable.** El programa escucha directamente la salida de audio predeterminada de Windows (WASAPI en modo *loopback*, como Vibe y Live Captions) y entrega el audio a la aplicación. En Ajustes, «Sonido del equipo» elige por defecto «Altavoces de Windows». En la prueba estándar con el audio simulado del programa, el error de las frases definitivas es el mismo que por micrófono (4,0 % frente a 4,3 %) y el texto aparece igual de rápido (1,73 s frente a 1,69 s de mediana).
- **También en Windows 10** (versión 2004 o posterior), por ejemplo en un portátil sin Live Captions: todo el texto lo escribe Interpreter Pro, como en el navegador. En Windows 11 sigue el modo híbrido con Live Captions.
- **Portable de verdad:** se descomprime y se abre, sin instalar nada. El historial, los ajustes y los modelos descargados se guardan en la carpeta «datos», junto al programa (los de la versión anterior se trasladan solos). Si la carpeta no se puede modificar, se usa %LOCALAPPDATA%\InterpreterPro.
- **Actualización automática:** al abrirse y cada 6 horas, el programa comprueba si hay una versión nueva, la descarga en segundo plano, comprueba su huella SHA-256 y ofrece «Reiniciar y actualizar». Nunca se reinicia en medio de una transcripción: si no se pulsa, se instala al cerrar. La versión anterior queda en «version-anterior».
- Mientras se escucha una grabación del Historial, el sonido del equipo no se transcribe, para no mezclarla con la conversación.

### Publicación
- **Cada versión se publica también como release de GitHub**, con el programa adjunto (InterpreterPro-Windows.zip). El enlace de descarga es público y fijo: https://github.com/PoldKent/Interpreter-Pro/releases/latest. En la web, si hay que compartir la pantalla en Windows, Ajustes ofrece el programa.

## [1.1.8] - 2026-12-15

### Prueba de precisión y velocidad
- **Botón en Ajustes › Opciones avanzadas** para abrir la prueba desde la aplicación.
- **Live Captions con el mismo audio y a la vez** (dentro del programa para Windows 11, versión 0.2): la prueba reproduce el audio por los altavoces predeterminados, que es lo que oye Live Captions, mientras se lo entrega a nuestro motor, y el informe compara la precisión y el retraso de los dos y el resultado del modo híbrido. Funciona con la prueba estándar, la exigente y con su propio audio.
- **Su propio audio con su texto correcto**: se puede pegar lo que se dice en el audio (una frase por línea; «EN:» o «ES:» al principio fija el idioma) para medir la precisión. Antes, un audio propio se puntuaba contra el texto de la prueba estándar. Sin texto correcto se mide solo la velocidad y el informe incluye lo que escribió cada uno.
- El programa para Windows 11 vuelve a avisar de que Live Captions está lista al empezar una segunda medición o sesión.

## [1.1.7] - 2026-12-15

### Nuevo: programa de prueba para Windows 11 (modo híbrido, versión 0.1)
- **Texto en vivo de Live Captions y frase definitiva de Interpreter Pro.** Dentro del nuevo programa para Windows 11 (`windows/InterpreterPro`), que muestra esta misma aplicación, dos Live Captions ocultas (una en inglés y otra en español) escriben el texto en vivo, que aparece unos 0,7 s después de cada palabra. La frase definitiva la sigue escribiendo nuestro motor, que comete menos errores (prueba exigente: 12,1 % frente al 19,0 % de las dos Live Captions). Cada palabra de Live Captions se asigna a la frase del detector de voz en la que se dijo, y su texto se sustituye por la versión final en cuanto llega.
- Con Live Captions simuladas en la aplicación real, la palabra aparece en pantalla 0,79 s después de decirse (mediana; p90 1,1 s), frente a 1,6-1,7 s del texto en vivo propio en el mismo equipo de pruebas, con el mismo error en las frases definitivas.
- Si Live Captions deja de escribir mientras se habla (no oye el mismo audio, o se cerró), el texto en vivo vuelve a ser el de Interpreter Pro sin hacer nada; si no oye la conversación, la aplicación lo avisa una vez.
- Se puede desactivar en Ajustes › Opciones avanzadas (la opción solo aparece dentro del programa). En el navegador, la aplicación no cambia.

## [1.1.6] - 2026-12-15

### Prueba de precisión (prueba.html y programa de Windows 0.6.1)
- Las horas escritas con cifras («11:00», «23:00 h») cuentan como la hora sola, igual que se pronuncian; antes, Live Captions perdía una o dos palabras de más por cada hora.
- En un equipo saturado, la prueba web espera a que el motor termine todo el audio mientras siga avanzando (antes cortaba a los 60 s y faltaba texto del final). Si aun así no termina, el informe lo avisa.
- El informe del programa de Windows lleva el nombre correcto de la prueba («Prueba de precisión») en la cabecera.

## [1.1.5] - 2026-12-15

### Prueba de precisión (prueba.html y programa de Windows 0.6.0)
- **Nueva «Prueba exigente»** para consolidar el modo de bajos recursos y compararlo con dos Live Captions a la vez: una consulta de urgencias de 3 minutos con seis voces y acentos distintos (Estados Unidos, Reino Unido, México y Argentina), respuestas sin pausa, murmullo de sala de espera, una persona hablando por el altavoz del teléfono, nombres de medicamentos y cifras. Se elige en la página de prueba y en el programa de Windows, que reproduce el mismo audio.
- Las cifras se puntúan escritas con letras en el idioma de cada línea («55» cuenta igual que «cincuenta y cinco»), y «Dr.», «Mr» y «St» igual que «doctor», «mister» y «saint», tanto en la web como en Live Captions.

## [1.1.4] - 2026-12-15

### Mejorado
- **Aviso cuando otra pestaña de Interpreter Pro ya está trabajando.** Cada pestaña carga sus propios modelos: con la aplicación escuchando en dos pestañas, o con la aplicación y la prueba de precisión a la vez, el trabajo se duplica y el texto puede retrasarse en equipos modestos. Ahora, al pulsar Empezar, la aplicación avisa si otra pestaña está escuchando o haciendo la prueba, y permite continuar.

### Prueba de precisión (prueba.html)
- Si otra pestaña de Interpreter Pro está trabajando, la prueba avisa antes de empezar de que el retraso y la carga medidos no serían fiables, y recomienda detenerla. Si se mide de todos modos, el informe lo indica.

## [1.1.3] - 2026-12-15

### Corregido
- Tras publicarse una versión nueva, el navegador podía seguir usando durante un tiempo los archivos guardados de la anterior. Ahora la aplicación comprueba siempre con el servidor si sus archivos cambiaron.

### Prueba de precisión (prueba.html)
- El audio de referencia se lee tal cual, sin el remuestreo del navegador, para que todos los equipos midan exactamente las mismas muestras. El informe indica la versión del corte de idioma que se usó.

## [1.1.2] - 2026-12-15

### Mejorado
- **Mejor separación entre inglés y español cuando una persona responde sin pausa.** Si el paciente empieza a hablar en cuanto la doctora termina, las dos intervenciones quedaban en una sola frase y una de ellas se escribía en el idioma equivocado. Ahora la frase se corta donde el modelo de un idioma deja de escribir mientras el otro sigue. En la consulta médica con intérprete el error baja del 21,0 % al 18,8 %, y en el audio de la prueba del 7,3 % al 3,3 %; ninguna de las llamadas en un solo idioma empeora.

## [1.1.1] - 2026-12-15

### Mejorado
- En equipos con 4 procesadores lógicos o más (por ejemplo, un portátil de 2 núcleos con Hyper-Threading), el modelo de español, el más pesado, reparte su cálculo entre dos hilos. En la Zenbook de pruebas ocupaba casi un núcleo entero y, en algunos momentos, el texto se quedaba atrás.

### Prueba de precisión (prueba.html)
- **El retraso del texto en vivo se mide ahora con el reloj, en el propio equipo.** Antes se calculaba el retraso propio del modelo (igual en cualquier ordenador) y no reflejaba si un equipo lento, como la Zenbook, se queda atrás. La prueba funciona ahora exactamente como la aplicación: dos modelos (inglés y español) en paralelo, cada uno en su núcleo, con el audio entregado al ritmo real.
- El informe muestra tres retrasos: el del motor (desde que se dice cada palabra hasta que llega a la pantalla), el visible (estimado, con el efecto palabra a palabra de los subtítulos) y el de la frase definitiva; y la carga de cada modelo en la CPU.
- Comprobada en Chrome 109, la última versión de Chrome para Windows 7.
- El informe incluye el texto reconocido con el idioma de cada frase, los hilos de cada modelo y una valoración más precisa de la carga de la CPU.

## [1.1.0] - 2026-12-14

### Nuevo
- **El Historial pasa a ser una de las herramientas principales.** Ya no está en un menú: es una pestaña junto a «Subtítulos» en la barra superior, y tiene su propio botón en la portada.
  - A la izquierda, «Todo el texto» (el historial continuo, agrupado por día) y cada grabación del modo Manual. A la derecha, el texto de lo elegido, que se selecciona y se copia como siempre.
  - **Escuchar desde la frase seleccionada:** si la frase tiene audio grabado (modo «Manual con grabación»), al seleccionarla aparece el botón «Escuchar desde aquí»; también puede pulsarse su hora. La frase que suena queda resaltada y la lista la sigue.
  - Reproductor con pausa, retroceso de 5 segundos, barra de posición y velocidad (0,75× a 1,5×).
  - Las frases de «Todo el texto» que se dijeron durante una grabación también pueden escucharse desde ahí.
  - Búsqueda en el texto, sin distinguir mayúsculas ni tildes.
  - Cada frase reserva un espacio para la traducción, que se añadirá en este mismo lugar en una próxima versión.
- Al abrir el Historial, el panel de Ajustes se pliega para dejar todo el ancho al texto, y vuelve al pasar a los subtítulos.

## [1.0.1] - 2026-12-14

### Mejorado
- El texto en vivo ahora aparece **palabra a palabra**, de forma fluida como en Live Captions, en lugar de a bloques cada vez que el modelo entrega un tramo (cada ~1,3 s). Un pequeño cursor marca el final del texto provisional mientras se escribe. No cambia el modelo ni la precisión, solo cómo se muestra: el texto se sigue seleccionando y copiando igual, y el efecto se pausa mientras haya una selección para no romperla.

## [1.0.0] - 2026-12-11

Primera versión estable. Reúne todo lo publicado en las versiones candidatas 1.0.0-rc.1 a rc.17 (detalle más abajo) y corrige los problemas encontrados en una revisión completa del código y de la documentación.

### Resumen de la versión 1.0.0
- Subtítulos en vivo en inglés y español a la vez, en la misma ventana junto a los ajustes o en una ventana flotante siempre visible (Chrome y Edge 116 o posterior). El texto se selecciona y se copia como cualquier otro texto.
- En todos los ordenadores, dos modelos Kroko (inglés y español) escriben el texto mientras se habla, también en un portátil de 2012 con 4 GB y sin tarjeta gráfica. Cada tramo de una frase aparece en el idioma en que se dijo.
- Con una tarjeta gráfica rápida (WebGPU), Whisper large-v3-turbo corrige cada frase en segundo plano sin detener el texto en vivo.
- Micrófono, sonido del equipo (VB-Cable, Mezcla estéreo o compartir la pantalla, con guías ilustradas) o ambos. Reducción de ruido del micrófono integrada.
- Historial automático, o modo Manual con una grabación del audio por llamada.
- Informe técnico opcional y anónimo, y borrado de todos los datos de la aplicación con un botón.
- Teléfonos y tabletas: subtítulos a pantalla completa con el micrófono.

### Corregido
- Primera visita sin varios núcleos de la CPU: la página no se recargaba tras instalar el service worker de aislamiento de origen, así que hasta la segunda visita los motores por frases (Moonshine en el teléfono) usaban un solo núcleo.
- Texto repetido tras una corrección de la tarjeta gráfica: si Kroko había escrito una frase en dos líneas (una por idioma) y la corrección de Whisper llegaba después con la frase completa, la segunda línea se conservaba y su texto aparecía dos veces. Ahora la línea sobrante se quita (y, si está seleccionada, cuando se suelta la selección).
- Al fallar la segunda fuente de audio (por ejemplo, un cable virtual desconectado), el micrófono ya abierto no se liberaba y el navegador seguía indicándolo en uso.
- El nuevo nombre de una grabación se perdía si se cambiaba durante la grabación o justo después de detenerla; tampoco podía borrarse en ese momento sin que volviera a aparecer.
- Ajustes → Privacidad y datos indicaba que no había modelos guardados aunque ya se hubieran descargado: el espacio ocupado se calculaba solo al abrir la página. Ahora se recalcula al abrir los ajustes, al terminar de cargar los modelos y al guardar una grabación.
- Con un solo idioma elegido, el texto provisional del otro idioma podía quedarse en pantalla.
- Si no se pueden descargar los modelos (por ejemplo, sin conexión), el aviso indica qué archivo falló y qué hacer, en lugar del mensaje técnico.
- Tras «Borrar todos los datos» no aparecía el aviso de confirmación y la página quedaba con un solo núcleo de la CPU hasta la siguiente visita (Chrome devolvía una copia antigua de los datos de la pestaña al recargar). Ahora el aviso se muestra y la página recupera el aislamiento de origen.
- Fechas y tamaños con el formato en español: «11 de diciembre de 2026 a las 8:06», «216,4 MB».

### Mantenimiento
- Código sin uso eliminado y migración de ajustes antiguos simplificada.
- README actualizado: precisión medida con la versión actual, limitaciones conocidas y comparación con Live Captions explicada con honestidad (solo un tramo medido: Live Captions 7,2 %, Kroko 9,4 %, Kroko + Whisper 7,9 %).

## [1.0.0-rc.17] - 2026-12-10

### Consultas con intérprete: inglés y español en la misma frase
- Medido con una consulta médica real con intérprete (10:52, inglés y español alternándose cada pocos segundos): una misma frase detectada a menudo contiene la respuesta corta del paciente en un idioma y la interpretación en el otro («Sí, sí. — Yes, yes.»). Hasta ahora toda la frase se escribía en un solo idioma y la otra parte se perdía o salía deformada.
- Ahora la frase se divide en las pausas breves (0,3 s en las que ninguno de los dos modelos escribe nada) y cada tramo elige su idioma; cada idioma aparece en su propia línea. Error en esa consulta: 23,4 % → 20,2 % (inglés 19,5 → 16,9 %, español 28,7 → 24,7 %). En las cuatro llamadas en un solo idioma, sin cambios apreciables (20,4 → 20,5 %).
- Con tarjeta gráfica, la corrección con Whisper large-v3-turbo empeoraba esa consulta (25,9 % frente a 23,4 % sin corregir): Whisper escribe cada frase en un solo idioma y omite o traduce la parte del otro. Ahora, cuando la conversación es bilingüe (al menos 3 tramos de cada idioma entre los 10 últimos, o una frase con los dos idiomas), si la versión de Whisper tiene menos del 90 % de las palabras de la de Kroko, se conserva la de Kroko. Error en la consulta: 25,9 % → 17,5 % (18,6 % con una tarjeta gráfica rápida); en las cuatro llamadas en un solo idioma, igual que antes (14,8 %).
- Las frases con dos idiomas y las comparaciones con el texto en vivo (aún incompleto) ya no cuentan para decidir que la tarjeta gráfica da resultados incorrectos: en la consulta con intérprete, la corrección se desactivaba sola antes de los 3 minutos.

### Banco de pruebas
- Nueva comparación de los cuatro tipos de equipo (CPU potente o modesta, con o sin tarjeta gráfica) con el mismo evaluador, en las cuatro llamadas y en la consulta con intérprete, y medición en tiempo real del texto en vivo con la CPU limitada para emular un portátil antiguo (ver `bench/streaming/README.md`).

## [1.0.0-rc.16] - 2026-12-10

### Privacidad y datos
- Nueva sección en Ajustes: **Privacidad y datos**.
- **Compartir información técnica para mejorar la aplicación** (opcional, desactivado de forma predeterminada). Al detener los subtítulos se envía un informe anónimo con el sistema operativo, el navegador, los núcleos, la memoria, la tarjeta gráfica, el modelo del equipo si la persona lo escribe, el perfil de reconocimiento y la fuente de audio, y los tiempos medidos: carga de los modelos y megabytes descargados, tiempo de respuesta de cada frase (mediana, percentil 90 y máximo), velocidad de cada modelo, prueba y correcciones de la tarjeta gráfica, errores y avisos. Si falla la carga del modelo, se envía un informe del error. Nunca se envía audio, texto transcrito, nombres de dispositivos ni identificadores persistentes.
- «Ver la información que se comparte» muestra el informe exacto, que puede copiarse o descargarse en .json. Sin conexión, el informe queda pendiente y se envía en la siguiente visita; una sesión cerrada sin pulsar Detener también se envía en la siguiente visita.
- **Borrar todos los datos de la aplicación**: tras una confirmación que advierte que incluye el historial y las grabaciones, elimina los modelos descargados (Cache Storage), las grabaciones (IndexedDB), el historial y los ajustes (localStorage) y el service worker, y recarga la página. Solo borra los datos de Interpreter Pro: otras páginas publicadas en poldkent.github.io conservan los suyos. Muestra cuánto espacio ocupa la aplicación en el navegador.

## [1.0.0-rc.15] - 2026-12-10

### Subtítulos en esta ventana o en una ventana flotante
- Nuevo modo acoplado: los subtítulos se muestran en la misma ventana, con los ajustes a un lado, como en las primeras versiones. Los cambios de letra y colores se ven al instante sobre el texto. El panel de ajustes se puede ocultar para dejar todo el ancho a los subtítulos; en ventanas estrechas y en el teléfono se abre por encima.
- El modo desacoplado conserva la ventana flotante, siempre visible sobre las demás aplicaciones. Se pasa de un modo a otro en cualquier momento, también mientras se escucha: «Ventana flotante» en el modo acoplado y «Acoplar» en la ventana flotante. Si se cierra la ventana flotante mientras se escucha, los subtítulos siguen en la ventana principal.
- La elección se hace en la portada («En esta ventana» o «En una ventana flotante») y se recuerda. Predeterminado: en esta ventana.
- Si la ventana flotante no puede abrirse (por ejemplo, tras compartir la pantalla en Chrome anterior al 139), los subtítulos se muestran en la ventana principal y basta un clic en «Ventana flotante». Desaparece el paso intermedio «Abrir subtítulos».
- Teléfonos y tabletas: el modo acoplado sustituye a la pantalla completa anterior, con acceso a los ajustes y al historial sin salir de los subtítulos.

### Portada
- Más clara y con la información necesaria: el botón Empezar, dónde se mostrarán los subtítulos, qué se va a escuchar (con «Cambiar») y tres pasos que explican el uso, además de los datos esenciales (inglés y español a la vez, el audio no sale del equipo, gratuito, navegadores compatibles).
- Mientras se escucha, la portada muestra Detener y «Ver los subtítulos» o «Mostrar los subtítulos aquí».
- Se corrigió el lema: la página necesita conexión para abrirse, por lo que ya no dice «sin conexión».

### VB-Cable: guía ilustrada
- Las instrucciones de VB-Cable, antes un bloque de texto, pasan a ser una guía de cuatro pasos con el dibujo de cada ventana de Windows (instalador, Ejecutar, panel Sonido y propiedades de «CABLE Output») y números en el lugar donde hay que pulsar, como la guía para compartir la pantalla. Los nombres se muestran en el idioma del navegador.
- El último paso comprueba la configuración: si VB-Cable está instalado, si Windows usa por error «CABLE Output» como micrófono (y permite elegir el micrófono real) y una barra que se mueve con el sonido que llega por el cable.
- Se abre desde Ajustes, desde la guía para compartir la pantalla y desde el pie de la portada (solo en Windows).

### Ajustes
- «Audio del sistema» pasa a llamarse «Sonido del equipo» en toda la aplicación, como en la guía.
- El estado del sonido del equipo se resume en un recuadro: VB-Cable detectado, o se compartirá la pantalla, con el botón de la guía que corresponda.
- Se retiró la recomendación de NoiseClear: la aplicación tiene su propia reducción de ruido.
- La información técnica del modelo pasa de la portada a Opciones avanzadas.
- Los indicadores de escucha muestran solo las fuentes elegidas.
- Los avisos se pueden cerrar, y los subtítulos vacíos indican qué hacer en lugar de mostrar un recuadro vacío.

### Corregido
- Mientras se escuchaba, todos los botones principales se volvían rojos (por ejemplo, «Listo» en Ajustes); ahora solo el botón Detener.

## [1.0.0-rc.14] - 2026-12-10

### Más rápido en equipos con tarjeta gráfica
- Corregido: en un ordenador con buen procesador y gráfica integrada (por ejemplo, Intel Arc o Intel Iris), o con un procesador modesto y tarjeta gráfica, los subtítulos llegaban con mucho retraso. Estos equipos usaban el perfil con tarjeta gráfica, en el que Parakeet escribía el texto en vivo en la CPU, volviendo a procesar la frase entera cada segundo, y cada frase esperaba a que terminaran Parakeet y Whisper large-v3-turbo. Bastaba con que la CPU o la tarjeta gráfica fuera lenta para que todo el texto se retrasara.
- Ahora Kroko escribe el texto mientras se habla en todos los ordenadores, con o sin tarjeta gráfica, y da cada frase por definitiva igual que en un equipo sin GPU. Whisper large-v3-turbo corrige cada frase en la tarjeta gráfica sin detener el texto en vivo: si llega antes que la versión de Kroko, la frase queda definitiva al momento (en la prueba con una tarjeta gráfica que tarda medio segundo por frase, 0,6 s después de terminar de hablar, frente a 1,0–1,5 s con Kroko); si llega después, la frase se corrige en su sitio.
- Whisper se prepara en segundo plano: los subtítulos empiezan en cuanto Kroko está listo, sin esperar la descarga de 1,4 GB del modelo de la tarjeta gráfica. El progreso aparece junto al nombre del modelo.
- La tarjeta gráfica solo se usa si es lo bastante rápida: al cargar Whisper se mide una frase de prueba de 3 s; si tarda más de 1,5 s, se usa solo Kroko y se recuerda durante 30 días para esa tarjeta gráfica (no se vuelve a descargar ni a cargar el modelo). Si durante el uso las correcciones llegan, de mediana, más de 5 s después de cada frase, la corrección con la tarjeta gráfica se desactiva en esa sesión. Si se acumulan frases esperando a la tarjeta gráfica, la más antigua conserva la versión de Kroko.
- Parakeet ya no se descarga ni se carga en el perfil con tarjeta gráfica: unos 670 MB menos de descarga, y la pestaña ya no necesita los 2,2 GB de memoria que ocupaba Parakeet (Kroko, unos 0,4 GB).
- Si la descarga del modelo de la tarjeta gráfica se corta, la corrección se activa sola cuando la descarga en segundo plano termina, sin pulsar Empezar de nuevo.

## [1.0.0-rc.13] - 2026-12-10

### Corregido
- En un Acer Swift 16 (Intel Core Ultra 9 185H, gráfica Intel Arc) apareció «No se pudo usar la tarjeta gráfica… Detalle: Failed to fetch». La tarjeta gráfica no llegó a usarse: falló la descarga de uno de los archivos del modelo desde huggingface.co, y un solo corte de la conexión anulaba toda la carga.
- Todas las descargas de modelos (Whisper large-v3-turbo, Parakeet, Kroko y Moonshine) se reintentan con esperas crecientes. Si una descarga se corta a mitad, continúa desde el último byte recibido en lugar de empezar de cero; si se queda 30 s sin recibir datos, se reconecta.
- Si aun así no se completa la descarga del perfil con tarjeta gráfica, se transcribe con la CPU (Kroko) y la descarga sigue en segundo plano. Cuando termina, se avisa y la tarjeta gráfica se usa al pulsar Empezar de nuevo.
- Mensajes más claros: indican qué archivo y qué servidor fallaron, el motivo (conexión interrumpida, sin conexión, servidor sin respuesta, código de error) y distinguen un fallo de descarga de un fallo de la tarjeta gráfica.
- Una copia de un modelo guardada incompleta por una versión anterior se descarta y se descarga de nuevo.

## [1.0.0-rc.12] - 2026-12-10

### Ayuda para capturar el sonido del equipo
- Primer uso en el ordenador: al pulsar Empezar, la aplicación pregunta qué desea subtitular (el sonido del equipo, el sonido del equipo y el micrófono, o solo el micrófono). Antes, la fuente predeterminada era el micrófono y había que encontrar el cambio en Ajustes.
- Sin cable virtual, una guía ilustrada muestra qué elegir en la ventana del navegador para compartir el sonido: «Toda la pantalla», «Compartir también el audio del sistema» (viene desactivado) y «Compartir». Los nombres se adaptan al navegador (Chrome, Edge), al sistema (Windows, macOS, Linux) y al idioma del navegador (español o inglés).
- Si se comparte sin sonido, se elige una ventana o se cancela, la guía indica el paso que falta y lo resalta. Firefox y Safari, que no comparten el sonido, recomiendan Chrome o Edge.
- Después de compartir correctamente una vez, Empezar abre directamente la ventana del navegador para compartir; la guía vuelve a aparecer solo si algo falla. Se puede consultar en Ajustes → Fuente de audio.

### Corregido
- Con Chrome 111 o posterior, «Compartir audio del sistema» fallaba la primera vez sin mostrar la ventana para compartir: la aplicación la pedía después de cargar los modelos, y Chrome solo la abre durante unos segundos tras el clic. Ahora se pide en el mismo clic, antes de cargar los modelos.
- La imagen de la pantalla compartida se pide pequeña y a 1 imagen por segundo, para no consumir procesador (importante en equipos como el Zenbook).
- Linux: las entradas «Monitor of …» se reconocen como audio del sistema.

## [1.0.0-rc.11] - 2026-12-10

### Corregido
- Ventana discreta: la barra de controles ya no tapa los subtítulos. Antes aparecía encima de las primeras líneas al pasar el ratón (en ventanas estrechas ocupaba dos o tres filas) y, aun oculta, impedía seleccionar el texto que quedaba debajo. Ahora la barra tiene su propio espacio encima del texto, de una sola fila, y solo se hace visible al pasar el ratón; todo el texto se puede ver y seleccionar en cualquier tamaño de ventana.
- Con la captura detenida, la barra de la ventana discreta queda visible para tener a mano el botón Empezar.

## [1.0.0-rc.10] - 2026-12-10

### Más rápido
- En los ordenadores sin tarjeta gráfica (Kroko), cada frase se da por definitiva unos 0,1 s antes: la mediana pasa de 1,1–1,2 s a 1,0–1,1 s después de terminar de hablar. La precisión no cambia con las cuatro llamadas reales (20,0 %). Se siguen escuchando el inglés y el español a la vez.

## [1.0.0-rc.9] - 2026-12-10

### Texto en vivo en ordenadores sin tarjeta gráfica
- Nuevo motor para los ordenadores sin tarjeta gráfica (por ejemplo, el Zenbook o un Core i7-3517U): dos modelos Kroko en streaming, uno de inglés y otro de español, escuchan a la vez y sin cortes. Las palabras aparecen mientras se habla, aproximadamente un segundo después de decirlas; antes, en estos equipos, cada frase aparecía unos 4 s después de terminarla.
- Cada frase se muestra en el idioma en que se dijo: se elige al cerrarla, con lo que escribió cada modelo.
- Precisión con las cuatro llamadas reales: 20,0 % de error frente a 22,0 % de Parakeet (llamada de 70 s 10,1 %, español 17,7 %, inglés 15,0 %, inglés con acento 30,7 %). Frases que mezclan inglés y español en el audio de prueba: 0,8 %.
- Descarga única de unos 225 MB (antes, 670 MB) y alrededor de 0,5 GB de memoria (antes, unos 2,2 GB). Se necesita aproximadamente una décima parte del cálculo de Parakeet.
- El perfil con tarjeta gráfica no cambia (Parakeet y Whisper large-v3-turbo); si la tarjeta no está disponible, se usa Kroko.
- Créditos de los modelos en Ajustes → Opciones avanzadas y en el README (Kroko ASR de Banafo, licencia CC BY-SA 4.0).

### Corregido
- Al pulsar Detener y después Empezar, el audio llegaba duplicado (quedaban dos capturas abiertas) y el texto salía sin sentido. Ahora Detener libera el micrófono y el audio del sistema.

## [1.0.0-rc.8] - 2026-12-10

### Precisión
- Perfil con tarjeta gráfica: mejor elección entre Whisper y Parakeet, calibrada con las cuatro llamadas reales (error total 16,0 % → 15,4 %; llamada de 70 s 14,0 % → 7,3 %). Whisper ya no añade frases cuando Parakeet no oyó voz (por ejemplo, «Phone ringing.» con un timbre); vale la versión de Whisper si contiene la frase corta de Parakeet («Okay.» frente a «Okay. Thank you.»); umbral de coincidencia 0,25. Se eliminan las anotaciones entre asteriscos («*phone rings*»).
- Comparación con Live Captions en `bench/README.md`.

## [1.0.0-rc.7] - 2026-12-10

### Rendimiento
- Teléfono: la corrección de cada frase es más rápida y ya no se acumula en una cola que detenía el texto en vivo. El reconocimiento usa varios núcleos del teléfono (antes, uno solo) y el codificador de cada modelo se ejecuta una sola vez por frase (antes, hasta tres). Ninguna frase se queda sin corrección; si aun así se acumulan más de 2 segundos de audio, las frases en espera se corrigen con una sola pasada en el idioma ya reconocido.
- Ordenador: en equipos rápidos, el texto en vivo de Parakeet se actualiza cada medio segundo (antes, cada segundo).

## [1.0.0-rc.6] - 2026-12-10

### Corregido
- Con tarjeta gráfica, una frase en español aparecía bien y después se reemplazaba por inglés sin sentido. La frase final de Whisper (GPU) ahora se compara con la de Parakeet: si no coinciden, se conserva la de Parakeet, y si casi nunca coinciden, Whisper se desactiva durante la sesión. Además, Whisper transcribe en el idioma que Parakeet ya reconoció en vivo.

## [1.0.0-rc.5] - 2026-12-10

### Interfaz
- Ajustes en una sola pantalla, sin pestañas: Fuente de audio, Idioma, Apariencia, e Historial y grabaciones. Las opciones técnicas quedan plegadas en «Opciones avanzadas».
- Un único modo de frases, «Respuesta inmediata» (decisión tras comparar los tres modos en cuatro llamadas reales: 23 % de error frente a 21 % de «Frases completas», con la mitad de espera). Se retira el selector de frases.

## [1.0.0-rc.4] - 2026-12-10

### Corregido
- Con tarjeta gráfica, el español no aparecía: Whisper large-v3-turbo, obligado a escribir en inglés una frase en español, la traducía con mucha seguridad y esa versión ganaba. Ahora el idioma de cada frase lo decide la detección de idioma de Whisper (inglés o español) y la frase se transcribe una sola vez, lo que además es el doble de rápido.

## [1.0.0-rc.3] - 2026-12-09

### Precisión
- Perfil automático por equipo: con tarjeta gráfica (WebGPU) y más de 4 GB, Parakeet escribe el texto provisional y Whisper large-v3-turbo (GPU) la frase final. Sin GPU, Parakeet en la CPU.
- Parakeet omite menos turnos de habla cuando cambia quien habla (penalización del silencio en el decodificador): en la llamada de 3 minutos el error baja de 20,9 % a 16,6 %.
- Medición con tres llamadas reales más (español, inglés e inglés con acento).

## [1.0.0-rc.2] - 2026-12-09

### Precisión
- Nuevo motor de reconocimiento en el ordenador: Parakeet TDT 0.6B v3 (NVIDIA). En una llamada real reduce el error de 18–20 % (Moonshine) a 10,6 %. Reconoce inglés y español con un solo modelo.
- Modo de frases predeterminado: «Frases completas» (4–15 s), el más preciso con el nuevo motor.
- Margen de silencio alrededor de cada frase para no perder la primera ni la última palabra.
- Las frases que cambian de idioma sin pausa se dividen y se transcriben por partes.

### Rendimiento y compatibilidad
- Uso de varios núcleos de la CPU mediante aislamiento de origen (service worker `coi-sw.js`).
- El modelo (unos 670 MB) se descarga una sola vez y se guarda en la caché del navegador.
- Si el modelo no puede cargarse, se usa automáticamente el modelo ligero.
- En teléfonos y tabletas se mantiene Moonshine.

## [1.0.0-rc.1] - 2026-12-09

Primera versión candidata.

### Funciones

- Subtítulos en vivo en inglés y español en una misma ventana flotante, con texto seleccionable y sin botón de copiar.
- Dos motores Moonshine base en paralelo, uno para inglés y otro para español. En cada frase se conserva la versión más probable. Con un solo idioma elegido, lo que se diga en el otro se omite.
- Las frases que cambian de idioma se dividen y cada parte aparece en su propia línea.
- Segunda pasada con búsqueda en haz para las frases con baja confianza.
- Configuración calibrada fija («Máxima velocidad» y «Respuesta inmediata»), sin selector de modelos. El modo de pruebas se abre con `?pruebas`.
- Captura del micrófono, del audio del sistema o de ambos:
  - Se usa por defecto el micrófono predeterminado para comunicaciones.
  - El cable virtual (VB-Cable, VoiceMeeter) o la Mezcla estéreo se detectan automáticamente.
  - Compartir la pantalla queda como último recurso.
- Reducción de ruido del micrófono integrada (RNNoise), con NoiseClear v0.2.1 como alternativa opcional.
- Historial con dos modos:
  - Automático: un historial continuo, que se descarga en .txt.
  - Manual con grabación: cada sesión se guarda por separado, con su texto y una copia del audio en Opus. Se puede escuchar, saltar a cada frase, renombrar, exportar y borrar, y hay borrado automático opcional.
- Versión para teléfonos y tabletas: pantalla completa, micrófono y pantalla siempre encendida.
- Portada con un solo botón y Ajustes en una sola pantalla (Básico y Más opciones), con textos formales.
- Banco de pruebas reproducible de precisión y velocidad en `bench/`.

### Rendimiento y compatibilidad

- Funciona en la CPU con WebAssembly SIMD, sin AVX2, en Chrome 109 (Windows 7).
- Estimación para un Core i5-3317U con 4 GB: unos 0,5 s de cálculo por cada segundo de audio y 0,9 GB de memoria.
- La tarjeta gráfica no se usa en la configuración calibrada. En el modo de pruebas, solo se usa con un adaptador WebGPU real y más de 4 GB de memoria.
- Error medido con audio sintético de llamadas: 0,6 % en llamada con ruido de oficina, 0,8 % en frases que cambian de idioma, 6,1 % con voces de fondo a 10 dB y 40 % con voces de fondo a 3 dB.

### Eliminado

- Transparencia real de la ventana y ayudante de AutoHotkey: no es posible en un navegador.
- Exportación .srt.
- Selectores de motor y de modelo en la interfaz (disponibles solo con `?pruebas`).
- Detector de idioma Whisper tiny, sustituido por los dos motores en paralelo.
