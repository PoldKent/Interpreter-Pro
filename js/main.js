import { ui, dec, LOCALE, saveLang, savedLang, UI_LANG, HELP_PAGE, workerOpts } from './i18n.js';
import { AudioCapture, Segmenter, DISPLAY, loopbackRank, isCable, requestDisplayAudio, deviceName } from './audio.js';
import { MOBILE, LOW_MEMORY, PHONE_KROKO, phoneTooSlow } from './device.js';
// Celulares sin potencia suficiente para Kroko: Moonshine, más ligero.
const LIGHT = MOBILE && !PHONE_KROKO;
import { shareKind, renderShareGuide, shareErrorText, shareErrorStep } from './share-guide.js';
import { renderCablePage, levelMeter, CABLE_PAGES } from './cable-guide.js';
import { Transcript } from './transcript.js';
import { CaptionsView, splitLangs, hexToRgba } from './captions-view.js';
import { Recording, purgeOlderThan, lastTextSession } from './sessions.js';
import { initHistoryUI } from './history-ui.js';
import { DualStream, partPieces, SPLIT_SHIFT } from './kroko.js';
import { Slowdown, placeOf, watchCpu } from './slowdown.js';
import { formatDictation, midDictation } from './dictation.js';
import { labelFor, accentedEnglish } from './text-lang.js';
import { Turns, turnValid, restore, shareText } from './turns.js';
import { clean, wordsOf, similarity, spokenLength, textOf, DISJOINT, SHORTER } from './phrase-text.js';
import { audioRoute, loudOtherOutput } from './audio-route.js';
import { krokoThreads, KROKO_MODELS } from './kroko-models.js';
import { takeEngineLock } from './engine-lock.js';
import { SilenceGate } from './silence-gate.js';
import { initPrivacyUI } from './privacy-ui.js';
import { LcBridge } from './lc-bridge.js';
import { NativeAudio, NATIVE, isNative } from './native-audio.js';
import { setupProgramUpdate, PROGRAM_PAGE } from './program-update.js';
import { setupUpdateCheck } from './update-check.js';
import { LcHybrid, LC_SILENT_MS } from './lc-hybrid.js';
import { LiveTranslator, deeplUsage } from './translate.js';
import { LocalMT } from './local-mt.js';
import { ChromeMT } from './chrome-mt.js';
import { TrRefiner, REFINE_MODELS, refineModelSaved } from './tr-refiner.js';
import { introPages, renderIntro, PROGRAM_ZIP } from './intro-guide.js';

const $ = (id) => document.getElementById(id);

// ---------- Ajustes ----------
const DEFAULTS = {
  source: 'mic', micDeviceId: '', denoise: true, sysDeviceId: '',
  // Reducción de ruido también en el sonido del equipo (RNNoise; ruido de fondo y, en parte, música). Apagada por
  // defecto: el audio de una llamada o de un vídeo suele llegar limpio y así no se gasta procesador.
  denoiseSys: false, lang: 'auto', engine: 'kroko', settingsVersion: 0, mModel: 'base', model: 'base', device: 'auto', live: true,
  // Programa para Windows 11: el texto en vivo lo escriben las Live Captions de Windows (más rápidas) y la frase
  // definitiva, nuestro motor. Solo se muestra dentro del programa.
  lcLive: true,
  floatCompact: true,
  // Dónde se muestran los subtítulos: en esta ventana, con los ajustes a un lado (acoplado), o en una ventana flotante.
  view: 'docked', sidePanel: true,
  // Inglés y español: 'one' (juntos), 'cols' (en dos columnas) o 'windows' (una ventana flotante para cada uno).
  langView: 'one',
  fontSize: 28, lineHeight: 1.35, fontFamily: 'system-ui, "Segoe UI", Roboto, Arial, sans-serif', bold: false,
  theme: 'dark', textColor: '#ffffff', bgColor: '#101418', bgOpacity: 88, floatAlpha: 35, showLangTags: true, showTimes: false,
  // Tamaño de la traducción «debajo» y «en dos columnas», en % del texto original (v1.9.0, ajustes de los subtítulos).
  trScale: 78,
  winWidth: 720, winHeight: 260, historyMode: 'auto', recDays: 0, newRecord: true,
  // Ayuda inicial: ya se eligió qué subtitular, y ya se compartió el sonido del equipo correctamente alguna vez.
  onboarded: false, shareOk: false,
  // Pausar los modelos en los silencios largos para ahorrar procesador (js/silence-gate.js).
  idlePause: true,
  // Información técnica a la vista, debajo de los subtítulos (petición de PolKent, diciembre de 2026).
  techBar: true,
  // Traducción de cada frase con DeepL (js/translate.js): desactivada hasta que la persona la active y pegue su clave.
  translate: false, trView: 'below', trEs: 'ES-419', deeplKey: '',
  // Traducción rápida: 'auto' (el traductor de Chrome donde existe y está descargado; si no, Firefox Translations),
  // 'local' (siempre Firefox Translations) o 'chrome'. 'deepl' existe en el código, sin opción visible.
  // Reparto decidido por PolKent (21-12-2026): Chrome en el navegador y en equipos sin tarjeta gráfica; con tarjeta
  // gráfica, un modelo de lenguaje corrige la traducción (trRefine), en el navegador y en el programa para Windows.
  // trModel: 'gemma' (Gemma 4 E2B, elegido por PolKent el 22-12-2026 tras medirlo en su equipo) o 'qwen' (Qwen3 4B).
  trEngine: 'auto', trRefine: true, trModel: 'gemma',
  // Corrección de cada frase con la tarjeta gráfica (Whisper large-v3-turbo, perfil «hybrid»). Activada: se usa
  // cuando el equipo tiene una tarjeta gráfica compatible. Desactivada: solo Kroko, en el procesador (v1.11.0).
  asrRefine: true,
  // Pantalla de inicio: ya se vieron los primeros pasos (la pantalla se cierra sola desde entonces) y perfil de
  // modelos que ya se preparó por completo en este equipo («kroko», «kroko+turbo», «moonshine»).
  introSeen: false, modelsReady: '',
};
const SKEY = 'ip.settings.v1';
const SETTINGS_VERSION = 9;
let recording = null; // registro en curso (con audio o de solo texto)
let lastRecording = null; // el último, que aún recibe la frase final tras Finalizar
let olderRecording = null; // el anterior al último, si aún puede recibir una frase suya
// Corte de frases único (decisión del usuario, diciembre de 2026): «Respuesta inmediata».
// Sensibilidad 6 (1-10), cierre con 400 ms de pausa a partir de 1,5 s, pausa larga de 0,9 s y máximo de 6 s.
// Se probaron también frases de 4-15 s: algo más precisas (21 % frente a 23 % en llamadas reales), pero el texto
// tardaba el doble en aparecer, sobre todo en el Zenbook.
const SEGMENTATION = { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 };
// Combinaciones de colores probadas para leer bien a cualquier distancia.
const THEMES = {
  dark: { textColor: '#ffffff', bgColor: '#101418' },
  yellow: { textColor: '#ffd84d', bgColor: '#000000' },
  light: { textColor: '#111418', bgColor: '#f6f6f1' },
};
document.body.dataset.mobile = String(MOBILE);
// VB-Cable solo existe para Windows.
const WIN = /Windows/.test(navigator.userAgent) && !MOBILE;
document.body.dataset.win = String(WIN);
let settings = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(SKEY) || '{}');
  settings = { ...DEFAULTS, ...saved };
  // Ajustes de las primeras versiones candidatas (antes de la ventana discreta): la ventana discreta pasa a ser la
  // predeterminada. El motor no se migra: se elige solo al cargar la página (ver TEST_MODE).
  if ((saved.settingsVersion || 0) < 4) settings.floatCompact = true;
  // v1.8.0: el motor 'local' era el único visible; pasa a «Automático».
  if ((saved.settingsVersion || 0) < 9 && settings.trEngine === 'local') settings.trEngine = 'auto';
  settings.settingsVersion = SETTINGS_VERSION;
  // Se descartan los ajustes de versiones anteriores que ya no existen (transparencia, etc.).
  for (const k of Object.keys(settings)) if (!(k in DEFAULTS)) delete settings[k];
} catch (e) { /* sin almacenamiento */ }
const saveSettings = () => {
  try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch (e) { /* */ }
};
saveSettings();
// Configuración calibrada (decisión del usuario), sin selector de modelos: Kroko en streaming en el ordenador
// y en los celulares que pueden con él (texto mientras se habla; inglés y español a la vez), y Moonshine base en los demás.
// Para pruebas, abrir la página con ?pruebas muestra de nuevo los selectores de motor y modelo.
const TEST_MODE = new URLSearchParams(location.search).has('pruebas');
document.body.dataset.test = String(TEST_MODE);
if (!TEST_MODE) { settings.engine = LIGHT ? 'moonshine' : 'kroko'; settings.mModel = 'base'; saveSettings(); }
// Tarjeta gráfica útil para Whisper: WebGPU con un adaptador real (no emulado por la CPU) y respuesta en 3 s.
// Equipos como el Zenbook UX32 (GeForce GT 620M, Windows 7, Chrome 109) no tienen WebGPU: nunca se intenta.
let gpuCheck = null;
// Adaptador WebGPU de este equipo (fabricante, arquitectura y modelo), para recordar si resultó lento.
let gpuAdapterKey = '';
function capableGpu() {
  if (!gpuCheck) {
    gpuCheck = (async () => {
      if (MOBILE || LOW_MEMORY || !navigator.gpu) return false;
      try {
        const a = await Promise.race([navigator.gpu.requestAdapter(), new Promise((r) => setTimeout(() => r(null), 3000))]);
        const info = (a && a.info) || {};
        gpuAdapterKey = [info.vendor, info.architecture, info.device, info.description].join('|');
        return !!a && !(a.isFallbackAdapter || info.isFallbackAdapter);
      } catch (e) { return false; }
    })();
  }
  return gpuCheck;
}
if (MOBILE || LOW_MEMORY) {
  // En el teléfono, o con 4 GB de memoria o menos, el modelo de 1 GB no cabe junto con los dos motores.
  // En el teléfono además solo existe el micrófono.
  if (MOBILE) settings.source = 'mic';
  if (settings.model === 'turbo') settings.model = 'base';
  const turbo = document.querySelector('select[data-setting="model"] option[value="turbo"]');
  if (turbo) turbo.remove();
}

const transcript = new Transcript();
transcript.format = formatDictation; // correos, teléfonos y direcciones dictados

// ---------- Traducción con DeepL ----------
// Cada frase cerrada se traduce (js/translate.js). Los avisos llevan su solución, como todos los de la aplicación.
let trNote = 0; // número del aviso de la traducción que está a la vista (0 = ninguno)
let trNoteAt = 0;
function openTrSettings() {
  if (typeof setSide === 'function') setSide(true);
  const sec = document.getElementById('tr-section');
  if (sec) sec.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const k = document.getElementById('deepl-key');
  if (k) setTimeout(() => k.focus({ preventScroll: true }), 400);
}
// Estado del traductor sin conexión, a la vista en Ajustes › Traducción.
function showTrStatus(st) {
  if (bootTrHook) bootTrHook(st);
  const el = document.getElementById('tr-status');
  if (!el) return;
  if (st.state === 'loading') el.textContent = ui`Descargando el traductor (unos ${st.mb * 2} MB, solo la primera vez): ${st.pct} %`;
  else if (st.state === 'ready') el.textContent = ui('Traductor listo. Funciona sin conexión a internet.');
  else if (st.state === 'error') el.textContent = ui('No se pudo cargar el traductor.');
}
const localMT = new LocalMT(showTrStatus);
const translator = new LiveTranslator(transcript, () => settings, {
  onProblem(kind) {
    const now = Date.now();
    if (kind === 'offline' || kind === 'error') { if (trNote && now - trNoteAt < 60000) return; }
    trNoteAt = now;
    const retry = { label: ui('Volver a intentar'), run: () => { translator.reset(); translator.catchUp(3); hideNote(); trNote = 0; } };
    if (kind === 'local') {
      showTrStatus({ state: 'error' });
      // Arreglo automático: el traductor empieza de cero con la próxima frase (descarta lo que quedó a medias).
      localMT.stop(); translator.local = localMT;
      trNote = showNote(ui('No se pudo cargar el traductor, así que las frases no se están traduciendo. Suele deberse a una descarga interrumpida o a poco espacio libre en el disco. Interpreter Pro lo vuelve a intentar con la siguiente frase.'),
        { help: 'traduccion', actions: [retry] });
      return;
    }
    if (kind === 'key') {
      trNote = showNote(ui('DeepL no aceptó la clave de la traducción, así que las frases no se están traduciendo. Revise que la clave esté completa en Ajustes > Traducción; la traducción se reanuda sola al corregirla.'),
        { help: 'traduccion', actions: [{ label: ui('Revisar la clave'), run: openTrSettings }] });
    } else if (kind === 'quota') {
      trNote = showNote(ui('Se agotaron los caracteres de este mes en su cuenta de DeepL, así que las frases no se están traduciendo. Interpreter Pro lo vuelve a intentar solo cada 30 minutos; también puede ampliar el plan en DeepL.'),
        { help: 'traduccion', actions: [retry] });
      clearTimeout(translator.quotaTimer);
      translator.quotaTimer = setTimeout(() => { translator.reset(); translator.catchUp(1); }, 30 * 60000);
    } else if (kind === 'offline') {
      trNote = showNote(ui('No se pudo conectar con DeepL para traducir. La transcripción sigue funcionando sin internet; la traducción se reanuda sola al volver la conexión.'),
        { help: 'traduccion', actions: [retry] });
    } else {
      trNote = showNote(ui('DeepL no pudo traducir una frase. Interpreter Pro sigue intentándolo con las siguientes.'), { help: 'traduccion', actions: [retry] });
    }
  },
  onOk() { if (trNote) { hideNote(trNote); trNote = 0; } },
  refine(line, text, base, ctx) { if (refineOn()) refiner.submit(line, text, base, ctx); },
}, {}, localMT);
// Traductor de Chrome (solo en Chrome 138+ del ordenador) y corrección con la tarjeta gráfica (js/tr-refiner.js).
const chromeMT = ChromeMT.supported() ? new ChromeMT() : null;
let chromeSt = null;
let refineGpu = false; // WebGPU con un adaptador real y fp16 (lo que necesitan los modelos en q4f16)
const refiner = new TrRefiner(transcript, showRefineStatus);
if (!REFINE_MODELS[settings.trModel]) settings.trModel = DEFAULTS.trModel;
refiner.setModel(settings.trModel);
const refineOn = () => settings.translate && settings.trRefine && refineGpu && settings.trEngine !== 'deepl';
function showRefineStatus(st) {
  if (bootRefineHook) bootRefineHook(st);
  const el = document.getElementById('tr-refine-status');
  if (!el) return;
  el.textContent = st.text || '';
  el.hidden = !st.text;
}
// Modelo que corrige la traducción: opción visible con la corrección activada, y sus datos en el interruptor.
function showRefineModel() {
  const row = document.getElementById('tr-model'), info = document.getElementById('tr-gpu-info');
  const m = REFINE_MODELS[settings.trModel] || REFINE_MODELS.gemma;
  if (row) row.hidden = !refineOn();
  if (info) info.textContent = ui`${m.name} la mejora ${m.delay} después. La primera vez descarga ${m.size}.`;
}
// Elige la traducción rápida: el traductor de Chrome si está descargado (o si se eligió y ya se pudo crear), si no
// Firefox Translations.
async function pickTrBase() {
  if (settings.trEngine === 'deepl') return;
  let base = localMT;
  if (chromeMT && (settings.trEngine === 'auto' || settings.trEngine === 'chrome')) {
    chromeSt = await ChromeMT.state();
    if (chromeSt.ready || (chromeMT.tr.en && chromeMT.tr.es)) base = chromeMT;
  }
  translator.local = base;
  if (base === localMT && settings.translate) { localMT.preload('en', 'es'); localMT.preload('es', 'en'); }
  showTrBase(base);
}
function showTrBase(base) {
  const info = document.getElementById('tr-base-info');
  const prep = document.getElementById('tr-chrome-prep');
  const chromeBtn = document.querySelector('[data-choice="trEngine"] [data-value="chrome"]');
  if (chromeBtn) chromeBtn.hidden = !chromeMT;
  if (info) {
    info.textContent = base === chromeMT
      ? ui('Traducción rápida: traductor integrado de Chrome (funciona sin conexión).')
      : chromeMT && settings.trEngine !== 'local' && chromeSt && chromeSt.possible
        ? ui('Traducción rápida: Firefox Translations. El traductor de Chrome es algo más preciso; pulse «Descargar el traductor de Chrome» para usarlo.')
        : ui('Traducción rápida: Firefox Translations (libre, sin conexión).');
  }
  if (prep) prep.hidden = !(chromeMT && base !== chromeMT && settings.trEngine !== 'local' && chromeSt && chromeSt.possible);
}
// Con la traducción ya activada, el traductor se prepara al abrir la página (pantalla de inicio, «boot»).
// Las dos correcciones con la tarjeta gráfica están siempre a la vista en el ordenador; sin una tarjeta compatible,
// el interruptor queda desactivado y dice por qué.
function showGpuRow(id, ok) {
  const row = document.getElementById(id);
  if (!row) return;
  row.querySelector('input').disabled = !ok;
  row.classList.toggle('na', !ok);
  for (const el of row.querySelectorAll('[data-gpu-ok]')) el.hidden = !ok;
  for (const el of row.querySelectorAll('[data-gpu-na]')) el.hidden = ok;
}
const refineGpuReady = capableGpu().then(async (ok) => {
  showGpuRow('asr-gpu', ok);
  if (ok && navigator.gpu) {
    try { const a = await navigator.gpu.requestAdapter(); refineGpu = !!(a && a.features.has('shader-f16')); } catch (e) { refineGpu = false; }
  }
  showGpuRow('tr-gpu', refineGpu);
  showRefineModel();
});
const views = new Set();
// Subtítulos del modo acoplado (en esta ventana, junto a los ajustes).
const dockView = new CaptionsView($('ws-captions'), transcript, settings);
views.add(dockView);

function showSetting(key) {
  const v = settings[key];
  for (const box of document.querySelectorAll(`[data-choice="${key}"]`)) {
    for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.value === String(v)));
  }
  if (key === 'source') {
    for (const el of document.querySelectorAll('[data-when-source]')) el.hidden = !el.dataset.whenSource.split(' ').includes(v);
    document.body.dataset.source = MOBILE ? 'mic' : v;
    if (floating) floating.doc.body.dataset.source = document.body.dataset.source;
  }
  if (key === 'newRecord') showStartLabels();
  if (['translate', 'trRefine', 'trModel'].includes(key)) showRefineModel();
  if (key === 'historyMode') {
    for (const el of document.querySelectorAll('[data-when-history]')) el.hidden = el.dataset.whenHistory !== v;
    showStartLabels();
  }
  if (key === 'translate' || key === 'lang' || key === 'langView') {
    for (const el of document.querySelectorAll('[data-when-translate]')) el.hidden = !settings.translate || ('trView' in el.dataset && splitLangs(settings));
    for (const el of document.querySelectorAll('[data-when-auto]')) el.hidden = settings.lang !== 'auto';
  }
  if (key === 'view') {
    for (const el of document.querySelectorAll('[data-when-view]')) el.hidden = el.dataset.whenView !== v;
  }
  if (key === 'theme') {
    for (const el of document.querySelectorAll('[data-when-theme]')) el.hidden = el.dataset.whenTheme !== v;
  }
  if (key === 'live') {
    for (const el of document.querySelectorAll('[data-when-live]')) el.hidden = !v;
  }
  for (const el of document.querySelectorAll(`[data-setting="${key}"]`)) {
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  if (key === 'techBar') showTechBar();
  const out = document.querySelector(`[data-out="${key}"]`);
  if (out) out.textContent = v;
}

// Vista previa de los subtítulos en Ajustes: las mismas clases y variables que los subtítulos reales.
function showCapPreview() {
  const root = document.getElementById('cap-preview');
  if (root) CaptionsView.prototype.applySettings.call({ root, follow: false }, settings);
}
// Ajustes de aspecto que devuelve «Restablecer el aspecto predeterminado» (no toca audio, idioma ni traducción).
// «Restablecer el aspecto predeterminado» (Ajustes › Subtítulos). Desde v1.11.0 no toca el texto en vivo, que pasó
// a Ajustes › Transcripción.
const CAP_LOOK = ['fontSize', 'fontFamily', 'bold', 'lineHeight', 'theme', 'textColor', 'bgColor', 'bgOpacity', 'showLangTags', 'showTimes', 'trScale'];

function setSetting(key, val) {
  settings[key] = val;
  showSetting(key);
  saveSettings();
  onSettingChanged(key);
}

// Idioma de la interfaz (js/i18n.js): se aplica recargando la página, nunca en medio de una sesión.
function showUiLang() {
  for (const b of document.querySelectorAll('[data-ui-lang]')) b.setAttribute('aria-pressed', String(b.dataset.uiLang === savedLang()));
}
function chooseUiLang(lang) {
  if (lang === savedLang() || !saveLang(lang)) return;
  showUiLang();
  if (running || starting) { if (lang !== UI_LANG) showNote(UI_LANG_NOTE[lang]); else hideNote(); } else location.reload();
}
// En el idioma elegido: es para quien lo acaba de pedir.
const UI_LANG_NOTE = {
  en: 'The app will switch to English when you end this session and reopen or reload the page.',
  es: 'La aplicación pasará al español cuando finalice esta sesión y vuelva a abrir o recargue la página.',
};

function bindSettings() {
  showUiLang();
  for (const b of document.querySelectorAll('[data-ui-lang]')) b.addEventListener('click', () => chooseUiLang(b.dataset.uiLang));
  // Botones de opción (los ajustes sencillos).
  for (const box of document.querySelectorAll('[data-choice]')) {
    const key = box.dataset.choice;
    box.setAttribute('role', 'group');
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-value]');
      if (!b || b.disabled) return;
      const t = typeof DEFAULTS[key];
      const val = t === 'number' ? Number(b.dataset.value) : t === 'boolean' ? b.dataset.value === 'true' : b.dataset.value;
      setSetting(key, val);
    });
  }
  for (const el of document.querySelectorAll('[data-setting]')) {
    const key = el.dataset.setting;
    el.addEventListener('input', () => {
      let val = el.type === 'checkbox' ? el.checked : el.value;
      if (el.type === 'range' || el.type === 'number') val = Number(val);
      settings[key] = val;
      showSetting(key);
      saveSettings();
      onSettingChanged(key);
    });
  }
  for (const key of Object.keys(DEFAULTS)) showSetting(key);
  showCapPreview();
  showEngine();
}

function showEngine() {
  for (const el of document.querySelectorAll('[data-when-engine]')) el.hidden = !el.dataset.whenEngine.split(' ').includes(settings.engine);
}

function onSettingChanged(key) {
  // Elegir un color a mano convierte la combinación en «Personalizados».
  if ((key === 'textColor' || key === 'bgColor') && settings.theme !== 'custom') { settings.theme = 'custom'; showSetting('theme'); saveSettings(); }
  views.forEach((v) => v.applySettings(settings));
  showCapPreview();
  if (['translate', 'deeplKey', 'trEs', 'trEngine', 'trRefine'].includes(key)) {
    translator.reset();
    if (key === 'deeplKey') showDeeplStatus(ui('Sin comprobar.'));
    // Al desactivar la corrección (o la traducción) se libera la tarjeta gráfica.
    if (!refineOn()) { refiner.stop(true); showRefineStatus({ text: '' }); }
    // Con la traducción desactivada, el traductor tampoco ocupa memoria.
    if (!settings.translate) localMT.stop();
    // Al activarla se prepara el traductor y se traducen también las últimas frases.
    if (settings.translate && settings.trEngine !== 'deepl') pickTrBase().then(() => { if (translator.active) translator.catchUp(3); });
    else if (translator.active) translator.catchUp(3);
  }
  if (key === 'trModel') {
    refiner.setModel(settings.trModel);
    const m = refiner.model;
    refineModelSaved(settings.trModel).then((saved) => {
      if (refiner.model === m && refiner.state === 'idle' && refineOn()) showRefineStatus({ text: saved ? ui`${m.name} se cargará con la próxima frase traducida.` : ui`${m.name} se descargará (${m.size}) con la próxima frase traducida; mientras tanto se usa la traducción rápida.` });
    });
  }
  applyFloatLook();
  if (['engine', 'mModel', 'model', 'device', 'lang'].includes(key)) asr.markStale();
  if (key === 'asrRefine' && !MOBILE && !TEST_MODE) {
    if (running || starting) setStatus(ui('El cambio de la corrección se aplicará la próxima vez que pulse Iniciar.'));
    else applyAsrRefine();
  }
  if (key === 'idlePause') engines.kroko.setIdlePause(settings.idlePause);
  if (key === 'theme' && THEMES[settings.theme]) {
    Object.assign(settings, THEMES[settings.theme]);
    showSetting('textColor'); showSetting('bgColor');
    saveSettings();
    views.forEach((v) => v.applySettings(settings));
    showCapPreview();
    applyFloatLook();
  }
  if (key === 'engine') {
    showEngine();
    // "Rápido y preciso" en un PC con tarjeta gráfica usa el Whisper más preciso (large-v3-turbo).
    if (settings.engine === 'hybrid' && settings.model !== 'turbo') {
      capableGpu().then((ok) => { if (ok && settings.engine === 'hybrid') setSetting('model', 'turbo'); });
    }
  }
  if (key === 'model' && settings.model === 'turbo') $('turbo-hint').hidden = true;
  if (key === 'winWidth' || key === 'winHeight') {
    for (const f of floats()) try { f.win.resizeTo(settings.winWidth, settings.winHeight); } catch (e) { /* algunos navegadores no lo permiten */ }
  }
  if (['source', 'micDeviceId', 'sysDeviceId'].includes(key)) { showSysChoice(); syncToggle(); }
  if (key === 'micDeviceId' && cableDlg.open && cablePage === 3) runCableCheck();
  if (key === 'langView' && settings.langView === 'windows' && settings.view !== 'floating' && !MOBILE) setSetting('view', 'floating');
  if (key === 'view') applyView();
  if (key === 'view') showHome();
  if (key === 'langView' && floating) floating.wantSecond = true;
  if (key === 'langView' || key === 'lang') applyLangView();
  if (key === 'lang') applyLang();
  if (key === 'historyMode') { syncToggle(); if (!running) setStatus(''); historyUI.refresh(); }
  if (key === 'recDays') purgeOlderThan(Number(settings.recDays)).then((n) => n && historyUI.refresh());
  if (key === 'source' && running) setStatus(ui('La nueva fuente de audio se aplicará en la próxima sesión.'));
}

// ---------- Estado y medidores ----------
// El estado se muestra en la portada, en la barra del modo acoplado y en la ventana flotante.
function setStatus(msg, kind = '') {
  if (paused && kind === 'on') { msg = ui('En pausa'); kind = 'paused'; } // mientras no se escucha, nada debe decir que sí
  if (recording && !recording.text && kind === 'on') msg = ui`● Grabando · ${msg}`;
  for (const s of document.querySelectorAll('[data-status]')) {
    s.textContent = msg;
    s.dataset.kind = kind;
    s.title = msg;
  }
  if (floating) floating.status.textContent = msg;
}
// Barra de progreso de la descarga (null la oculta).
function setProgress(v) {
  for (const p of document.querySelectorAll('[data-progress]')) {
    p.hidden = v == null;
    if (v != null) p.value = v;
  }
}

function renderMeters(levels, active) {
  const targets = [document];
  if (floating && floating.doc !== document) targets.push(floating.doc);
  for (const d of targets) {
    for (const kind of ['mic', 'system']) for (const box of d.querySelectorAll(`[data-meter="${kind}"]`)) {
      const on = active && kind in levels;
      // Solo se toca lo que cambia a la vista (pasos del 5 %): cada cambio obliga a redibujar.
      const lvl = on ? (Math.round(levels[kind] * 20) / 20).toFixed(2) : '0';
      if (box.style.getPropertyValue('--lvl') !== lvl) box.style.setProperty('--lvl', lvl);
      if (box.dataset.on === String(on)) continue;
      box.dataset.on = String(on);
      box.title = on ? (kind === 'mic' ? ui('Capturando el micrófono') : ui('Capturando el sonido del equipo')) : ui('Inactivo');
    }
  }
}

// ---------- Motor de reconocimiento ----------
// Cada motor vive en su propio Web Worker. En el ordenador, Kroko (StreamEngine) escribe el texto en vivo y la frase
// definitiva; con una tarjeta gráfica rápida, Whisper large-v3-turbo corrige cada frase (ver corrector). En el teléfono,
// o si Kroko no puede cargarse, Moonshine transcribe frase por frase. Parakeet solo se usa en el modo de pruebas.
const downloads = {}; // progreso de descarga de todos los motores
let bootTrHook = null, bootRefineHook = null;
// Descarga del modelo de la tarjeta gráfica que empezó la pantalla de inicio: la corrección espera a que termine
// en lugar de descargar los mismos archivos otra vez.
let bootGpuDownload = null;
const engineInfo = {};

// Mensajes de progreso de la descarga y de estado, comunes a todos los motores. Devuelve true si lo atendió.
// Motores cuyo modelo ya estaba guardado en este equipo: su progreso es la lectura del disco, no una descarga.
const fromDisk = {};
// Pantalla de inicio: recibe también el progreso de las descargas (ver «boot», al final).
let bootHook = null;
function loadMessage(kind, m) {
  if (bootHook) bootHook(kind, m);
  // ¿El modelo ya estaba descargado? (Whisper lo comprueba antes de cargarse, ver asr-worker.js.)
  if (m.type === 'cache') {
    fromDisk[kind] = !!m.cached;
    if (!m.cached && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    return true;
  }
  if (m.type === 'stored') {
    // El navegador no guardó el modelo (disco lleno o almacenamiento restringido): se descargaría en cada sesión.
    if (!m.ok) {
      showNote(ui('El modelo de alta precisión se descargó, pero el navegador no pudo guardarlo en este equipo (suele deberse a poco espacio libre en el disco o a la navegación privada), así que se descargaría de nuevo en cada sesión. Interpreter Pro ya pidió al navegador almacenamiento permanente; libere espacio en el disco si el aviso se repite.'), { help: 'descarga' });
    }
    return true;
  }
  if (m.type === 'warn-quiet') { console.warn(m.message); return true; }
  // La corrección con la tarjeta gráfica se prepara en segundo plano, con los subtítulos ya en marcha: su
  // progreso se muestra junto al nombre del modelo, sin tapar el estado («Escuchando…»).
  if (kind === 'whisper' && corrector.state === 'loading' && (m.type === 'progress' || m.type === 'status')) {
    corrector.progress(m);
    return true;
  }
  if (m.type === 'progress') {
    if (m.file) downloads[kind + m.file] = { loaded: m.loaded, total: m.total };
    const all = Object.values(downloads);
    const loaded = all.reduce((x, f) => x + f.loaded, 0);
    const total = all.reduce((x, f) => x + f.total, 0);
    setStatus(fromDisk[kind]
      ? ui`Cargando el modelo guardado en este equipo: ${mb(loaded)} de ${mb(total)}. No se descarga de nuevo.`
      : ui`Descargando los modelos: ${mb(loaded)} de ${mb(total)}. Esta descarga solo se realiza la primera vez.`, 'busy');
    setProgress(total ? loaded / total : 0);
    return true;
  }
  if (m.type === 'status') { setStatus(m.message, 'busy'); return true; }
  if (m.type === 'warn') { showNote(m.message, { help: 'tarjeta-grafica' }); return true; }
  return false;
}

// Error al cargar un motor. Si la causa fue la descarga (conexión cortada tras varios intentos, ver download.js),
// lleva download = { file, host, reason } para explicarlo con claridad.
function loadError(m) {
  const e = new Error(m.message);
  if (m.download) e.download = { file: m.file || '', host: m.host || '', reason: m.reason || m.message };
  // Otros fallos de red sin más datos («Failed to fetch» en Chrome y Edge, «NetworkError» en Firefox,
  // «Load failed» en Safari) también son de descarga.
  else if (/failed to fetch|network ?error|load failed/i.test(m.message || '')) e.download = { file: '', host: '', reason: ui('la conexión se interrumpió') };
  return e;
}
// «(archivo encoder_model_fp16.onnx de huggingface.co)», si se conoce.
const fileNote = (d) => (d.file ? ui` (archivo ${d.file}${d.host ? ui` de ${d.host}` : ''})` : '');

// Con más de estos segundos de audio esperando, las frases finales se transcriben en modo ligero.
const LIGHT_BACKLOG = 2;
class Engine {
  constructor(kind) { this.kind = kind; this.worker = null; this.ready = false; this.loading = null; this.loadedKey = ''; this.busy = false; this.queue = []; }
  key() {
    if (this.kind === 'parakeet') return 'parakeet';
    return this.kind === 'whisper'
      ? `whisper|${settings.model}|${settings.device}`
      // Moonshine carga siempre los dos idiomas (inglés y español en paralelo).
      : `moonshine|${settings.mModel}`;
  }
  stale() { return this.loadedKey && this.loadedKey !== this.key(); }
  stop() {
    if (this.worker) this.worker.terminate();
    this.worker = null; this.ready = false; this.loading = null; this.loadedKey = '';
    if (this.benchWaiter) { this.benchWaiter(null); this.benchWaiter = null; }
  }
  // Repite la prueba de velocidad de la carga (una frase de 3 s) con el modelo ya listo. Devuelve los ms, o null.
  bench() {
    if (!this.ready || !this.worker || this.busy || this.benchWaiter) return Promise.resolve(null);
    return new Promise((resolve) => {
      const t = setTimeout(() => { if (this.benchWaiter === done) this.benchWaiter = null; resolve(null); }, 30000);
      const done = (ms) => { clearTimeout(t); resolve(ms); };
      this.benchWaiter = done;
      this.worker.postMessage({ type: 'bench' });
    });
  }
  load() {
    const key = this.key();
    if (this.ready && this.loadedKey === key) return Promise.resolve();
    if (this.loading && this.loadingKey === key) return this.loading;
    if (this.worker) this.worker.terminate();
    this.ready = false; this.busy = false; this.queue = [];
    const file = { whisper: './asr-worker.js', moonshine: './moonshine-worker.js', parakeet: './parakeet-worker.js' }[this.kind];
    this.worker = new Worker(new URL(file, import.meta.url), workerOpts());
    this.loadingKey = key;
    this.loading = new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const m = e.data;
        if (loadMessage(this.kind, m)) return;
        if (m.type === 'bench') { this.benchParts = m.parts || null; const w = this.benchWaiter; this.benchWaiter = null; if (w) w(m.ms); return; }
        if (m.type === 'ready') {
          this.ready = true; this.loadedKey = key; this.loading = null; this.device = m.device; this.warmMs = m.warmMs; this.warmParts = m.warmParts || null; this.threads = m.threads;
          // En GPU se indica cuál y si admite fp16 (sin fp16, el codificador de turbo va en fp32: el doble de lento).
          const gpu = m.device === 'webgpu' && m.gpu ? ` (${[m.gpu.name, m.gpu.f16 ? 'fp16' : ui('sin fp16')].filter(Boolean).join(', ')})` : '';
          engineInfo[this.kind] = `${labelOf(m.model)} en ${m.device === 'webgpu' ? 'GPU' : 'CPU'}${gpu}${m.threads > 1 ? ui` (${m.threads} hilos)` : ''}`;
          resolve();
        } else if (m.type === 'error' && !this.ready) {
          // Error al cargar (por ejemplo, sin memoria suficiente para el modelo).
          this.loading = null; this.worker.terminate(); this.worker = null;
          reject(loadError(m));
        } else if (m.type === 'result' || m.type === 'error') {
          this.busy = false; this.busyFinal = 0; this.jobAt = 0;
          if (this.kind === 'whisper') corrector.result(m.type === 'result');
          if (m.type === 'result' && m.seconds > 1) this.rtf = this.rtf == null ? m.ms / 1000 / m.seconds : 0.7 * this.rtf + 0.3 * (m.ms / 1000 / m.seconds);
          if (m.type === 'error') {
            console.error(m.message);
            // Un error de la corrección con la tarjeta gráfica no detiene nada: esa frase se queda con Kroko, y si se
            // repite, el modelo se vuelve a cargar solo (corrector.result).
            if (this.kind === 'whisper') { /* sin aviso: se corrige solo */ }
            else transcriptionError(m.message);
            if (m.kind === 'final' || m.kind === 'parts') onResult({ ...m, type: 'result', text: '', lang: '', failed: true }, this.kind);
          } else onResult(m, this.kind);
          this.pump();
        }
      };
      this.worker.onerror = (e) => {
        // El proceso del modelo se cerró con el modelo ya cargado (por ejemplo, sin memoria): antes nadie lo notaba
        // y la corrección dejaba de llegar sin aviso. Ahora se vuelve a cargar solo.
        if (this.ready) {
          if (this.kind === 'whisper' && gpuProfile()) corrector.restart(ui('el proceso del modelo se cerró'));
          else transcriptionError(e.message || ui('el proceso del modelo se cerró'), this);
          return;
        }
        this.loading = null; reject(new Error(e.message || ui('No se pudo iniciar el motor de reconocimiento.')));
      };
    });
    this.worker.postMessage({
      type: 'load', lang: settings.lang, devicePref: settings.device,
      // Deja un núcleo libre para el audio y la página; más de 8 hilos apenas acelera.
      threads: Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)),
      modelKey: this.kind === 'whisper' ? settings.model : settings.mModel,
    });
    return this.loading;
  }
  // Las frases cerradas tienen prioridad; la línea en vivo solo se calcula si no hay nada pendiente.
  submitFinal(seg, audio, hint) {
    this.queue = this.queue.filter((j) => !(j.kind === 'live' && j.segment === seg.id));
    // Si ya hay frases esperando (el motor va más lento que el habla, como en un teléfono), esta se transcribe
    // en modo ligero para que la cola no crezca y el texto siga llegando en tiempo real.
    const light = this.backlog() > LIGHT_BACKLOG || (this.rtf != null && this.rtf > 0.6);
    this.queue.push({ kind: 'final', segment: seg.id, audio, hint, light, lang: settings.lang });
    this.pump();
  }
  // Frase con dos idiomas: Whisper transcribe cada tramo con su idioma (ver splitPieces). Va delante de las frases
  // en espera, porque su frase ya tiene la versión de Kroko y solo espera esto.
  submitParts(id, audio, pieces) {
    this.queue.unshift({ kind: 'parts', segment: id, audio, pieces });
    this.pump();
  }
  // Turno completo (ver js/turns.js): va detrás de las frases. Si se acumulan, los turnos viejos se dejan como están.
  submitTurn(id, audio, lang) {
    const old = this.queue.filter((j) => j.turn);
    if (old.length >= 2) { this.queue.splice(this.queue.indexOf(old[0]), 1); sentTurns.delete(old[0].segment); }
    this.queue.push({ kind: 'parts', turn: true, segment: id, audio, pieces: [{ from: 0, to: audio.length, lang }] });
    this.pump();
  }
  // Segundos de audio de frases finales que esperan o se están procesando.
  backlog() {
    return this.queue.reduce((t, j) => t + (j.kind === 'final' ? j.audio.length / 16000 : 0), 0) + (this.busyFinal || 0);
  }
  submitLive(seg, audio) {
    if (!this.ready || this.busy || this.queue.length) return false;
    this.queue.push({ kind: 'live', segment: seg.id, audio });
    this.pump();
    return true;
  }
  pump() {
    if (!this.ready || this.busy || !this.queue.length) return;
    const job = this.queue.shift();
    this.busy = true; this.jobAt = performance.now();
    this.busyFinal = job.kind === 'final' ? job.audio.length / 16000 : 0;
    // Una frase que ya esperaba en la cola pasa a modo ligero si la cola sigue llena.
    const light = job.light || (job.kind === 'final' && this.backlog() - this.busyFinal > LIGHT_BACKLOG);
    this.worker.postMessage({ type: 'transcribe', kind: job.kind, segment: job.segment, audio: job.audio, lang: job.lang || settings.lang, hint: job.hint, pieces: job.pieces, light }, [job.audio.buffer]);
  }
}

// Kroko: dos modelos en streaming (inglés y español), cada uno en su Web Worker, que reciben el audio sin cortes.
// El texto aparece mientras se habla (bloques de 1,28 s). Al cerrarse cada frase (detector de voz), su texto se da
// por definitivo cuando los dos modelos ya procesaron el audio hasta un poco después del final, y se elige el
// idioma con lo que escribió cada modelo (ver js/kroko.js). Es el motor de los ordenadores sin tarjeta gráfica.
// Si el equipo no da abasto y se juntan más de LATE_S segundos de audio por procesar, los modelos se saltan lo atrasado y
// siguen por lo más reciente (petición del usuario, 22-12-2026: en su portátil de 2 núcleos el retraso se acumuló hasta
// 173 s). STOP_S: lo que se espera al detener.
const LATE_S = 1.3, STOP_S = 3;
const slowdown = new Slowdown();
const windowPlace = () => placeOf([document, floating && floating.doc, floatingEs && floatingEs.doc].filter(Boolean));
class StreamEngine {
  constructor() { this.kind = 'kroko'; this.workers = {}; this.ready = false; this.loading = null; this.loadedKey = ''; this.dual = null; this.synced = {}; this.ends = new Map(); this.lag = { en: 0, es: 0 }; }
  key() { return 'kroko'; }
  stale() { return false; }
  stop() {
    for (const w of Object.values(this.workers)) w.terminate();
    this.workers = {}; this.ready = false; this.loading = null; this.loadedKey = ''; this.dual = null; this.late = 0;
    this.settle();
  }
  // Frases cerradas que los modelos ya no van a terminar (reinicio o parada a mitad): se dan por definitivas con el
  // texto provisional que se ve, para que no se queden atenuadas ni se pierdan.
  settle() {
    const ends = [...this.ends];
    this.ends.clear();
    for (const [id, info] of ends) {
      const line = transcript.findPending(id);
      const text = line ? line.text : '', lang = line ? line.lang : '';
      onResult({ type: 'result', kind: 'final', segment: id, text, lang, parts: [{ text, lang }], ms: performance.now() - info.at, seconds: info.seconds, stream: true }, 'kroko');
    }
  }
  // Un modelo falló o su proceso se cerró: los dos se vuelven a cargar (están guardados en el equipo).
  fault(w, message) {
    if (!this.ready || !Object.values(this.workers).includes(w)) return;
    console.error(message);
    transcriptionError(message, this);
  }
  load() {
    if (this.ready) return Promise.resolve();
    if (this.loading) return this.loading;
    this.loading = Promise.all(['en', 'es'].map((lang) => new Promise((resolve, reject) => {
      const w = new Worker(new URL('./kroko-worker.js', import.meta.url), workerOpts());
      this.workers[lang] = w;
      w.onmessage = (e) => {
        const m = e.data;
        if (loadMessage(this.kind, m)) return;
        if (m.type === 'ready') { resolve(); return; }
        if (m.type === 'error' && !this.ready) { reject(loadError(m)); return; }
        if (m.type === 'error') { this.fault(w, m.message); return; }
        if (m.type === 'tokens') this.onTokens(m);
      };
      w.onerror = (e) => { if (this.ready) this.fault(w, e.message || ui('el proceso del modelo se cerró')); else reject(new Error(e.message || ui('No se pudo iniciar el motor de reconocimiento.'))); };
      w.postMessage({ type: 'load', lang, threads: krokoThreads(lang) });
    }))).then(() => {
      this.ready = true; this.loadedKey = 'kroko'; this.loading = null; this.device = 'wasm';
      engineInfo.kroko = ui('Kroko (inglés y español en vivo) en CPU');
    }, (err) => { this.stop(); throw err; });
    return this.loading;
  }
  // Nueva secuencia: los modelos empiezan desde cero y el tiempo cuenta desde la siguiente muestra.
  // resume: se reanuda la misma sesión tras una pausa (las mediciones de Información técnica se conservan).
  reset(resume = false) {
    this.settle();
    clearTimeout(this.stopTimer);
    if (!resume) { this.gaps = { en: 0, es: 0 }; slowdown.reset(); recentLangs.length = 0; }
    segmenter.hold = false;
    this.dual = new DualStream(); this.base = segmenter.total + segmenter.pending.length; this.fed = 0;
    this.synced = { en: false, es: false }; this.lag = { en: 0, es: 0 };
    this.gate = new SilenceGate({ enabled: settings.idlePause !== false });
    for (const w of Object.values(this.workers)) w.postMessage({ type: 'reset' });
  }
  // Antes del detector de frases: el bloque va a los modelos, salvo que estén en pausa (silencio largo).
  feed(samples) {
    if (!this.ready || !this.dual) return;
    this.setLate();
    const block = this.gate ? this.gate.take(samples) : samples;
    if (block) this.send(block);
  }
  // Con tarjeta gráfica no se salta nada: Whisper corrige cada frase con su audio completo. Con Live Captions tampoco:
  // el texto en vivo no depende de estos modelos.
  setLate() {
    const late = settings.engine === 'kroko' && !lcActive() ? LATE_S : 0;
    if (late === this.late) return;
    this.late = late;
    for (const w of Object.values(this.workers)) w.postMessage({ type: 'late', seconds: late });
  }
  send(samples) {
    this.fed += samples.length;
    for (const w of Object.values(this.workers)) w.postMessage({ type: 'audio', samples });
  }
  // Después del detector de frases, con el mismo bloque: pausa tras unos segundos sin voz (sin frases abiertas ni
  // pendientes) o reanuda en cuanto vuelve la voz, enviando primero el audio guardado. Los modelos solo cuentan el
  // audio recibido, así que las muestras que no se enviaron se suman a `base` antes de cerrar la siguiente frase.
  watch(samples) {
    if (!this.ready || !this.dual || !this.gate) return;
    this.resumed(this.gate.update(samples, { open: !!segmenter.seg, busy: this.dual.pending.length > 0, thr: segmenter.thr() }));
  }
  resumed(r) {
    if (!r) return;
    if (r.reset) {
      // Secuencia nueva desde el primer bloque guardado: los modelos empiezan desde cero y su tiempo vuelve a contar
      // desde ahí. No queda ninguna frase pendiente (solo se pausa sin ellas); se conserva el idioma de la última.
      // Las piezas que aún lleguen de la secuencia anterior se ignoran hasta que cada modelo confirma el reinicio.
      this.base += this.fed + r.skipped; this.fed = 0;
      this.dual = new DualStream().follow(this.dual);
      this.synced = { en: false, es: false }; this.lag = { en: 0, es: 0 };
      for (const w of Object.values(this.workers)) w.postMessage({ type: 'reset' });
    } else this.base += r.skipped;
    for (const b of r.blocks) this.send(b);
  }
  // Segundos de audio que se saltó en esta sesión el modelo más atrasado.
  get jumped() { return this.gaps ? Math.max(this.gaps.en, this.gaps.es) : 0; }
  get paused() { return !!(this.gate && this.gate.paused); }
  // Activar o desactivar la pausa durante la escucha; al desactivarla, los modelos reanudan al momento.
  setIdlePause(on) {
    if (!this.gate) return;
    this.gate.enabled = on;
    if (!on) this.resumed(this.gate.resume());
  }
  // Segundos (en el tiempo de los modelos) en que empieza el audio de una frase: sirve para cortar ese audio donde
  // Kroko vio un cambio de idioma.
  phraseStart(seg) { return this.dual ? (seg.start - this.base) / 16000 : null; }
  // Momento (reloj de la página, ms) en que se oyó el segundo t de los modelos: el mismo reloj que Live Captions.
  pageTime(t) { return segClock.now - (segClock.head - (this.base + t * 16000)) / 16; }
  // Frase cerrada por el detector de voz.
  endPhrase(seg) {
    if (!this.dual) return;
    const end = Math.max(0, (seg.end - this.base) / 16000);
    // lang: el idioma elegido al cerrarse la frase; si se cambia después, esta frase no se pierde.
    this.ends.set(seg.id, { at: performance.now(), seconds: seg.length / 16000, lang: settings.lang });
    this.dual.endPhrase(seg.id, end);
    this.deliver();
  }
  onTokens(m) {
    if (!this.dual) return;
    // Se ignoran las piezas de la secuencia anterior hasta que el modelo confirma el reinicio.
    if (m.reset) { this.synced[m.lang] = true; return; }
    if (!this.synced[m.lang]) return;
    // El modelo iba atrasado y se saltó un tramo: se señala si había voz.
    if (m.ms) slowdown.block(windowPlace(), m.ms, 1.28);
    if (m.gap && this.dual.skip(m.gap.from, m.gap.to, !!segmenter.seg || this.dual.pending.length > 0, m.lang)) {
      slowdown.skipped(windowPlace(), m.gap.to - m.gap.from); this.gaps[m.lang] += m.gap.to - m.gap.from;
      // Un celular que no da abasto usa el modelo ligero la próxima vez que se abra la aplicación.
      if (PHONE_KROKO && !this.told && this.jumped > 15) {
        this.told = true; phoneTooSlow();
        showNote(ui('Este celular no da abasto con el modelo de máxima precisión y se están perdiendo palabras. La próxima vez que abra la aplicación se usará el modelo ligero.'));
      }
    }
    this.dual.add(m.lang, m.toks, m.until);
    // Falta procesador: el modelo del idioma que no se está hablando le deja sitio al otro.
    const ease = this.late ? this.dual.relief(this.fed / 16000, m.ms) : null;
    if (ease) this.workers[ease.lang].postMessage({ type: 'skip', to: ease.to });
    // Retraso del modelo respecto al audio recibido (crece si la CPU no da abasto).
    this.lag[m.lang] = Math.max(0, this.fed / 16000 - m.until);
    if (m.ms) this.rtf = this.rtf == null ? m.ms / 1280 : 0.8 * this.rtf + 0.2 * (m.ms / 1280);
    this.deliver();
    let live = segmenter.seg ? this.dual.live() : null;
    const mem = m.lang === 'en' && m.ms && this.workers.es ? this.dual.memory(live) : null;
    if (mem) this.workers.es.postMessage({ type: 'memory', ...mem });
    let liveId = segmenter.seg && segmenter.seg.id;
    // Mientras se dicta un dato, una pausa corta no parte la frase.
    const last = transcript.lines[transcript.lines.length - 1];
    segmenter.hold = !!live && midDictation(live.text, live.lang, last && Date.now() - last.t < 20000 ? last.text : '');
    // En un equipo lento la frase puede cerrarse antes de que lleguen sus palabras: se muestran según llegan, sin
    // esperar a la versión definitiva. Con tarjeta gráfica no: la versión de Whisper puede llegar antes que la de Kroko y
    // la frase ya estaría en su sitio.
    if (settings.live && settings.engine === 'kroko' && !lcActive()) {
      let late = null; // la más antigua que aún no tiene línea
      for (const p of this.dual.waiting()) {
        const line = transcript.findPending(p.id);
        const only = (this.ends.get(p.id) || settings).lang;
        if (only !== 'auto' && p.lang !== only) continue;
        if (line) { if (p.text) transcript.revise(line, clean(p.text), p.lang); continue; }
        if (late && !late.text) break; // en orden: no se adelanta a una frase anterior todavía sin palabras
        if (late && p.text) transcript.addPending(late.id, clean(late.text), late.lang);
        if (!late || p.text) late = p;
      }
      if (late && live && live.text && late.text) transcript.addPending(late.id, clean(late.text), late.lang);
      else if (late) { live = late.text ? late : null; liveId = late.id; }
    }
    if (settings.live && live) {
      // Con Live Captions escribiendo el texto en vivo, nuestro motor solo indica el idioma de la frase en curso.
      if (lcActive()) {
        if (wordsOf(live.text).length >= 3) { lcHybrid.hint = live.lang; lcOther = settings.lang !== 'auto' && live.lang !== settings.lang; }
        // Cambio de idioma dentro de la frase en curso: cada tramo con la instancia de Live Captions de su idioma.
        const ps = settings.lang === 'auto' && live.parts && live.parts.length > 1 && live.parts.every((x, i) => !i || typeof x.at === 'number') ? live.parts : null;
        lcHybrid.hintParts = ps && ps.map((x, i) => ({ lang: x.lang, at: i ? this.pageTime(x.at - SPLIT_SHIFT) : null }));
        lcRender();
        return;
      }
      const text = clean(live.text);
      liveSeg = liveId;
      // Con un solo idioma elegido, el texto en el otro idioma no se muestra (ni queda el anterior).
      if (settings.lang !== 'auto' && live.lang !== settings.lang) transcript.setLive('', '');
      else transcript.setLive(text, live.lang);
    }
  }
  // margin: segundos que los modelos deben haber escuchado después de la frase.
  deliver(margin) {
    for (const p of this.dual.ready(margin)) {
      const info = this.ends.get(p.id) || { at: performance.now(), seconds: 0, lang: settings.lang };
      this.ends.delete(p.id);
      // Una frase que cambia de idioma llega en partes (una línea por idioma); con un solo idioma elegido
      // solo se conservan las partes de ese idioma.
      noteLangs(p.parts);
      const parts = info.lang === 'auto' ? p.parts : p.parts.filter((x) => x.lang === info.lang);
      const text = parts.map((x) => x.text).join(' ');
      onResult({ type: 'result', kind: 'final', segment: p.id, text, lang: parts.length ? parts[0].lang : p.lang, parts, ms: performance.now() - info.at, seconds: info.seconds, stream: true }, 'kroko');
    }
  }
  // Al detener: un poco de silencio para que los modelos terminen la última frase.
  // Si estaban en pausa, primero reanudan (con el audio guardado) y después reciben el silencio final.
  flush() {
    if (!this.ready || !this.dual) return;
    if (this.gate) this.resumed(this.gate.resume());
    for (let i = 0; i < 16; i++) this.send(new Float32Array(1600));
    // Lo que no esté escrito enseguida se descarta: al detener no debe seguir saliendo texto atrasado.
    clearTimeout(this.stopTimer);
    if (settings.engine === 'kroko') this.stopTimer = setTimeout(() => this.finish(), STOP_S * 1000);
  }
  finish() {
    if ((running && !paused) || !this.dual) return;
    this.dual.trim();
    this.deliver(-Infinity);
    this.dual = null;
    for (const w of Object.values(this.workers)) w.postMessage({ type: 'reset' });
  }
}

const engines = { moonshine: new Engine('moonshine'), whisper: new Engine('whisper'), parakeet: new Engine('parakeet'), kroko: new StreamEngine() };
// Kroko escucha sin cortes en todos los ordenadores: sin tarjeta gráfica (motor «kroko») y con ella («hybrid»,
// donde además Whisper corrige cada frase en la GPU). El texto en vivo nunca depende de la tarjeta gráfica.
const streaming = () => settings.engine === 'kroko' || (settings.engine === 'hybrid' && !MOBILE);
const gpuProfile = () => settings.engine === 'hybrid' && !MOBILE;
const asr = {
  // Qué motor escribe el texto provisional y cuál la frase final, según el modo elegido.
  live() { return engines[streaming() ? 'kroko' : settings.engine === 'parakeet' ? 'parakeet' : settings.engine === 'whisper' ? 'whisper' : 'moonshine']; },
  final() { return engines[settings.engine === 'kroko' ? 'kroko' : settings.engine === 'parakeet' ? 'parakeet' : settings.engine === 'moonshine' ? 'moonshine' : 'whisper']; },
  markStale() { if (this.live().stale() || this.final().stale()) setStatus(ui('El nuevo modelo se cargará al iniciar.')); },
  async load() {
    try { await this.loadNeeded(); } catch (e) {
      if (!['parakeet', 'kroko'].includes(settings.engine) && !gpuProfile()) throw e;
      // Si el modelo no puede cargarse (memoria insuficiente, navegador sin soporte, descarga fallida), se usa
      // Moonshine, más ligero, en esta sesión. La próxima vez se vuelve a intentar.
      console.warn(settings.engine, 'no disponible:', e);
      const wanted = settings.engine;
      settings.engine = 'moonshine';
      // «Reintentar»: vuelve al modelo de máxima precisión y empieza de nuevo (lo ya descargado sigue en la caché).
      const retry = { label: ui('Reintentar con el modelo de máxima precisión'), run: async () => { hideNote(); if (running) stop(); settings.engine = wanted; await start(); } };
      showNote(e.download
        ? ui`No se pudo completar la descarga del modelo de reconocimiento: ${e.download.reason}${fileNote(e.download)}. Se utiliza el modelo ligero en esta sesión; la descarga se reintentará sola la próxima vez que pulse Iniciar y continuará donde quedó.`
        : ui('No se pudo cargar el modelo de máxima precisión en este equipo; se utiliza el modelo ligero en esta sesión. Detalle: ') + (e.message || e),
      { help: e.download ? 'descarga' : 'error-transcripcion', actions: [retry] });
      await this.loadNeeded();
    }
  },
  async loadNeeded() {
    const gpu = gpuProfile();
    const need = new Set(gpu ? [engines.kroko, engines.whisper] : [this.live(), this.final()]);
    for (const e of Object.values(engines)) if (!need.has(e) && (e.worker || (e.workers && Object.keys(e.workers).length))) { e.stop(); delete engineInfo[e.kind]; }
    // Si se detuvo Whisper mientras cargaba, la corrección debe poder empezar otra vez cuando se vuelva a activar.
    if (!gpu && ['loading', 'testing', 'ready'].includes(corrector.state)) { corrector.state = 'idle'; corrector.flush(); }
    if (gpu) {
      // Perfil con tarjeta gráfica: se empieza en cuanto Kroko está listo. Whisper se prepara en segundo plano
      // (la primera vez descarga unos 1,4 GB) y corrige las frases desde que termina, si la GPU es lo bastante rápida.
      await engines.kroko.load();
      if (bootGpuDownload) bootGpuDownload.then(() => { if (running || starting) corrector.start(); }); else corrector.start();
    } else await Promise.all([...need].map((e) => e.load()));
    setProgress(null);
    showEngineInfo();
  },
  // hint: { lang, text } que el texto en vivo mostraba al cerrarse la frase.
  submitFinal(seg, audio, hint) {
    if (streaming()) {
      // La corrección se registra antes de cerrar la frase en Kroko, para que su versión la encuentre.
      if (gpuProfile() && corrector.active()) {
        turns.hear(seg.id, audio.slice(), engines.kroko.phraseStart(seg));
        if (corrector.wants(audio)) corrector.submit(seg, audio, hint);
      }
      engines.kroko.endPhrase(seg);
      return;
    }
    this.final().submitFinal(seg, audio);
  },
  submitLive(seg, audio) { return streaming() ? false : this.live().submitLive(seg, audio); },
};

function showEngineInfo() {
  const el = $('engine-info');
  if (gpuProfile()) {
    const t = corrector.stats, n = t.whisper + t.kroko + t.skipped;
    const share = n ? ui`; texto final de Whisper en ${t.whisper} de ${n} frases${t.skipped ? ui` (${t.skipped} sin tiempo para corregir)` : ''}${t.turns ? ui`; ${t.turns} turnos completos corregidos` : ''}` : '';
    const c = corrector.state === 'ready' ? ui`corrección con ${engineInfo.whisper}${corrector.mode === 'deferred' ? ui`, diferida (prueba: ${secs(corrector.testMs)} s por frase; ${partsText(corrector.parts)})` : ''}${share}`
      : corrector.state === 'loading' ? ui`corrección con la tarjeta gráfica: ${corrector.note || ui('preparando el modelo…')}`
      : corrector.state === 'testing' ? ui('corrección con la tarjeta gráfica: repitiendo la prueba de velocidad…')
      : ui`sin corrección de la tarjeta gráfica${corrector.why ? ` (${corrector.why})` : ''}`;
    el.textContent = ui`Modelo ${engineInfo.kroko || 'Kroko'} · ${c}`;
  } else if (settings.engine === 'hybrid') {
    el.textContent = ui`En vivo: ${engineInfo[asr.live().kind]} · Frase final: ${engineInfo.whisper}`;
  } else el.textContent = ui`Modelo ${engineInfo[asr.live().kind]}`;
}

// ---------- Corrección con la tarjeta gráfica ----------
// Perfil con tarjeta gráfica (desde la v1.0.0-rc.14): Kroko escribe el texto en vivo y la frase definitiva igual
// que en un ordenador sin GPU, y Whisper large-v3-turbo (el modelo de Vibe) vuelve a transcribir cada frase en
// la GPU. Si su versión coincide razonablemente con la de Kroko (ver chooseFinal), la sustituye.
// Antes, Parakeet escribía el texto en vivo en la CPU y cada frase esperaba a Parakeet y a Whisper: en un equipo
// con buena CPU y gráfica integrada, o con CPU modesta y tarjeta gráfica, uno de los dos frenaba todo.
// Velocidad mínima: la prueba de una frase de 3 s al cargar (warmMs) debe tardar menos de SLOW_GPU_MS.
// Una sola prueba lenta no basta para descartar la tarjeta gráfica (v1.3.0): justo al cargar, el equipo aún está
// abriendo Kroko, Live Captions o la llamada, y una tarjeta gráfica potente (como una Radeon RX 9070) llegaba a dar
// una prueba lenta y quedaba descartada 30 días. Ahora, si la primera prueba es lenta, se repite sola dos veces más
// (RECHECK_WAITS) con el modelo ya cargado; basta con que una salga rápida. Solo si las tres son lentas y la ventana
// estaba a la vista se recuerda para ese adaptador: 7 días, o 30 si tardó más de cinco veces el límite.
// v1.3.2: entre SLOW_GPU_MS y DEFERRED_GPU_MS la tarjeta gráfica ya no se descarta: corrige en modo «diferido».
// Kroko muestra la frase definitiva al momento y Whisper la corrige en su sitio unos segundos después; las frases
// muy cortas (menos de DEFERRED_MIN_S de audio) se quedan con Kroko para no llenar la cola. En el programa para
// Windows, la Radeon RX 9070 de PolKent tardaba 4 s y antes se quedaba sin corrección. Por encima de
// DEFERRED_GPU_MS (por ejemplo, una gráfica integrada con 16 s por frase), la corrección no llegaría nunca a tiempo.
const SLOW_GPU_MS = 1500;
const DEFERRED_GPU_MS = 8000;
const DEFERRED_MIN_S = 1.2;
const RECHECK_WAITS = [8000, 30000];
// Tiempo que se espera la corrección después de la frase definitiva de Kroko antes de mostrar esta como definitiva.
// Si Whisper llega más tarde, corrige la frase en su sitio.
const CORRECTION_WAIT_MS = 800;
// Si Kroko no escribió nada, se espera algo más: Whisper puede haber oído una frase que Kroko omitió.
const EMPTY_WAIT_MS = 4000;
// v1.5.0: la corrección con Whisper ya no se desactiva sola. Antes se apagaba por cuatro vías (correcciones que
// llegaban tarde tres veces, «no coincide con Kroko» dos veces, un error al iniciar repetido, o el proceso del
// modelo bloqueado sin que nadie lo notara) y la precisión se quedaba en la de Kroko el resto de la sesión. Ahora:
// - si las correcciones llegan tarde (mediana de más de LATE_MS), se pasa al modo diferido: la frase de Kroko se ve
//   al momento y Whisper la corrige en su sitio cuando llega; nada se pausa ni se apaga;
// - todas las frases van a Whisper; solo si se acumulan más de BACKLOG_MAX_S segundos de audio esperando (la tarjeta
//   gráfica va mucho más lenta que el habla), las más antiguas se quedan con Kroko;
// - si el proceso de Whisper falla (MAX_ERRORS errores seguidos) o no responde en WATCHDOG_MS, se vuelve a cargar
//   solo desde la copia guardada en el equipo, sin descargar nada (hasta MAX_RESTARTS veces por sesión).
const LATE_MS = 5000;
const BACKLOG_MAX_S = 45;
const MAX_ERRORS = 3;
const WATCHDOG_MS = 20000;
const MAX_RESTARTS = 5;
const GPU_KEY = 'ip.gpu.v1';
const gpuNoteOpts = () => ({ help: 'tarjeta-grafica', actions: [{ label: ui('Volver a probar la tarjeta gráfica'), run: retestGpu }] });
// Desglose de una prueba de velocidad del modelo: «audio 0,3 · codificador 2,9 · texto 0,8 s».
function partsText(p) {
  if (!p) return '';
  const names = { audio: 'audio', codificador: 'codificador', idioma: 'idioma', texto: 'texto' };
  return Object.entries(names).filter(([k]) => p[k] > 0).map(([k, n]) => `${n} ${secs(p[k])}`).join(' · ') + ' s';
}
const corrector = {
  state: 'idle', // idle · loading · testing · ready · off
  why: '', note: '', reason: '', files: {}, lat: [], timer: 0, retried: 0, errors: 0, restarts: 0,
  // Frases de esta sesión: corregidas por Whisper, con Kroko porque Whisper no aportó nada válido, y sin corregir por
  // falta de tiempo (Información técnica).
  stats: { whisper: 0, kroko: 0, skipped: 0, turns: 0 },
  // fast: la corrección llega antes o poco después de la frase de Kroko. deferred: llega unos segundos después.
  mode: 'fast', testMs: 0, parts: null,
  lateLimit() { return this.mode === 'deferred' ? Math.max(LATE_MS, 3 * this.testMs + 2000) : LATE_MS; },
  active() { return this.state === 'ready' && engines.whisper.ready; },
  start() {
    if (['loading', 'testing'].includes(this.state) || (this.state === 'ready' && engines.whisper.ready)) return;
    // Desactivada por lentitud: no se reintenta en esta sesión (salvo con «Volver a probar»). Un error al iniciar
    // se reintenta solo (ver off).
    if (this.state === 'off' && !['download', 'error', 'retest'].includes(this.reason)) return;
    if (this.state === 'off' && this.reason === 'download' && gpuRetry.state !== 'ready') return;
    if (gpuRetry.state === 'ready') gpuRetry.state = 'idle';
    const slow = rememberedSlowGpu();
    if (slow && !TEST_MODE) { this.off('slow', ui`tarjeta gráfica lenta: ${secs(slow.ms)} s por frase`); return; }
    this.state = 'loading'; this.note = ''; this.files = {}; this.lat = []; this.errors = 0;
    showEngineInfo();
    engines.whisper.load().then(async () => {
      // Whisper large-v3-turbo sin GPU sería mucho más lento que el habla.
      if (!TEST_MODE && engines.whisper.device !== 'webgpu') throw Object.assign(new Error(ui('WebGPU no disponible en el proceso del modelo')), { nogpu: true });
      let ms = engines.whisper.warmMs || 0;
      this.parts = engines.whisper.warmParts || null;
      console.info('Prueba de velocidad de la tarjeta gráfica:', ms, 'ms por frase', this.parts);
      // Lenta pero útil: se usa ya en modo diferido (sin repetir la prueba, que dejaría la tarjeta gráfica parada).
      if (!TEST_MODE && ms > DEFERRED_GPU_MS) {
        // Se repite la prueba sola antes de descartar la tarjeta gráfica; mientras tanto, Kroko corrige.
        this.state = 'testing'; this.note = ui('repitiendo la prueba de velocidad');
        showEngineInfo();
        const tries = [ms];
        let seen = document.visibilityState === 'visible';
        for (const wait of RECHECK_WAITS) {
          await new Promise((r) => setTimeout(r, wait));
          if (this.state !== 'testing' || !engines.whisper.ready) return; // se detuvo entretanto
          seen = seen && document.visibilityState === 'visible';
          const again = await engines.whisper.bench();
          if (this.state !== 'testing') return;
          if (again != null) { tries.push(again); if (again === Math.min(...tries)) this.parts = engines.whisper.benchParts || this.parts; }
          console.info('Prueba de velocidad repetida:', again, 'ms por frase');
          if (again != null && again <= DEFERRED_GPU_MS) break;
        }
        ms = Math.min(...tries);
        if (ms > DEFERRED_GPU_MS) {
          // Solo se recuerda si la página estaba a la vista: oculta, el navegador le da menos prioridad.
          if (seen) rememberSlowGpu(ms);
          this.off('slow', ui`tarjeta gráfica lenta: ${secs(ms)} s por frase`);
          showNote(ui`La tarjeta gráfica tardó ${tries.map((t) => `${secs(t)} s`).join(', ')} en revisar una frase de prueba (tres intentos; el límite es ${secs(DEFERRED_GPU_MS)} s; ${partsText(this.parts)}), así que en esta sesión Kroko escribe y corrige el texto en la CPU, como en los equipos sin tarjeta gráfica.`
            + (seen ? ui(' Se volverá a probar sola dentro de 7 días; si la tarjeta gráfica es potente, pulse «Volver a probar» con los demás programas cerrados.') : ui(' La ventana estaba oculta durante la prueba; se volverá a probar la próxima vez que pulse Iniciar.')), gpuNoteOpts());
          return;
        }
      }
      this.state = 'ready'; this.why = ''; this.note = '';
      this.testMs = ms;
      this.mode = TEST_MODE || ms <= SLOW_GPU_MS ? 'fast' : 'deferred';
      showEngineInfo();
    }).catch((e) => {
      console.warn('Corrección con la tarjeta gráfica no disponible:', e);
      if (e.download) {
        // La tarjeta gráfica ni siquiera llegó a usarse: falló la descarga de un archivo del modelo.
        const d = e.download;
        this.off('download', ui('descarga pendiente'));
        showNote(ui`No se pudo completar la descarga del modelo de alta precisión para la tarjeta gráfica: ${d.reason}`
          + ui`${fileNote(d)}. El problema está en la descarga, no en la tarjeta gráfica.`
          + ui(' Mientras tanto, Kroko escribe y corrige el texto en la CPU. La descarga continúa sola en segundo plano;')
          + ui(' cuando termine, la corrección con la tarjeta gráfica se activará sola.'), { help: 'descarga' });
        retryGpuDownload();
      } else if (this.retried < 3 && !e.nogpu) {
        // Un error al iniciar (por ejemplo, la tarjeta gráfica ocupada por otro programa): se reintenta solo, hasta
        // tres veces, cada 30 s.
        this.retried++;
        this.off('error', ui('no se pudo iniciar; se reintenta en 30 s'));
        showNote(ui('No se pudo iniciar la corrección con la tarjeta gráfica; Kroko escribe y corrige el texto en la CPU. La aplicación lo volverá a intentar sola dentro de 30 segundos. Detalle: ') + (e.message || e), { help: 'tarjeta-grafica' });
        this.timer = setTimeout(() => { if (running && gpuProfile() && this.state === 'off') this.start(); }, 30000);
      } else {
        this.off('final', ui('no se pudo iniciar'));
        showNote(e.nogpu
          ? ui('El navegador no deja usar la tarjeta gráfica al modelo de corrección (WebGPU no está disponible en su proceso), así que Kroko escribe y corrige el texto en la CPU. Suele resolverse actualizando el navegador o el controlador de la tarjeta gráfica.')
          : ui('No se pudo iniciar la corrección con la tarjeta gráfica (cuarto intento); Kroko escribe y corrige el texto en la CPU. Detalle: ') + (e.message || e), gpuNoteOpts());
      }
    });
  },
  off(reason, why) {
    clearTimeout(this.timer);
    engines.whisper.stop(); delete engineInfo.whisper;
    this.state = 'off'; this.reason = reason; this.why = why;
    this.flush();
    showEngineInfo();
  },
  // Las frases que esperaban la corrección se quedan con la versión de Kroko.
  flush() {
    sentTurns.clear(); turns.clear();
    for (const [id, pair] of pairs) if (!pair.whisper) pairResult({ type: 'result', kind: 'final', segment: id, text: '', lang: '', skipped: true, split: !!pair.split }, 'whisper');
  },
  // El proceso de Whisper falló o dejó de responder (por ejemplo, la tarjeta gráfica se reinició o se quedó sin
  // memoria): se vuelve a cargar solo desde la copia guardada en el equipo. Mientras tanto, Kroko escribe.
  restart(why) {
    if (this.state !== 'ready') return;
    console.warn('Corrección con la tarjeta gráfica: se reinicia el modelo:', why);
    if (++this.restarts > MAX_RESTARTS) {
      this.off('final', ui`falló ${MAX_RESTARTS} veces: ${why}`);
      showNote(ui`La corrección con la tarjeta gráfica falló ${MAX_RESTARTS} veces en esta sesión (${why}); Kroko escribe y corrige el texto en la CPU hasta que pulse Iniciar de nuevo. Suele deberse al controlador de la tarjeta gráfica: actualícelo y pulse «Volver a probar».`, gpuNoteOpts());
      return;
    }
    engines.whisper.stop(); delete engineInfo.whisper;
    this.state = 'idle';
    this.flush();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (running && gpuProfile() && this.state === 'idle') this.start(); }, 2000);
    showEngineInfo();
  },
  // Resultado de una corrección: los errores seguidos reinician el modelo.
  result(ok) {
    if (ok) { this.errors = 0; return; }
    if (++this.errors >= MAX_ERRORS) { this.errors = 0; this.restart(ui('errores seguidos del modelo')); }
  },
  // Vigilancia: una corrección que no termina nunca bloquearía todas las siguientes sin ningún aviso.
  watch() {
    const w = engines.whisper;
    if (this.state !== 'ready' || !w.busy || !w.jobAt) return;
    if (performance.now() - w.jobAt > Math.max(WATCHDOG_MS, 6 * this.testMs)) this.restart(ui('el modelo dejó de responder'));
  },
  // Al detener: se cancelan las pruebas y pausas en curso (la próxima sesión empieza de cero).
  reset() {
    clearTimeout(this.timer);
    if (this.state === 'testing') { engines.whisper.stop(); delete engineInfo.whisper; this.state = 'idle'; }
    if (this.state === 'off' && this.reason !== 'download') { this.state = 'idle'; this.reason = ''; }
    this.retried = 0; this.restarts = 0; this.errors = 0; this.why = '';
    this.stats = { whisper: 0, kroko: 0, skipped: 0, turns: 0 };
  },
  progress(m) {
    if (m.type === 'status') this.note = m.message.replace(/…$/, '').toLowerCase() + '…';
    else {
      if (m.file) this.files[m.file] = { loaded: m.loaded, total: m.total };
      const all = Object.values(this.files);
      const loaded = all.reduce((x, f) => x + f.loaded, 0), total = all.reduce((x, f) => x + f.total, 0);
      this.note = fromDisk.whisper
        ? ui`cargando el modelo guardado en este equipo, ${mb(loaded)} de ${mb(total)} (no se descarga de nuevo)`
        : ui`descargando ${mb(loaded)} de ${mb(total)} (solo la primera vez)`;
    }
    showEngineInfo();
  },
  // En modo diferido, una frase muy corta («Okay.», «Sí.») se queda con Kroko: la tarjeta gráfica se reserva para
  // las frases largas, donde la corrección mejora más. Devuelve false si la frase no se envía.
  // Solo si ya hay frases esperando: con la cola vacía, todas se corrigen.
  wants(audio) {
    if (this.mode !== 'deferred' || audio.length / 16000 >= DEFERRED_MIN_S) return true;
    return engines.whisper.queue.filter((j) => j.kind === 'final').length < 2;
  },
  submit(seg, audio, hint = {}) {
    const lang = hint.text && wordsOf(hint.text).length >= 3 ? hint.lang : undefined;
    // Se guarda una copia del audio (el original pasa al proceso de Whisper) por si Kroko oye dos idiomas en la frase.
    pairs.set(seg.id, { at: performance.now(), live: hint.text || '', liveLang: lang, audio: audio.slice(), start: engines.kroko.phraseStart(seg) });
    engines.whisper.submitFinal(seg, audio, lang);
    // La tarjeta gráfica va mucho más lenta que el habla: si se acumula demasiado audio esperando, las frases más
    // antiguas se quedan con Kroko (las nuevas son las que se están leyendo).
    for (;;) {
      const q = engines.whisper.queue, waiting = q.filter((j) => j.kind === 'final');
      if (waiting.length < 2 || engines.whisper.backlog() <= BACKLOG_MAX_S) break;
      const old = waiting[0];
      q.splice(q.indexOf(old), 1);
      pairResult({ type: 'result', kind: 'final', segment: old.segment, text: '', lang: '', skipped: true }, 'whisper');
    }
  },
  // Tiempo desde el final de la frase hasta la corrección.
  measure(ms) {
    // Con la ventana oculta, el navegador le da menos prioridad: esas medidas no cuentan.
    if (document.visibilityState !== 'visible' && !floating) return;
    this.lat.push(ms);
    if (this.lat.length > 8) this.lat.shift();
    if (TEST_MODE || this.lat.length < 6 || this.state !== 'ready') return;
    const median = this.lat.slice().sort((x, y) => x - y)[this.lat.length >> 1];
    // Correcciones tardías: modo diferido (Kroko al momento y Whisper corrige en su sitio). Nunca se apaga.
    if (this.mode === 'fast' && median > this.lateLimit()) { this.mode = 'deferred'; showEngineInfo(); }
    // En modo diferido, si las correcciones reales llegan pronto (la prueba salió lenta por algo pasajero), se
    // pasa al modo normal.
    else if (this.mode === 'deferred' && median < 2500) { this.mode = 'fast'; showEngineInfo(); }
  },
};

setInterval(() => corrector.watch(), 2000);

// «Volver a probar la tarjeta gráfica» (botón de los avisos): olvida el resultado lento y repite la prueba ahora.
function retestGpu() {
  try { localStorage.removeItem(GPU_KEY); } catch (e) { /* */ }
  if (corrector.state === 'ready' || corrector.state === 'loading' || corrector.state === 'testing') { showNote(ui('La tarjeta gráfica ya se está usando para corregir las frases.')); return; }
  corrector.reset();
  corrector.state = 'off'; corrector.reason = 'retest';
  if (running && gpuProfile()) {
    corrector.start();
    showNote(ui('Se está repitiendo la prueba de la tarjeta gráfica. Mientras tanto, Kroko sigue escribiendo el texto.'));
  } else if (!MOBILE && settings.engine === 'kroko') {
    // Se había quedado en el perfil sin tarjeta gráfica: se comprueba de nuevo si hay una útil.
    gpuCheck = null;
    capableGpu().then((ok) => {
      if (ok && !settings.asrRefine) setSetting('asrRefine', true);
      else if (ok) { settings.engine = 'hybrid'; settings.model = 'turbo'; settings.device = 'auto'; showEngine(); }
      showNote(ok ? ui('Resultado anterior olvidado: la tarjeta gráfica se probará de nuevo al pulsar Iniciar.') : ui('El navegador no encuentra una tarjeta gráfica útil (WebGPU). Actualice el navegador o el controlador de la tarjeta gráfica.'), { help: 'tarjeta-grafica' });
    });
  } else showNote(ui('Resultado anterior olvidado: la tarjeta gráfica se probará de nuevo al pulsar Iniciar.'));
}

function rememberedSlowGpu() {
  try {
    const g = JSON.parse(localStorage.getItem(GPU_KEY) || 'null');
    // Muy lenta (más de 5 veces el límite, como una gráfica integrada con 16 s por frase): no mejorará con el tiempo,
    // así que no se vuelve a cargar el modelo en un mes. Si no, se prueba otra vez a la semana (por ejemplo, tras
    // actualizar el controlador). Cada prueba carga 1,6 GB en la tarjeta gráfica y la deja ocupada varios segundos.
    // Resultados guardados por versiones anteriores con un límite de 1,5 s: lo que ahora sirve en modo diferido ya no cuenta.
    if (g && g.ms <= DEFERRED_GPU_MS) return null;
    const days = g && g.ms > DEFERRED_GPU_MS * 2 ? 30 : 7;
    if (g && g.key === gpuAdapterKey && Date.now() - g.at < days * 864e5) return g;
  } catch (e) { /* sin almacenamiento */ }
  return null;
}
function rememberSlowGpu(ms) {
  try { localStorage.setItem(GPU_KEY, JSON.stringify({ key: gpuAdapterKey, ms: Math.round(ms), at: Date.now() })); } catch (e) { /* */ }
}

// Descarga en segundo plano de los modelos del perfil con tarjeta gráfica, después de un corte de la conexión.
// Mientras tanto, Kroko transcribe en la CPU. Cada archivo terminado queda en la caché, así que cada intento
// continúa donde quedó el anterior. Al terminar, la corrección con la tarjeta gráfica se activa sola.
const GPU_RETRY_WAITS = [20e3, 60e3, 180e3, 300e3, 600e3];
const gpuRetry = { state: 'idle' }; // idle · downloading · ready · failed
let GPU_RETRY_NOW = false; // «Reintentar la descarga ahora»: el primer intento sin esperar
const bgWorkers = new Set(); // descargas en segundo plano (se detienen antes de «Borrar todos los datos»)
function downloadOnly(file, msg, onMsg = null) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL(file, import.meta.url), workerOpts());
    bgWorkers.add(w);
    const end = w.terminate.bind(w);
    w.terminate = () => { bgWorkers.delete(w); end(); };
    w.onmessage = (e) => {
      const m = e.data;
      if (onMsg) onMsg(m);
      if (m.type === 'downloaded') { w.terminate(); resolve(); }
      else if (m.type === 'error') { w.terminate(); reject(loadError(m)); }
    };
    w.onerror = (e) => { w.terminate(); reject(new Error(e.message || ui('No se pudo iniciar la descarga.'))); };
    w.postMessage({ type: 'download', ...msg });
  });
}
function retryGpuDownload() {
  if (gpuRetry.state !== 'idle') return;
  gpuRetry.state = 'downloading';
  (async () => {
    for (const wait of GPU_RETRY_WAITS) {
      await new Promise((r) => setTimeout(r, GPU_RETRY_NOW ? 0 : wait));
      GPU_RETRY_NOW = false;
      try {
        await downloadOnly('./asr-worker.js', { modelKey: 'turbo', devicePref: settings.device });
        gpuRetry.state = 'ready';
        if (running && gpuProfile()) {
          showNote(ui('Ya se descargó el modelo de alta precisión para la tarjeta gráfica. La corrección de las frases se activará en unos segundos.'));
          corrector.start();
        } else showNote(ui('Ya se descargó el modelo de alta precisión para la tarjeta gráfica. Se utilizará al pulsar Iniciar.'));
        return;
      } catch (e) { console.warn('Descarga en segundo plano sin completar:', e); }
    }
    gpuRetry.state = 'failed';
    showNote(ui('No fue posible descargar el modelo para la tarjeta gráfica tras varios intentos. En esta sesión, Kroko sigue escribiendo y corrigiendo el texto en la CPU; se volverá a intentar solo la próxima vez que abra la aplicación.'),
      { help: 'descarga', actions: [{ label: ui('Reintentar la descarga ahora'), run: () => { gpuRetry.state = 'idle'; GPU_RETRY_NOW = true; retryGpuDownload(); hideNote(); } }] });
  })();
}

let liveSeg = 0;

// ---------- Live Captions de Windows 11 (programa instalable) ----------
// Dentro del programa para Windows 11 (windows/InterpreterPro), dos Live Captions ocultas (inglés y español)
// escriben el texto en vivo unos 0,7 s después de cada palabra, frente a ~1,3 s de Kroko, y nuestro motor sigue
// escribiendo la frase definitiva, más precisa (prueba exigente: Kroko 12,1 % de error frente al 19,0 % de las dos
// Live Captions). Si Live Captions deja de escribir mientras se habla (no oye el mismo audio, o se cerró), el texto
// en vivo vuelve a ser el de Kroko sin que la persona tenga que hacer nada. Ver js/lc-hybrid.js.
const lcBridge = new LcBridge();
// Dentro del programa para Windows (0.3 o posterior), el sonido del equipo puede llegar directamente de los altavoces
// de Windows, sin compartir la pantalla ni instalar VB-Cable (js/native-audio.js). Funciona en Windows 10 y 11.
const nativeAudio = new NativeAudio(lcBridge);
const nativeOk = () => nativeAudio.available;
const lcHybrid = new LcHybrid();
let lcRunning = false;
let lcFrame = 0;
// De dónde sale el texto en vivo (Ajustes › Opciones avanzadas › Información técnica, y la línea de estado): en el
// programa para Windows 11 debe verse si lo escriben las dos Live Captions o Interpreter Pro, y por qué.
function lcInfoText() {
  if (!lcBridge.available) return '';
  const i = lcBridge.info;
  if (!i) return ui('Live Captions: comprobando…');
  if (!i.liveCaptions) return ui('Texto en vivo: Interpreter Pro. Este Windows no tiene Live Captions (necesita Windows 11).');
  if (!settings.lcLive) return ui('Texto en vivo: Interpreter Pro. Live Captions está desactivado en Opciones avanzadas.');
  if (!streaming()) return ui('Texto en vivo: Interpreter Pro. Live Captions solo se usa con el modelo Kroko.');
  if (!running) return settings.lang === 'auto' || !i.oneLang ? ui('Live Captions: se abrirán dos (inglés y español) al pulsar Iniciar.') : ui`Live Captions: se abrirá la de ${settings.lang === 'en' ? ui('inglés') : ui('español')} al pulsar Iniciar. Si usted tiene abierta la suya, no se cierra.`;
  const st = lcBridge.state;
  if (st === 'starting') return ui('Live Captions: abriéndose (unos segundos). Mientras tanto, el texto en vivo lo escribe Interpreter Pro.');
  if (st === 'error') return ui`Live Captions: no se pudieron abrir${lcBridge.detail ? ` (${lcBridge.detail})` : ''}. Texto en vivo: Interpreter Pro.`;
  if (st === 'ready') {
    if (lcActive()) return ui`Texto en vivo: Live Captions (${lcBridge.detail || ui('inglés y español')}). La frase definitiva es de Interpreter Pro.`;
    // Que Live Captions no escriba durante un silencio es lo normal: solo es un problema si Interpreter Pro sí oyó
    // hablar después de lo último que escribió Live Captions.
    const last = Math.max(lcHybrid.lastChange, lcSince);
    if (lcOurTextAt <= last + 3000) return ui`Live Captions listas (${lcBridge.detail || ui('inglés y español')}). Esperando a que alguien hable; entonces escribirán el texto en vivo.`;
    return ui`Live Captions abiertas (${lcBridge.detail || ui('inglés y español')}), pero no escribieron lo último que se dijo: el texto en vivo lo escribe Interpreter Pro.${lcWarned || lcFixes ? '' : ui(' Si sigue así, la aplicación lo corregirá sola.')}`;
  }
  return ui('Texto en vivo: Interpreter Pro.');
}
function showLcInfo() {
  const el = $('lc-info');
  if (!el) return;
  const t = lcInfoText();
  el.hidden = !t;
  if (el.textContent !== t) el.textContent = t;
}
setInterval(showLcInfo, 1000);
const lcActive = () => lcRunning && streaming() && settings.live && performance.now() - lcHybrid.lastChange < LC_SILENT_MS;

function lcRender() {
  if (!lcActive()) return;
  if (settings.lang !== 'auto') lcHybrid.hint = settings.lang;
  // Frases cerradas que esperan su versión final: su línea provisional se completa con las palabras que llegan tarde.
  for (const id of lcHybrid.ids()) {
    if (lcSkip.has(id)) continue;
    const p = lcHybrid.pending(id);
    const t = clean(p.text);
    const line = transcript.findPending(id);
    if (line) { if (t && t !== line.text) transcript.revise(line, t, p.lang); }
    else if (t && !transcript.lines.some((l) => l.pending && l.seg > id)) transcript.addPending(id, t, p.lang);
  }
  const live = lcHybrid.live();
  if (segmenter.seg) liveSeg = segmenter.seg.id;
  if (lcOther) transcript.setLive('', '');
  else transcript.setLive(clean(live.text), live.lang, true);
}
// Con un solo idioma elegido, nuestro motor oye que la frase en curso va en el otro: Live Captions escribiría palabras
// sin sentido, así que no se muestran. lcSkip: frases ya cerradas en ese caso, a la espera de su versión final.
let lcOther = false;
const lcSkip = new Set();
let lcLang = 'auto'; // idiomas con los que se abrieron las Live Captions de esta sesión
function lcClose(id, at) {
  if (lcOther) lcSkip.add(id);
  lcOther = false;
  lcHybrid.close(id, at);
}
// Cambio de idioma (barra superior o Ajustes) con la sesión en marcha: vale desde la frase en curso. Las frases ya
// cerradas conservan el idioma con el que se dijeron.
function applyLang() {
  lcOther = false; lcHybrid.hint = null; lcHybrid.hintParts = null;
  if (!running || paused) return;
  const live = transcript.live;
  if (live && settings.lang !== 'auto' && live.lang !== settings.lang) transcript.setLive('', '');
  // Si falta la Live Captions del idioma elegido, se vuelven a abrir; mientras tanto escribe Interpreter Pro.
  if (lcRunning && lcLang !== 'auto' && lcLang !== settings.lang) lcStart();
}

lcBridge.onText = (lang, text, now, baseline) => {
  lcHybrid.feed(lang, text, now, baseline);
  if (running && !lcFrame) lcFrame = requestAnimationFrame(() => { lcFrame = 0; lcRender(); });
};
lcBridge.onStatus = (state, detail) => {
  if (state === 'ready') { lcSince = performance.now(); if (running) setStatus(listeningText(), 'on'); }
  showLcInfo();
  if (state !== 'error' || !running || !lcRunning) return;
  // Se vuelven a abrir solas una vez (programa 0.7 o posterior); si fallan otra vez, se avisa con la solución.
  if (lcErrors++ === 0 && lcBridge.canFix) {
    clearTimeout(lcRetry);
    lcRetry = setTimeout(() => { if (running && lcRunning) lcBridge.restart(); }, 3000);
    return;
  }
  showNote(ui`No se pudieron abrir los subtítulos en directo de Windows (${detail || ui('error desconocido')})${lcErrors > 1 ? ui(', ni siquiera al volver a intentarlo') : ''}. El texto en vivo lo escribe Interpreter Pro, con la misma precisión.`,
    { help: 'live-captions', actions: [lcBridge.canFix && { label: ui('Volver a intentarlo'), run: () => { lcErrors = 1; lcBridge.restart(); hideNote(); } }] });
};
// Programa 0.4 o posterior: la ventana flotante es una ventana propia del programa, siempre encima y con
// transparencia real (windows/InterpreterPro/FloatWindow.cs).
const nativeFloat = () => !!(lcBridge.info && lcBridge.info.floating);
// Si se cierra la ventana flotante desde Windows (Alt+F4), los subtítulos vuelven a la ventana principal.
lcBridge.onFloatClosed = (which) => {
  if (which === 'es') { if (floatingEs) floatingEs.onClose(); return; }
  if (!floating) return;
  if (floating.onClose) floating.onClose();
  dock();
};
lcBridge.hello().then((info) => {
  document.body.dataset.lc = String(!!(info && info.liveCaptions));
  document.body.dataset.nf = String(nativeFloat());
  if (nativeFloat()) $('float-hint').hidden = true;
  if (info && info.loopback) listDevices();
});
// Programa 0.5 o posterior: la lista de salidas de Windows llega (y se actualiza sola al conectar o desconectar
// unos auriculares, o al cambiar la predeterminada).
nativeAudio.onOutputs = () => listDevices({ outputs: false });
// La salida de audio desapareció a mitad de la sesión (por ejemplo, se desconectaron los auriculares). El programa 0.7
// ya lo intenta solo con la salida predeterminada; si aun así falla (o con un programa anterior), la página vuelve a
// empezar la escucha por su cuenta (como mucho una vez cada 10 minutos). Si tampoco funciona, el aviso ofrece volver a intentarlo.
// Reinicios automáticos: devuelve true como mucho una vez cada `ms`. Si el fallo se repite antes, se avisa con un botón.
const RESTART_EVERY = 10 * 60000;
function onceEvery(ms) { let last = -Infinity; return () => { const now = performance.now(); if (now - last < ms) return false; last = now; return true; }; }
const sysRestart = onceEvery(RESTART_EVERY);
nativeAudio.onError = (detail) => {
  if (!running) return;
  if (paused) { stop(); setStatus(ui('La salida de audio cambió durante la pausa y la sesión finalizó. Pulse Iniciar para seguir.'), 'error'); return; }
  const what = ui`Se dejó de escuchar los altavoces de Windows${detail ? ` (${detail})` : ''}.`;
  if (sysRestart()) {
    stop();
    start().then(() => {
      if (running) showNote(ui`${what} Interpreter Pro volvió a empezar la escucha automáticamente con la salida de audio predeterminada de Windows.`, { help: 'altavoces' });
    });
    return;
  }
  showNote(ui`${what} No se pudo volver a abrir la salida de audio automáticamente.`,
    { help: 'altavoces', actions: [{ label: ui('Volver a empezar la escucha'), run: async () => { hideNote(); if (running) stop(); await start(); } }] });
};
// Programa 0.7: volvió a conectar solo la salida de audio (otra salida predeterminada, auriculares, etc.).
nativeAudio.onRecovered = (name) => {
  if (running) showNote(ui`La salida de audio de Windows cambió o dejó de responder; Interpreter Pro volvió a conectarse automáticamente y sigue escuchando ${name || ui('los altavoces predeterminados')}.`, { help: 'altavoces' });
};
setupProgramUpdate(lcBridge, () => running || starting);
// «Buscar actualizaciones»: en Ajustes › Versión y actualizaciones.
setupUpdateCheck({
  $, bridge: lcBridge, busy: () => running || starting,
  current: (($('app-version') || {}).textContent || '').trim().replace(/^v/, ''),
});
// La versión, también en la fila plegada de Ajustes («Versión y actualizaciones»).
if ($('upd-summary') && $('app-version')) $('upd-summary').textContent = $('app-version').textContent.trim();
// Una grabación del Historial que se escucha también sale por los altavoces: mientras suena, no se transcribe.
{
  const hp = document.getElementById('hp-audio');
  if (hp) {
    const sync = () => { nativeAudio.muted = !hp.paused && !hp.ended; };
    for (const ev of ['play', 'playing', 'pause', 'ended', 'emptied']) hp.addEventListener(ev, sync);
  }
}

// Pruebas de este equipo (Opciones avanzadas): se abren en esta misma ventana (dentro del programa de
// Windows 11, así sigue conectada a Live Captions). Si se está escuchando, se detiene antes.
$('open-test').addEventListener('click', () => { if (running) stop(); location.href = 'prueba.html'; });
$('cap-reset').addEventListener('click', () => {
  for (const k of CAP_LOOK) settings[k] = DEFAULTS[k];
  for (const k of CAP_LOOK) showSetting(k);
  saveSettings();
  onSettingChanged('fontSize');
});
// Chrome solo deja descargar su traductor justo después de un clic: sin ningún await antes de prepare().
$('tr-chrome-prep').addEventListener('click', () => {
  if (!chromeMT) return;
  const info = $('tr-base-info');
  const p = chromeMT.prepare((pct) => { info.textContent = ui`Descargando el traductor de Chrome: ${pct} %`; });
  $('tr-chrome-prep').disabled = true;
  p.then(() => pickTrBase(), (e) => { info.textContent = ui`Chrome no permitió descargar su traductor (${e.message}). Se sigue usando Firefox Translations.`; })
    .finally(() => { $('tr-chrome-prep').disabled = false; });
});

// Live Captions abierta pero sin escribir nada mientras nuestro motor ya escribió varias frases: no oye el mismo
// audio. Live Captions solo oye la salida predeterminada de Windows y, si se activa «Incluir audio del micrófono», el
// micrófono predeterminado; muchas veces la conversación llega por el micrófono (o por CABLE Output de VB-Cable, que
// para Windows es un micrófono). Desde la v1.3.0 (programa 0.7) se corrige solo: la primera vez, el programa activa
// en Live Captions el sonido del equipo y el micrófono y la vuelve a abrir. Si sigue sin oír, se explica por qué con
// un enlace a la ayuda. Mientras tanto, el texto en vivo lo escribe Kroko.
// Último momento en que Interpreter Pro escribió una frase: sin frases nuevas, nadie está hablando.
let lcOurTextAt = -Infinity;
// Primera frase de Interpreter Pro sin que Live Captions escribiera nada desde entonces.
let lcDeafFrom = -Infinity;
let lcFinals = 0, lcWarned = false, lcFixes = 0, lcSince = 0, lcErrors = 0, lcRetry = 0, lcRouteChecked = false;
function lcCheckDeaf(m) {
  if (clean(m.text)) lcOurTextAt = performance.now();
  if (!lcRunning || lcBridge.state !== 'ready' || lcWarned || !clean(m.text)) return;
  // Solo cuentan las frases dichas DESPUÉS de lo último que escribió Live Captions: un silencio largo (nadie habla)
  // no es un fallo. Antes, tras una pausa de más de 20 s, la primera frase nueva ya parecía «no oye».
  const now = performance.now(), since = Math.max(lcHybrid.lastChange, lcSince);
  if (lcDeafFrom <= since) { lcDeafFrom = now; lcFinals = 0; }
  if (++lcFinals < 4 || now - lcDeafFrom < 12000) return;
  // Programa 0.8 o posterior: antes de nada se mira dónde suena el audio. Si la llamada suena en una salida que no es
  // la predeterminada de Windows (por ejemplo, la aplicación de llamadas envía el sonido a los auriculares y la
  // predeterminada son los altavoces), Live Captions no puede oírla: esa salida pasa a ser la predeterminada.
  if (!lcRouteChecked && lcBridge.info && lcBridge.info.audioInfo) {
    lcRouteChecked = true; lcFinals = 0; lcDeafFrom = now;
    audioRoute({ settings, bridge: lcBridge, ms: 1500 }).then((r) => {
      showRouteInfo(r);
      const loud = loudOtherOutput(r.info);
      if (!loud || !running || !lcRunning) return;
      const prev = r.info.outputs.find((d) => d.def);
      useDefaultOutput(loud, prev);
    });
    return;
  }
  if (lcFixes === 0 && lcBridge.fix()) {
    // Se recuerda: las próximas veces Live Captions se abre ya oyendo el sonido del equipo y el micrófono.
    try { localStorage.setItem(LC_FIX_KEY, '1'); } catch (e) { /* */ }
    lcFixes++; lcFinals = 0; lcSince = performance.now();
    showNote(ui('Los subtítulos en directo de Windows (Live Captions) no estaban oyendo esta conversación. Interpreter Pro activó en Live Captions «Incluir audio del micrófono» y el sonido del equipo, y las está volviendo a abrir (unos segundos). Mientras tanto, el texto en vivo lo escribe Interpreter Pro.'), { help: 'live-captions' });
    return;
  }
  lcWarned = true;
  const via = settings.source !== 'mic' && !isNative(resolveSysDevice()) ? systemVia() : '';
  showNote((lcFixes ? ui('Live Captions sigue sin oír esta conversación, aunque ya oye el sonido del equipo y el micrófono predeterminados de Windows.') : ui('Los subtítulos en directo de Windows (Live Captions) no están oyendo esta conversación.'))
    + ui(' El texto en vivo lo escribe Interpreter Pro, con la misma precisión.')
    + (via ? ui` El sonido de la llamada llega por ${via}: para que Live Captions lo oiga, ese dispositivo debe ser el micrófono predeterminado de Windows o sonar por los altavoces predeterminados.` : ui(' Compruebe que el micrófono elegido en Ajustes es también el micrófono predeterminado de Windows.')),
  { help: 'live-captions', actions: [lcBridge.canFix && { label: ui('Volver a abrir Live Captions'), run: () => { lcWarned = false; lcFinals = 0; lcSince = performance.now(); lcBridge.fix(); hideNote(); } }] });
}

// Hace de una salida la predeterminada de Windows (programa 0.8) y vuelve a abrir Live Captions, que solo oye esa.
// prev: la salida que lo era, para poder volver a ella.
function useDefaultOutput(out, prev) {
  lcBridge.onDefault = (ok, error) => {
    lcBridge.onDefault = null;
    if (ok) { lcFinals = 0; lcSince = performance.now(); lcBridge.restart(); return; }
    showNote(ui`No se pudo cambiar la salida predeterminada de Windows (${error || ui('error desconocido')}). Abra Configuración de Windows › Sistema › Sonido y elija «${out.name}» en «Salida»; después pulse «Volver a abrir Live Captions».`,
      { help: 'live-captions', actions: [lcBridge.canFix && { label: ui('Volver a abrir Live Captions'), run: () => { lcFinals = 0; lcSince = performance.now(); lcBridge.restart(); hideNote(); } }] });
  };
  lcBridge.setDefaultOutput(out.id);
  lcSince = performance.now();
  showNote(ui`La llamada suena en «${out.name}», pero Live Captions solo oye la salida predeterminada de Windows${prev ? ui` («${prev.name}»)` : ''}. Interpreter Pro hizo de «${out.name}» la salida predeterminada y está volviendo a abrir Live Captions (unos segundos). El resto de programas también sonará por «${out.name}».`,
    { help: 'live-captions', actions: [prev && { label: ui`Volver a «${prev.name}»`, run: () => { lcBridge.onDefault = null; lcBridge.setDefaultOutput(prev.id); hideNote(); } }] });
}

// Información técnica › Ruta del audio.
function showRouteInfo(r) {
  const el = $('route-info');
  if (!el || !r) return;
  el.textContent = [...r.lines, ...r.warnings.map((w) => 'AVISO: ' + w)].join('\n');
  el.hidden = false;
}
async function checkRoute() {
  const btn = $('route-check');
  if (btn) { btn.disabled = true; btn.textContent = ui('Comprobando…'); }
  try {
    const r = await audioRoute({ settings, bridge: lcBridge, ms: 1500 });
    showRouteInfo(r);
    const loud = loudOtherOutput(r.info);
    if (loud && lcBridge.usable) {
      const prev = r.info.outputs.find((d) => d.def);
      showNote(ui`Suena audio en «${loud.name}», que no es la salida predeterminada de Windows${prev ? ui` («${prev.name}»)` : ''}: Live Captions no lo oye.`,
        { help: 'live-captions', actions: [{ label: ui`Usar «${loud.name}» como salida predeterminada`, run: () => useDefaultOutput(loud, prev) }] });
    }
  } finally { if (btn) { btn.disabled = false; btn.textContent = ui('Comprobar la ruta del audio'); } }
}
if ($('route-check')) $('route-check').onclick = checkRoute;

// Qué debe oír Live Captions, como su ajuste «AudioCaptureMode» (1 sonido del equipo, 2 micrófono, 3 los dos):
// el micrófono, si se transcribe el micrófono, o si el sonido del equipo llega por una entrada (VB-Cable, mezcla
// estéreo), que Live Captions solo oye como micrófono predeterminado.
const LC_FIX_KEY = 'ip.lc.oye-todo';
function lcMode() {
  try { if (localStorage.getItem(LC_FIX_KEY)) return 3; } catch (e) { /* */ }
  const sys = settings.source !== 'mic';
  const mic = settings.source !== 'system' || (sys && !isNative(resolveSysDevice()));
  return (sys ? 1 : 0) | (mic ? 2 : 0) || 1;
}

function lcStart() {
  lcRunning = false; lcFinals = 0; lcWarned = false; lcOurTextAt = -Infinity; lcDeafFrom = -Infinity; lcFixes = 0; lcErrors = 0; lcSince = performance.now(); lcRouteChecked = false;
  if (!lcBridge.usable || !settings.lcLive || !streaming()) return;
  // Solo cuentan las palabras dichas desde ahora: el texto que Live Captions ya mostraba es de antes.
  lcHybrid.reset(performance.now());
  lcOther = false; lcSkip.clear();
  lcLang = lcBridge.info && lcBridge.info.oneLang ? settings.lang : 'auto';
  lcBridge.start(lcMode(), settings.lang);
  lcRunning = true;
}

function lcStop() {
  if (!lcRunning) return;
  lcRunning = false;
  lcBridge.stop();
}
// Menos de ~0,45 s de voz suele ser un golpe, una respiración o ruido, y es donde los modelos inventan frases.
const MIN_VOICED = 15;
// Frases esperando la corrección de la tarjeta gráfica (perfil con GPU): id de frase -> { at, live, liveLang,
// kroko, whisper, corrMs, timer, lines }.
const pairs = new Map();
// Si Whisper llega antes que la frase definitiva de Kroko, se decide ya comparándolo con el texto en vivo
// (medido con las llamadas reales, ver bench/streaming/score-correction.py).
const EARLY_DECISION = true;

// Idiomas de los últimos 10 tramos de Kroko: la conversación es bilingüe si hay al menos 3 de cada idioma. En una
// llamada en un solo idioma la regla de longitud no se aplica (allí Whisper acorta con razón las repeticiones de
// Kroko: llamada en español 13,2 % sin la regla, 14,5 % con ella).
const recentLangs = [];
function noteLangs(parts) {
  for (const x of parts) recentLangs.push(x.lang);
  recentLangs.splice(0, Math.max(0, recentLangs.length - 10));
}
const bilingual = () => recentLangs.filter((l) => l === 'en').length >= 3 && recentLangs.filter((l) => l === 'es').length >= 3;
// Elige la versión final de una frase (v1.5.0): la de Whisper large-v3-turbo, que es la precisa, salvo en tres casos
// en los que Whisper no aporta una versión válida de esa frase:
// - Kroko no escribió nada y Whisper escribe menos de 3 palabras: suele ser un ruido (un timbre, una respiración),
//   donde Whisper inventa frases cortas («Phone ringing.»);
// - conversación bilingüe y Whisper es más corto: transcribe cada frase en un solo idioma y suele omitir o traducir
//   la parte del otro idioma (consulta con intérprete: 24,5 % → 17,5 %; llamadas en un idioma, sin cambios);
// - Whisper la escribió en el otro idioma, o las dos versiones no comparten casi ninguna palabra (menos de DISJOINT):
//   Whisper tradujo la frase o escribió texto sin sentido.
// Medido con las cinco llamadas reales (bench/streaming/final-whisper.mjs): Kroko 19,3 %, Whisper solo 18,4 %, regla
// anterior 15,4 % (si no se desactivaba), regla nueva 15,2 %.
// Antes, Kroko hacía de juez: Whisper solo valía si coincidía al menos en una cuarta parte de las palabras con Kroko
// y, si dejaban de coincidir a menudo, se desactivaba para toda la sesión. Con Kroko equivocándose en el 20 % de las
// palabras, se descartaban correcciones buenas justo donde más falta hacían (llamadas con acento, ruido).
// Cada decisión vale solo para esa frase: nada desactiva la corrección.
function chooseFinal(base, wh) {
  const mixed = !!(base.parts && new Set(base.parts.map((x) => x.lang)).size > 1);
  const p = clean(textOf(base)), w = clean(textOf(wh));
  if (!w) return base;
  if (!p) return wordsOf(w).length >= 3 ? wh : base;
  if ((bilingual() || mixed) && wordsOf(p).length >= 4 && spokenLength(w) < SHORTER * spokenLength(p)) return base;
  // Whisper escribió la frase en el otro idioma (la pista del texto en vivo no era el idioma que Kroko eligió al
  // final): suele ser una traducción («la impresora» → «the impressora»).
  const whLang = labelFor(w, wh.lang);
  if (!mixed && !wh.split && base.lang && wh.lang && base.lang !== whLang) return base.lang === 'es' && accentedEnglish(p, w) ? wh : base;
  const sim = similarity(p, w);
  if (wordsOf(p).length >= 3 && sim < DISJOINT) {
    console.info('Frase final de Kroko (Whisper no comparte palabras):', { kroko: p, whisper: w, similitud: sim });
    return base;
  }
  return wh;
}

// Frase con dos idiomas (v1.4.1): Whisper escribe cada frase en un solo idioma, así que en una frase con inglés y
// español omitía o traducía la parte del otro idioma y se descartaba entera (se quedaba la versión de Kroko, que es
// la que más falla precisamente en los cambios de turno). Ahora, cuando la versión de Kroko llega partida por
// idiomas, el audio de la frase se corta donde Kroko vio el cambio y Whisper transcribe cada tramo con su idioma;
// cada tramo de Whisper sustituye al mismo tramo de Kroko solo si coincide con él (chooseParts).
// El corte se adelanta SPLIT_SHIFT (ver partPieces en js/kroko.js). Medido con bench/streaming/split-whisper.mjs: consulta médica 15,6 → 14,1 %, prueba exigente 8,7 → 8,0 % (CHANGELOG 1.4.1).
function splitPieces(pair, m) {
  if (!pair.audio || !corrector.active() || engines.whisper.backlog() > BACKLOG_MAX_S) return null;
  return partPieces(m.parts, pair.start, pair.audio.length);
}
// Versión final de una frase corregida por tramos: cada tramo de Whisper frente al mismo tramo de Kroko, con las
// mismas reglas que chooseFinal (sin contar para decidir si Whisper funciona en este equipo).
function chooseParts(base, wh) {
  const kp = base.parts || [];
  if (wh.failed || wh.skipped || !wh.parts || wh.parts.length !== kp.length) return base;
  let changed = false;
  const parts = kp.map((k, i) => {
    const w = { text: wh.parts[i].text, lang: k.lang };
    // Un tramo de Whisper más corto que el de Kroko suele haber omitido algo (por ejemplo, el final de la frase
    // anterior que cayó en el mismo tramo): se conserva Kroko.
    if (wordsOf(k.text).length >= 4 && spokenLength(w.text) < SHORTER * spokenLength(k.text)) return k;
    const pick = chooseFinal({ text: k.text, lang: k.lang }, w);
    if (pick === w) { changed = true; return w; }
    return k;
  });
  if (!changed) return base;
  return { ...base, text: parts.map((x) => x.text).join(' '), lang: parts[0].lang, parts };
}

// Versión de Kroko o corrección de Whisper de una frase con corrección pendiente (perfil con GPU).
// - Kroko primero (lo normal con una GPU lenta): su texto se ve enseguida, aún atenuado; si la corrección no
//   llega en CORRECTION_WAIT_MS, la frase se da por definitiva y la corrección, si llega, se aplica en su sitio.
// - Whisper primero (lo normal con una GPU rápida): se compara con el texto en vivo y, si coincide, la frase es
//   definitiva al momento, antes que la de Kroko; si no, se espera a la versión de Kroko.
// - Si la versión de Kroko trae dos idiomas, la corrección que cuenta es la de Whisper por tramos (split).
function pairResult(m, kind) {
  const id = m.segment, pair = pairs.get(id);
  if (!pair) return;
  if (kind === 'kroko') {
    pair.kroko = m;
    const pieces = splitPieces(pair, m);
    if (pieces) {
      pair.split = true;
      // La corrección de la frase entera ya no sirve: si aún no ha empezado, se quita de la cola.
      const q = engines.whisper.queue, j = q.findIndex((x) => x.kind === 'final' && x.segment === id);
      if (j >= 0) q.splice(j, 1);
      pair.whisper = null;
      engines.whisper.submitParts(id, pair.audio, pieces);
    }
    pair.audio = null;
  } else {
    // Corrección de la frase entera cuando ya se espera la de por tramos: no cuenta.
    if (pair.split && !m.split) return;
    pair.whisper = m;
    // La corrección por tramos espera a Kroko: su tiempo no cuenta para saber si la tarjeta gráfica da abasto.
    if (!m.skipped && !m.failed) { pair.corrMs = performance.now() - pair.at; if (!m.split) corrector.measure(pair.corrMs); }
  }
  const choose = (k, w) => (w && w.split ? chooseParts(k, w) : chooseFinal(k, w));
  if (pair.lines) {
    // La frase ya se mostró como definitiva. Si fue con la versión de Kroko, llega ahora la corrección; si fue con la
    // de Whisper (frase entera) y Kroko oyó dos idiomas, la corrección por tramos la sustituye.
    if (pair.kroko && pair.whisper) pairs.delete(id);
    // Whisper llegó antes y se mostró comparándolo con el texto en vivo; con la frase definitiva de Kroko se repite la
    // decisión (por ejemplo, Kroko eligió al final el otro idioma y Whisper había escrito una traducción).
    if (kind === 'kroko' && pair.shown === 'whisper' && !pair.split && pair.whisper && chooseFinal(pair.kroko, pair.whisper) === pair.kroko) {
      correctLines(pair.lines, pair.kroko);
      pair.shown = 'kroko'; corrector.stats.whisper--; corrector.stats.kroko++; showEngineInfo();
      return;
    }
    if (kind !== 'whisper') return;
    let used = false;
    if (m.split) {
      const best = choose(pair.kroko, m);
      used = best !== pair.kroko;
      if (used || pair.shown === 'whisper') correctLines(pair.lines, best);
    } else if (pair.shown === 'kroko' && chooseFinal(pair.kroko, m) === m) { correctLines(pair.lines, m); used = true; }
    if (!pair.counted) { pair.counted = true; tally(m, used); }
    return;
  }
  if (pair.kroko && pair.whisper) {
    clearTimeout(pair.timer);
    pairs.delete(id);
    const best = choose(pair.kroko, pair.whisper);
    tally(pair.whisper, best !== pair.kroko);
    commitFinal({ ...best, ms: pair.kroko.ms, seconds: pair.kroko.seconds, stream: true, corrMs: pair.corrMs });
    return;
  }
  if (kind === 'kroko') {
    const pending = transcript.findPending(id);
    const t = clean(m.text);
    if (pending && t) transcript.revise(pending, t, m.lang);
    pair.timer = setTimeout(() => {
      if (pairs.get(id) !== pair || pair.whisper) return;
      pair.lines = commitFinal(pair.kroko);
      pair.shown = 'kroko';
      if (!pair.lines.length) pairs.delete(id);
    }, t ? CORRECTION_WAIT_MS : EMPTY_WAIT_MS);
    return;
  }
  // También si Kroko va muy por detrás del audio (CPU modesta con buena tarjeta gráfica): Whisper no lo espera.
  const lag = engines.kroko.lag ? Math.max(engines.kroko.lag.en, engines.kroko.lag.es) : 0;
  if (EARLY_DECISION && !m.skipped && (wordsOf(pair.live).length >= 3 || lag > 1.5)) {
    if (chooseFinal({ text: pair.live, lang: pair.liveLang }, m) === m) {
      pair.lines = commitFinal({ ...m, ms: pair.corrMs, stream: true, corrMs: pair.corrMs });
      pair.shown = 'whisper'; pair.counted = true; tally(m, true);
    }
  }
}

// ---------- Corrección por turnos completos (ver js/turns.js) ----------
// Las frases ya se ven, corregidas una a una; cuando acaba el turno, Whisper lo oye entero y corrige sus líneas.
const TURN_BACKLOG_S = 12; // con más audio esperando, la tarjeta gráfica se reserva para las frases nuevas
const TURN_IDLE_MS = 2500;
const sentTurns = new Map(); // turnos enviados que esperan respuesta
const segLines = new Map();  // frase -> sus líneas en pantalla
const turns = new Turns((t) => {
  if (!corrector.active() || engines.whisper.backlog() > TURN_BACKLOG_S) return;
  sentTurns.set(t.id, t);
  engines.whisper.submitTurn(t.id, t.audio, t.lang);
  t.audio = null; // pasa al proceso de Whisper
});
let turnTimer = 0;
// Tras la última frase, el turno se cierra si nadie habla y no queda ninguna frase por terminar.
function turnSoon() {
  clearTimeout(turnTimer);
  turnTimer = setTimeout(() => { if ((running && !paused && segmenter.seg) || engines.kroko.ends.size) turnSoon(); else turns.close(); }, TURN_IDLE_MS);
}
function noteLines(id, lines) {
  segLines.set(id, lines);
  while (segLines.size > 60) segLines.delete(segLines.keys().next().value);
}
function turnResult(m) {
  const t = sentTurns.get(m.segment);
  sentTurns.delete(m.segment);
  const after = clean(m.parts && m.parts[0] ? m.parts[0].text : '');
  if (!t || m.failed || !after) return;
  // Línea de cada tramo. Si alguna ya no está, cambió de idioma o aún espera su propia corrección, el turno se deja como está.
  const lines = t.items.map((x) => { const l = segLines.get(x.seg); return l && l.length === x.parts ? l[x.part] : null; });
  if (lines.some((l) => !l || l.pending || l.lang !== t.lang || !transcript.lines.includes(l))) return;
  if (t.items.some((x) => pairs.has(x.seg) && pairs.get(x.seg).shown !== 'whisper')) return;
  const kroko = clean(t.kroko);
  if (!turnValid(kroko, after, t.lang)) return;
  shareText(restore(after, kroko), lines.map((l) => l.text)).forEach((text, i) => { if (text) transcript.revise(lines[i], text, t.lang); else transcript.remove(lines[i]); });
  corrector.stats.turns++;
  showEngineInfo();
}

// Cuenta qué versión quedó en cada frase corregida (Información técnica).
function tally(w, used) {
  const k = w && (w.skipped || w.failed) ? 'skipped' : used ? 'whisper' : 'kroko';
  corrector.stats[k]++;
  showEngineInfo();
}

// Partes de una versión final, ya limpias: una por idioma si la frase cambió de idioma.
function partsOf(m) {
  return (m.parts && m.parts.length > 1 ? m.parts : [{ text: m.text, lang: m.lang }])
    .map((p) => { const text = clean(p.text); return { text, lang: shownLang(text, p.lang) }; }).filter((p) => p.text);
}
// Un texto claramente en inglés va siempre a inglés (y uno en español, a español), lo escribiera el modelo que lo
// escribiera. Con un solo idioma elegido en Ajustes no hay nada que repartir.
const shownLang = (text, lang) => (settings.lang === 'auto' ? labelFor(text, lang) : lang);

const activeRecording = () => recording || (lastRecording && lastRecording.accepting() ? lastRecording : null);
// Registro al que pertenece una frase: con un registro recién empezado, las que se dijeron antes son del anterior. Si el
// anterior ya se cerró, no son de ninguno: al activar la traducción se traducen las últimas frases, y las de una llamada
// de ayer acababan en el registro de hoy.
function recordingOf(line) {
  const r = activeRecording(), o = olderRecording;
  if (r && o && o.accepting() && !r.lines.has(line.id) && (o.lines.has(line.id) || (line.start || line.t) < r.opened)) return o;
  if (r && !r.lines.has(line.id) && line.t < r.opened) return null;
  return r;
}
// Guarda la frase en su registro. Si ese registro ya no está en curso, se guarda al momento.
function trackLine(line, removed = false) {
  const r = recordingOf(line);
  if (!r) return;
  r.track(line, removed);
  const saved = r !== recording && r.save();
  if (r === endedEmpty && r.lines.size && !running && !starting) { showEnded(r); saved.then(() => showFinished(r)); }
}

// Corrección que llega después de mostrar la frase: se cambia el texto en su sitio (si la frase está
// seleccionada, la ventana espera a que se suelte la selección).
// Si la versión de Kroko ocupaba más líneas (una por idioma) que la corrección, las líneas que sobran se quitan:
// la corrección ya incluye ese texto y, si no, quedaría repetido.
function correctLines(lines, m) {
  const parts = partsOf(m);
  const shown = lines.filter((l) => transcript.lines.includes(l));
  if (!parts.length || !shown.length) return;
  const now = []; // las líneas que quedan: la corrección del turno las busca aquí
  let line = null;
  parts.forEach((p, i) => {
    if (i < shown.length) { line = shown[i]; now.push(line); transcript.revise(line, p.text, p.lang); return; }
    line = transcript.insertAfter(line, p.text, p.lang);
    line.start = shown[0].start;
    now.push(line);
    trackLine(line);
  });
  for (const extra of shown.slice(parts.length)) transcript.remove(extra);
  lines.splice(0, lines.length, ...now);
}

// Muestra la versión final de una frase (sustituye su texto provisional). Devuelve las líneas creadas.
function commitFinal(m) {
  const parts = partsOf(m);
  const first = parts[0] || { text: '', lang: m.lang };
  const pending = transcript.findPending(m.segment);
  // Momento en que empezó la frase, para poder escuchar el audio grabado desde ese punto.
  const begin = (pending ? pending.t : Date.now() - (m.ms || 0)) - (m.seconds || 0) * 1000;
  const made = [];
  let line = null;
  if (pending) { transcript.resolve(pending, first.text, first.lang); if (first.text) line = pending; }
  else {
    // Solo se borra la línea en vivo si era de esta misma frase (puede haber empezado otra).
    const sameSeg = !segmenter.seg || liveSeg === m.segment;
    if (first.text) line = transcript.add(first.text, first.lang, sameSeg);
    else if (sameSeg) transcript.setLive('', '');
  }
  if (line) made.push(line);
  // Una frase que cambió de idioma llega en partes: cada idioma va en su propia línea.
  for (const p of parts.slice(1)) if (line) { line = transcript.insertAfter(line, p.text, p.lang); made.push(line); }
  for (const l of made) { l.start = begin; trackLine(l); }
  if (streaming()) noteLines(m.segment, made);
  const rtf = m.seconds ? m.ms / 1000 / m.seconds : 0;
  if (m.stream) {
    const lag = Math.max(engines.kroko.lag.en, engines.kroko.lag.es);
    $('speed').textContent = ui`Frase final ${secs(m.ms || 0)} s después de terminar${m.corrMs ? ui` (corrección de la tarjeta gráfica: ${secs(m.corrMs)} s)` : ''}`
      + `${engines.kroko.jumped >= 1 ? ui` (el equipo va más lento que el habla: se saltaron ${Math.round(engines.kroko.jumped)} s de audio en esta sesión para seguir al día; faltan palabras donde aparece «…»)` : lag > 4 ? ui(' (el equipo va más lento que el habla: el texto llegará con retraso)') : ''}${slowdown.text() ? ` · ${slowdown.text()}` : ''}${running ? ` · ${listeningText()}${signalText()}` : ''}`;
  } else $('speed').textContent = ui`Última frase: ${secs(m.seconds * 1000)} s de audio procesados en ${secs(m.ms)} s${rtf > 1 ? ui(' (más lento que el habla: el texto llegará con algo de retraso)') : ''}`;
  return made;
}

function onResult(m, kind) {
  if (m.kind === 'final' && lcHybrid.ids().includes(m.segment)) {
    // La versión de nuestro motor sustituye al texto de Live Captions de esta frase.
    lcHybrid.done(m.segment, clean(m.text), m.lang);
    if (lcActive()) requestAnimationFrame(lcRender);
  }
  if (m.kind === 'final' && kind === 'kroko') lcCheckDeaf(m);
  if (m.kind === 'parts' && sentTurns.has(m.segment)) { turnResult(m); return; }
  // Corrección por tramos de una frase con dos idiomas (ver splitPieces).
  if (m.kind === 'parts') { if (pairs.has(m.segment)) pairResult({ ...m, kind: 'final', split: true }, kind); return; }
  if (m.kind === 'final' && pairs.has(m.segment)) {
    pairResult(m, kind);
    // Después de la frase: su propia corrección va delante de la del turno.
    if (kind === 'kroko' && gpuProfile()) { turns.final(m); turnSoon(); }
    return;
  }
  // Corrección de una frase que ya no la espera (se cerró sin texto de Kroko): no se añade sin comparar.
  if (kind === 'whisper' && streaming()) return;
  if (m.kind === 'final') { commitFinal(m); if (kind === 'kroko' && gpuProfile()) { turns.final(m); turnSoon(); } }
  else if (m.kind === 'live' && segmenter.seg && segmenter.seg.id === m.segment) {
    liveSeg = m.segment;
    transcript.setLive(clean(m.text), m.lang);
  }
}

// ---------- Captura ----------
const capture = new AudioCapture(onSamples);
capture.native = nativeAudio;
const segmenter = new Segmenter(SEGMENTATION);
let running = false; // hay una sesión abierta, también en pausa
let paused = false;
let lastLiveLen = 0;

function onSamples(samples) {
  if (closing || paused) return; // la sesión ya se detuvo y solo se está cerrando la grabación
  renderMeters(capture.levels(), running);
  // Kroko escucha sin cortes: recibe todo el audio, no solo las frases.
  const stream = streaming();
  if (stream && running) engines.kroko.feed(samples);
  onSegmenterEvents(samples, stream);
  // En los silencios largos los modelos descansan; se decide después del detector de frases, que puede haber abierto
  // una frase en este mismo bloque (el bloque ya está guardado y se envía al reanudar).
  if (stream && running) engines.kroko.watch(samples);
}

// Última muestra analizada y su momento: sitúa en el reloj de la página lo que dicen los modelos (ver pageTime).
const segClock = { head: 0, now: 0 };
function onSegmenterEvents(samples, stream) {
  const now = performance.now(), head = segmenter.total + segmenter.pending.length + samples.length;
  segClock.head = head; segClock.now = now;
  for (const ev of segmenter.push(samples)) {
    if (ev.type === 'start') lastLiveLen = 0;
    // Con Live Captions: la frase se cierra en el momento en que terminó su audio (siempre, para que cada palabra de
    // Live Captions quede en su frase aunque ahora no se muestre); su texto provisional es el de Live Captions y se
    // completa con las palabras que lleguen tarde hasta que llega la versión final.
    if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED && lcRunning) lcClose(ev.seg.id, now - (head - ev.seg.end) / 16);
    if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED && lcActive()) {
      lcRender();
      const p = lcHybrid.pending(ev.seg.id);
      asr.submitFinal(ev.seg, Segmenter.audioOf(ev.seg), p && p.text ? { text: clean(p.text), lang: p.lang } : {});
      continue;
    }
    // Menos de ~0,3 s de voz suele ser un golpe o un ruido: no se transcribe.
    if (ev.type === 'end' && ev.seg.voiced >= MIN_VOICED) {
      // El texto provisional se queda en su sitio (más tenue) hasta que llega la versión final. Su idioma sirve
      // de pista a la corrección de la tarjeta gráfica.
      const live = transcript.live && liveSeg === ev.seg.id ? transcript.live : null;
      if (live) transcript.addPending(ev.seg.id, live.raw, live.lang);
      asr.submitFinal(ev.seg, Segmenter.audioOf(ev.seg), live ? { text: live.raw, lang: live.lang } : {});
    }
    else if (ev.type === 'end' && lcActive()) continue; // golpe o ruido: sus palabras, si las hay, siguen en vivo
    else if (ev.type === 'end' && liveSeg === ev.seg.id) transcript.setLive('', '');
    if (ev.type === 'grow' && settings.live && !stream) {
      // Recalcula la línea en vivo en cuanto el motor queda libre: Moonshine cada ~0,25 s de audio nuevo,
      // Whisper cada ~0,6 s porque siempre procesa 30 s de audio aunque la frase sea corta.
      // Parakeet vuelve a procesar toda la frase en cada paso: el texto provisional se calcula cada ~1 s y solo
      // en equipos con margen (en uno lento, como el Zenbook, se reserva la CPU para las frases finales).
      const live = asr.live();
      // En un ordenador rápido (Parakeet a menos de 0,15 s por segundo de audio), cada ~0,5 s.
      const step = live.kind === 'whisper' ? 9600 : live.kind === 'parakeet' ? (live.rtf != null && live.rtf < 0.15 ? 8000 : 16000) : 4000;
      // Sin medición todavía: si Parakeet solo hace el texto provisional (otra unidad hace el final), se prueba.
      const roomy = live.kind !== 'parakeet' || (live.rtf == null ? asr.final() !== live : live.rtf < 0.3);
      if (roomy && ev.seg.length - lastLiveLen >= step && ev.seg.voiced > 3) {
        if (asr.submitLive(ev.seg, Segmenter.audioOf(ev.seg, false))) lastLiveLen = ev.seg.length;
      }
    }
  }
}

let starting = false;
// Canal entre pestañas de Interpreter Pro: el botón «Detener la otra pestaña» del aviso de varias pestañas.
const tabsChannel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('interpreter-pro') : null;
if (tabsChannel) {
  tabsChannel.onmessage = (e) => {
    if (!e.data || e.data.type !== 'detener' || !running) return;
    stop();
    setStatus(ui('Detenido desde otra pestaña de Interpreter Pro, que pidió el procesador para ella.'));
  };
}
// Bloqueo compartido con las demás pestañas de Interpreter Pro (ver js/engine-lock.js).
let engineLock = null;
function releaseEngineLock() { if (engineLock) { engineLock.release(); engineLock = null; } }
let closing = null; // grabación anterior que aún se está cerrando: la captura nueva espera a que termine
let activeSource = ''; // fuente de la sesión en curso (el ajuste puede cambiarse mientras se escucha)
const micRestart = onceEvery(RESTART_EVERY);
async function start() {
  setStartDisabled(true);
  starting = true;
  historyUI.showAll(); // el texto en vivo sigue debajo de «Todo el texto»
  showHome();
  if (closing) await closing;
  // La corrección de la traducción que no se pudo cargar se vuelve a intentar en cada sesión.
  if (refiner.state === 'off') refiner.stop(true);
  await applyAsrRefine();
  showCaptionsHint();
  // La pantalla ya compartida en el clic pasa a esta captura.
  const display = settings.source !== 'mic' ? pendingDisplay : null;
  if (display) pendingDisplay = null; else dropPendingDisplay();
  engineLock = await takeEngineLock(engineLock);
  if (engineLock.busy) {
    // Se avisa sin impedir el uso: la persona decide si detiene la otra pestaña.
    showNote(ui('Hay otra pestaña de Interpreter Pro escuchando o haciendo la prueba de precisión. Las dos comparten el procesador y el texto puede retrasarse. Para un funcionamiento normal, detenga o cierre la otra pestaña.'),
      { help: 'otra-pestana', actions: [tabsChannel && { label: ui('Detener la otra pestaña'), run: () => { tabsChannel.postMessage({ type: 'detener' }); showNote(ui('Se pidió a las demás pestañas de Interpreter Pro que se detengan. Si la otra es la prueba de precisión, deténgala o ciérrela desde esa pestaña.')); } }] });
  }
  try {
    setStatus(ui('Cargando el modelo…'), 'busy');
    await engineDefaultReady;
    await asr.load();
    refreshUsage();
    setStatus(ui('Solicitando acceso al audio…'), 'busy');
    capture.onSourceEnded = (kind, label, alive) => {
      if (!running) return;
      if (paused && !alive) { stop(); setStatus(ui('La fuente de audio se desconectó durante la pausa y la sesión finalizó. Pulse Iniciar para seguir.'), 'error'); return; }
      const name = kind === 'mic' ? ui`el micrófono (${label || ui('sin nombre')})` : ui('el audio del sistema');
      console.warn('Fuente terminada:', kind, label);
      const again = { label: ui('Volver a empezar la escucha'), run: async () => { hideNote(); if (running) stop(); await start(); } };
      if (alive) {
        showNote(ui`Se interrumpió ${name}. La captura continúa con la otra fuente.`, { help: 'audio', actions: [!needsShare() && again] });
        setStatus(listeningText(), 'on');
      } else if (activeSource === 'mic' && micRestart()) {
        // El micrófono se desconectó: se sigue solo con el predeterminado de Windows, si hay otro.
        stop();
        start().then(() => { if (running) showNote(ui`Se interrumpió ${name}. Interpreter Pro volvió a empezar la escucha automáticamente con ${capture.micLabel ? ui`el micrófono «${capture.micLabel}»` : ui('el micrófono predeterminado')}.`, { help: 'audio' }); });
      } else { stop(); setStatus(ui`Se interrumpió ${name} y no queda ninguna fuente activa. Pulse Iniciar para reanudar.`, 'error'); }
    };
    activeSource = settings.source;
    capture.stop(); // por si quedó abierta una captura anterior
    await capture.start(settings.source, micEffectiveId(), settings.source === 'mic' ? '' : resolveSysDevice(), { denoise: settings.denoise && !MOBILE, denoiseSys: settings.denoiseSys && !MOBILE, display });
    listDevices();
    await startRecording();
    if (streaming()) engines.kroko.reset();
    lcStart();
    running = true;
    paused = false;
    if (streaming() && !slowdown.watching) { slowdown.watching = true; watchCpu(slowdown); }
    document.body.dataset.running = 'true';
    showSession();
    setStatus(listeningText(), 'on');
    keepAwake(true);
  } catch (err) {
    // El permiso denegado o la pantalla no compartida son decisiones de la persona, no fallos de la aplicación.
    releaseEngineLock();
    capture.stop();
    if (display) display.getTracks().forEach((t) => t.stop());
    setStatus(friendlyError(err), 'error');
    if (err && err.name === 'ShareError' && !MOBILE) openGuide('share', err);
  } finally {
    starting = false;
    setStartDisabled(false);
    showCaptionsHint();
    showHome();
  }
}

// La frase que se estaba diciendo se cierra y se transcribe; Live Captions deja de leerse. Al pausar y al finalizar.
function closePhrase() {
  const seg = segmenter.flush();
  // Mismo umbral que durante el dictado: un golpe o el clic de Finalizar no se transcriben.
  if (seg && seg.voiced >= MIN_VOICED && lcRunning) { lcClose(seg.id, performance.now()); lcRender(); }
  if (seg && seg.voiced >= MIN_VOICED) asr.submitFinal(seg, Segmenter.audioOf(seg));
  lcStop();
  if (streaming()) engines.kroko.flush();
}

// Pausa: no se escucha, no se transcribe y no se guarda nada, pero la sesión sigue abierta. La captura no se cierra, así
// que «Reanudar» es inmediato, sigue en el mismo registro y no vuelve a pedir que se comparta la pantalla.
function pause() {
  if (!running || paused) return;
  closePhrase();
  paused = true;
  if (recording) recording.pause();
  capture.hold(true);
  renderMeters({}, false);
  keepAwake(false);
  showSession();
  setStatus(ui('En pausa'), 'paused');
}
function resume() {
  if (!running || !paused) return;
  turns.close();
  if (streaming()) engines.kroko.reset(true);
  paused = false;
  capture.hold(false);
  if (recording) recording.resume();
  lcStart();
  keepAwake(true);
  showSession();
  setStatus(listeningText(), 'on');
}
// «Finalizar»: cierra el registro y muestra su texto en esta ventana, también si los subtítulos estaban en la flotante.
function finish() {
  if (!running) return;
  const rec = recording;
  const closed = stop();
  showWorkspace();
  if (rec) closed.then(() => showFinished(rec));
}
// Solo la sesión que acaba de terminar: «Copiar texto» y la descarga afectan a ese registro. Sin ninguna frase, un
// registro de solo texto no se guarda y se queda «Todo el texto».
function showFinished(rec) {
  if (running || starting || !isWorkspace() || rec !== lastRecording || (rec.text && !rec.lines.size)) return;
  historyUI.select(rec.id).catch((e) => console.warn('No se pudo abrir el registro:', e));
}
let endedEmpty = null; // registro que finalizó sin ninguna frase: la última puede llegar unos segundos después
function showEnded(rec) {
  endedEmpty = rec && !rec.lines.size ? rec : null;
  setStatus(rec && !rec.text ? ui`Sesión finalizada. ${endedEmpty ? ui('No se detectó ninguna frase; el audio queda') : ui('El texto y el audio quedan')} en el Registro.`
    : endedEmpty ? ui('Sesión finalizada. No se detectó ninguna frase.') : ui('Sesión finalizada. El texto queda en el Registro.'));
}
// Todo lo que cambia con el estado de la sesión: mandos, portada, ventana flotante y subtítulos vacíos.
function showSession() {
  document.body.dataset.paused = String(paused);
  for (const b of document.querySelectorAll('[data-action="pause"]')) b.querySelector('.lbl').textContent = paused ? ui('Reanudar') : ui('Pausar');
  syncToggle();
  showCaptionsHint();
  showStartLabels();
  showHome();
}

// Devuelve una promesa que se cumple con el registro ya guardado.
function stop() {
  if (!paused) closePhrase();
  corrector.reset();
  // La grabación se cierra antes de liberar el micrófono para no perder los últimos segundos de audio.
  const rec = recording;
  recording = null;
  // Se libera la captura (micrófono y sistema). Antes no se liberaba y, al pulsar Iniciar de nuevo, el audio
  // llegaba duplicado (dos capturas a la vez) y el texto salía sin sentido.
  // Si se vuelve a empezar enseguida, start() espera a `closing`: antes, el cierre podía apagar la captura nueva.
  let closed = Promise.resolve();
  if (rec && rec.text) { capture.stop(); closed = rec.stop().then(() => historyUI.refresh()); }
  else if (rec) closed = closing = rec.stop().catch((e) => console.warn('Al cerrar la grabación:', e)).then(() => { capture.stop(); closing = null; refreshUsage(); return historyUI.refresh(); });
  else capture.stop();
  running = false;
  paused = false;
  releaseEngineLock();
  document.body.dataset.running = 'false';
  showSession();
  renderMeters({}, false);
  keepAwake(false);
  showEnded(rec);
  return closed;
}

// ---------- Registros ----------
// Cada sesión de escucha queda en un registro. Con «Registrar audio», siempre en uno nuevo. Con solo texto, en uno
// nuevo o a continuación del último, según settings.newRecord. fresh: nuevo aunque el ajuste diga continuar.
async function startRecording(fresh = false) {
  const before = lastRecording;
  try {
    if (settings.historyMode !== 'manual') {
      const last = settings.newRecord || fresh ? null : await lastTextSession();
      if (last && before && before.id === last.id && !before.discarded) { before.reopen(); recording = before; }
      else recording = new Recording(null, { text: true, resume: last, onSaved: () => historyUI.refresh() });
      opened(before);
      historyUI.refresh();
      return;
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const r = capture.recordStream();
    recording = new Recording(r && r.stream, {
      ...(r || {}),
      onError: () => showNote(ui('No se está pudiendo guardar el audio del registro (suele deberse a poco espacio libre en el disco o a la navegación privada). Los subtítulos y el texto continúan con normalidad.'),
        { help: 'grabaciones', actions: [{ label: ui('Ver los registros guardados'), run: () => { hideNote(); openHistory(); setNav(true); } }] }),
    });
    opened(before);
    recording.save().then(() => historyUI.refresh());
  } catch (e) {
    console.warn('No se pudo iniciar la grabación:', e);
    recording = null;
  }
}
function opened(before) {
  if (recording !== before) recording.opened = Date.now(); // si continúa el mismo, sus frases siguen siendo suyas
  olderRecording = before && before !== recording ? before : null;
  lastRecording = recording;
}
// «Nuevo registro» mientras se escucha: el actual se cierra y lo que se diga desde ahora va a otro, sin cortar.
async function splitRecording() {
  const old = recording;
  if (!running || !old) return;
  await startRecording(true);
  if (paused && recording) recording.pause();
  await old.stop();
  await historyUI.refresh();
  refreshUsage();
}
// Las frases que llegan durante la escucha (o justo después de Finalizar) quedan en su registro.
transcript.subscribe((ev) => {
  if (!ev.line) return;
  if (ev.type === 'remove') trackLine(ev.line, true);
  else if (['add', 'insert', 'update', 'tr'].includes(ev.type) && (ev.type !== 'tr' || ev.line.tr)) trackLine(ev.line);
});
const startButtons = () => document.querySelectorAll('[data-action="start"]');
function setStartDisabled(on) { for (const b of startButtons()) b.disabled = on; }
// Qué se guarda, en el botón de la barra: el ajuste o, mientras se escucha, lo que se está guardando de verdad.
function showStartLabels() {
  const rec = settings.historyMode === 'manual';
  document.body.dataset.rec = String(rec);
  const now = running && recording ? !recording.text : rec;
  $('save-label').textContent = now ? ui('Texto y audio') : ui('Solo el texto');
  $('save-menu').dataset.audio = String(now);
  for (const b of document.querySelectorAll('[data-action="start"]')) b.title = rec ? ui('Iniciar los subtítulos y registrar el audio') : '';
}
// Indicación tenue en los subtítulos vacíos: qué hacer, o que ya se está escuchando.
function showCaptionsHint() {
  const live = paused ? ui('En pausa. Pulse «Reanudar» para seguir.') : running ? ui('Escuchando. El texto aparecerá aquí en cuanto alguien hable.')
    : starting ? ui('Preparando el reconocimiento de voz…')
    : ui`Pulse Iniciar. Los subtítulos aparecerán aquí.`;
  dockView.root.style.setProperty('--cap-ph', JSON.stringify(live));
  for (const f of floats()) for (const v of f.views) v.root.style.setProperty('--cap-ph', JSON.stringify(live));
}

// Sin Mezcla estéreo ni cable virtual, el audio del sistema se obtiene compartiendo la pantalla.
const needsShare = () => !MOBILE && settings.source !== 'mic' && resolveSysDevice() === DISPLAY;

function syncToggle() {
  if (!floating) return;
  const waiting = !running && needsShare();
  floating.doc.getElementById('float-toggle').textContent = running ? ui('Finalizar') : waiting ? ui('Compartir el sonido del equipo') : settings.historyMode === 'manual' ? ui('● Iniciar') : ui('Iniciar');
  floating.doc.body.classList.toggle('running', running);
  floating.doc.body.classList.toggle('paused', paused);
  const p = floating.doc.getElementById('float-pause');
  p.hidden = !running;
  p.textContent = paused ? ui('Reanudar') : ui('Pausar');
  // Mientras espera ese clic, o con la captura detenida, la barra queda siempre visible aunque la ventana sea discreta.
  floating.doc.body.classList.toggle('needs-share', waiting);
  for (const f of floats()) f.doc.body.classList.toggle('idle', !running || paused);
}

// Señales que explican un texto peor: eco de los altavoces y sonido del equipo muy bajo (ver js/level.js).
function signalText() {
  const { echo, sys } = capture.signal || {}, dB = (x) => Math.round(20 * Math.log10(x));
  return `${sys ? ui` · Señal del equipo ${dB(sys.level)} dB${sys.gain > 1.5 ? ui`, subida ${dB(sys.gain)} dB` : ''}` : ''}${echo ? ui(' · El micrófono también oye los altavoces: se baja mientras suena el equipo') : ''}`;
}

function listeningText() {
  const mic = (capture.micLabel ? ui`micrófono (${capture.micLabel})` : ui('micrófono')) + (capture.denoised ? ui(' con reducción de ruido') : '');
  const sys = (capture.sysLabel ? ui`sonido del equipo (${capture.sysLabel})` : ui('sonido del equipo')) + (capture.sysDenoised ? ui(' con reducción de ruido') : '');
  const lc = lcRunning && lcBridge.state === 'ready' ? ui(' · texto en vivo de Live Captions') : '';
  return { mic: ui`Escuchando: ${mic}`, system: ui`Escuchando: ${sys}`, both: ui`Escuchando: ${mic} y ${sys}` }[activeSource || settings.source] + lc;
}

function friendlyError(err) {
  const n = err && err.name;
  if (n === 'NotAllowedError') return ui('No se concedió permiso para usar el micrófono. Pulse Iniciar de nuevo y acepte el permiso.');
  if (n === 'ShareError') return shareErrorText(err.reason);
  if (n === 'NotFoundError') return ui('No se encontró ningún micrófono.');
  if (n === 'OverconstrainedError') return ui('El dispositivo de audio elegido ya no está disponible. Elija otro en Ajustes › Audio y pulse Iniciar.');
  if (n === 'NotReadableError') return ui('El micrófono está en uso por otra aplicación o no está disponible.');
  if (err && err.download) return ui`No se pudo descargar el modelo de reconocimiento: ${err.download.reason}${fileNote(err.download)}. Compruebe la conexión a Internet y pulse Iniciar de nuevo.`;
  return (err && err.message) || String(err);
}

// Dispositivos de audio. Los altavoces no se pueden abrir directamente desde el navegador, pero Windows los
// ofrece como una entrada más: Mezcla estéreo, o la salida de un cable virtual (VB-Cable, VoiceMeeter).
// Esa entrada se elige sola; compartir pantalla queda como último recurso.
let inputs = [];
let commsDev = null; // micrófono predeterminado para comunicaciones (Chrome y Edge en Windows)
let defaultDev = null;
const bareLabel = (l) => (l || '').replace(/^(communications|comunicaciones|default|predeterminado)\s*-\s*/i, '');

// Sin elección manual se usa el micrófono predeterminado para comunicaciones del sistema, si el navegador lo ofrece.
function micEffectiveId() {
  return settings.micDeviceId || (commsDev ? 'communications' : '');
}
// El dispositivo real detrás del micrófono que se usará (para no tomarlo nunca como audio del sistema).
function micPhysical() {
  if (settings.micDeviceId) return inputs.find((d) => d.deviceId === settings.micDeviceId) || null;
  const d = commsDev || defaultDev;
  if (!d) return null;
  const name = bareLabel(d.label);
  return inputs.find((x) => x.label === name) || null;
}
// Los nombres se muestran como en Windows (y en Vibe): «Micrófono (Logi USB Headset)», «Altavoces (Realtek(R) Audio)»,
// y los predeterminados como «Comunicaciones - …» y «Predeterminado - …», igual que en la configuración de sonido.
function micDefaultText() {
  const d = commsDev || defaultDev;
  const name = d ? deviceName(d.label) : '';
  if (!name) return commsDev ? ui('Dispositivo de comunicación predeterminado') : ui('Dispositivo predeterminado');
  return `${commsDev ? ui('Comunicaciones') : ui('Predeterminado')} - ${name}`;
}
// Nombre del micrófono que se usará, o '' si el navegador aún no da los nombres.
function micName() {
  const d = micPhysical() || commsDev || defaultDev;
  return d ? deviceName(d.label) : '';
}
// Nombre de la fuente del sonido del equipo que se usará, o '' si se comparte la pantalla o no se conoce.
function sysName() {
  const id = resolveSysDevice();
  if (isNative(id)) {
    const outs = nativeAudio.outputs || [];
    const d = id === NATIVE ? nativeAudio.defaultOutput : outs.find((x) => x.id === id);
    return d ? d.name : '';
  }
  const dev = inputs.find((d) => d.deviceId === id);
  return dev ? deviceName(dev.label) : '';
}
async function listDevices({ outputs = true } = {}) {
  if (outputs && nativeOk()) nativeAudio.list();
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  commsDev = all.find((d) => d.deviceId === 'communications') || null;
  defaultDev = all.find((d) => d.deviceId === 'default') || null;
  inputs = all.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications');
  const named = inputs.some((d) => d.label);
  // Sin permiso del micrófono, el navegador no da los nombres de los micrófonos (sí los da el programa para Windows
  // de las salidas, por eso «Sonido del equipo» sí los mostraba). Si el permiso ya está concedido (siempre en el
  // programa, y en el navegador tras aceptarlo una vez), se piden los nombres solos; si no, se ofrece el botón.
  if (!named && inputs.length) autoDeviceNames();
  $('dev-permission').hidden = named || !inputs.length || settings.source === 'system';

  for (const mic of document.querySelectorAll('select[data-mic-list]')) {
    mic.replaceChildren(new Option(micDefaultText(), ''));
    inputs.forEach((d, i) => mic.append(new Option(deviceName(d.label) || ui`Entrada de audio ${i + 1}`, d.deviceId)));
    mic.value = inputs.some((d) => d.deviceId === settings.micDeviceId) ? settings.micDeviceId : '';
  }

  const sys = $('sys-device');
  const loops = loopbacks();
  const keep = settings.sysDeviceId;
  const group = (label, items) => {
    const g = document.createElement('optgroup');
    g.label = label;
    items.forEach(([text, value]) => g.append(new Option(text, value)));
    sys.append(g);
  };
  if (nativeOk()) {
    // En el programa para Windows: las salidas de audio de Windows, con sus nombres. La primera opción sigue a la
    // salida predeterminada aunque cambie (por ejemplo, al conectar unos auriculares).
    const outs = nativeAudio.outputs;
    const def = nativeAudio.defaultOutput;
    sys.replaceChildren(new Option(def ? ui`Predeterminado - ${def.name}` : ui('Predeterminado - salida de audio de Windows'), ''));
    const items = (outs || []).map((d) => [d.name, d.id]);
    // La salida elegida antes de que llegue la lista, o desconectada ahora: se conserva el ajuste.
    if (keep && keep !== NATIVE && isNative(keep) && !items.some(([, v]) => v === keep)) items.push([outs ? ui('Salida elegida (no conectada ahora)') : ui('Salida elegida'), keep]);
    if (items.length) group(ui('Altavoces y auriculares'), items);
  } else {
    const best = loops[0];
    sys.replaceChildren(new Option(best && best.label ? ui`Automático - ${deviceName(best.label)}` : ui('Automático (recomendado)'), ''));
  }
  if (loops.length) group(ui('Entradas que traen el sonido del equipo'), loops.map((d) => [deviceName(d.label), d.deviceId]));
  // Solo se ofrecen entradas que traen el sonido del equipo: elegir aquí un micrófono mezclaría dos veces
  // la misma voz (con retraso y ruido distintos) y empeoraría la precisión.
  const share = new Option(ui('Compartir la pantalla con sonido (sin instalar nada)'), DISPLAY);
  if (!navigator.mediaDevices.getDisplayMedia) share.disabled = true;
  sys.append(share);
  // Las salidas de Windows siguen siendo válidas fuera del programa (o antes de que responda): se resuelven en
  // resolveSysDevice().
  const valid = keep === DISPLAY || isNative(keep) || loops.some((d) => d.deviceId === keep);
  // Un ajuste guardado que apunta a un micrófono (de versiones anteriores) vuelve a Automático.
  if (keep && !valid && named) { settings.sysDeviceId = ''; saveSettings(); }
  // NATIVE (versiones 0.3 y 0.4 del programa) es la misma salida predeterminada que la primera opción.
  sys.value = valid && (!isNative(keep) || (nativeOk() && keep !== NATIVE)) ? keep : '';
  showSysChoice();
}

// Entradas que traen el sonido de la computadora, de la mejor a la peor, sin la que se usa como micrófono
// (por ejemplo, un cable virtual que se use como micrófono).
function loopbacks() {
  const micDev = micPhysical();
  const micId = micDev ? micDev.deviceId : '';
  return inputs
    .filter((d) => loopbackRank(d.label) >= 0 && !(micId && d.deviceId === micId))
    .sort((a, b) => loopbackRank(a.label) - loopbackRank(b.label));
}

function resolveSysDevice() {
  const chosen = settings.sysDeviceId;
  if (isNative(chosen) && nativeOk()) {
    // Una salida concreta que ya no está conectada: la predeterminada de Windows.
    const outs = nativeAudio.outputs;
    return chosen !== NATIVE && outs && !outs.some((d) => d.id === chosen) ? NATIVE : chosen;
  }
  if (chosen === DISPLAY || loopbacks().some((d) => d.deviceId === chosen)) return chosen;
  // En el programa para Windows, lo automático es escuchar los altavoces directamente.
  if (nativeOk()) return NATIVE;
  const best = loopbacks()[0];
  return best ? best.deviceId : DISPLAY;
}

// Estado del sonido del equipo en Ajustes: qué entrada se usará y, si hace falta, la guía que corresponde.
function showSysChoice() {
  showSourceSummary();
  const box = $('sys-box');
  if (!box) return;
  const id = resolveSysDevice();
  const dev = inputs.find((d) => d.deviceId === id);
  const named = inputs.some((d) => d.label);
  const canShare = shareKind() !== 'none';
  const cableName = (d) => (isCable(d.label) ? 'VB-Cable' : ui('una entrada que capta el sonido del equipo'));
  let state; let icon; let title; let text; let actions = [];
  if (isNative(id)) {
    state = 'cable'; icon = '✓';
    const name = sysName();
    title = name ? ui`Se escucha «${name}»` : ui('Se usan los altavoces de Windows');
    text = ui`${id === NATIVE ? ui('El programa escucha directamente lo que suena por la salida de audio predeterminada de Windows') : ui('El programa escucha directamente lo que suena por esa salida de audio')}, sin compartir la pantalla. Mientras escucha un registro del Historial, ese sonido no se transcribe.`;
  } else if (dev) {
    state = 'cable'; icon = '✓';
    title = ui`Se usa ${cableName(dev)}`;
    text = ui`El sonido del equipo llega por «${deviceName(dev.label)}», sin compartir la pantalla.`;
    if (isCable(dev.label) && WIN) actions = [[ui('Comprobar VB-Cable'), 'cable:3']];
  } else if (settings.sysDeviceId === DISPLAY && canShare) {
    state = 'share'; icon = '🖥';
    title = ui('Se compartirá la pantalla');
    text = ui('Al pulsar Iniciar, el navegador pedirá compartir la pantalla. Solo se utiliza el sonido.');
    actions = [[ui('Ver cómo compartir el sonido'), 'share']];
  } else if (!named && inputs.length) {
    state = 'names'; icon = '?';
    title = WIN ? ui('¿Tiene VB-Cable instalado?') : ui('Buscar una entrada del sonido del equipo');
    text = ui`Para comprobarlo, el navegador debe permitir el acceso al micrófono.${canShare ? ui(' Si no lo tiene, al pulsar Iniciar se compartirá la pantalla para obtener el sonido.') : ''}`;
    actions = [[WIN ? ui('Buscar VB-Cable') : ui('Buscar'), 'scan', true]];
    if (WIN) actions.push([ui('Guía de VB-Cable'), 'cable:0']);
  } else if (canShare) {
    state = 'share'; icon = '🖥';
    title = ui('Se compartirá la pantalla');
    text = WIN
      ? ui('Al pulsar Iniciar, el navegador pedirá compartir la pantalla para obtener el sonido. Para no tener que hacerlo cada vez, instale VB-Cable (gratuito).')
      : ui('Al pulsar Iniciar, el navegador pedirá compartir la pantalla para obtener el sonido. Solo se utiliza el sonido.');
    actions = [[ui('Ver cómo compartir el sonido'), 'share']];
    if (WIN) actions.unshift([ui('Instalar VB-Cable (recomendado)'), 'cable:0', true]);
    if (WIN && !lcBridge.available) actions.push([ui('Programa para Windows (sin compartir la pantalla)'), 'program']);
  } else {
    state = 'none'; icon = '!';
    title = ui('Este navegador no puede captar el sonido del equipo');
    text = WIN ? ui('Instale VB-Cable o abra Interpreter Pro en Google Chrome o Microsoft Edge.') : ui('Abra Interpreter Pro en Google Chrome o Microsoft Edge, o utilice solo el micrófono.');
    if (WIN) actions = [[ui('Instalar VB-Cable'), 'cable:0', true]];
  }
  box.dataset.state = state;
  box.replaceChildren();
  const ico = document.createElement('span');
  ico.className = 'sb-ico';
  ico.setAttribute('aria-hidden', 'true');
  ico.textContent = icon;
  const t = document.createElement('strong');
  t.textContent = title;
  const p = document.createElement('p');
  p.textContent = text;
  box.append(ico, t, p);
  if (actions.length) {
    const row = document.createElement('div');
    row.className = 'sb-actions';
    for (const [label, act, primary] of actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = primary ? 'primary small-btn' : 'ghost small-btn';
      b.textContent = label;
      b.dataset.sysAction = act;
      row.append(b);
    }
    box.append(row);
  }
}

// Resumen en la portada de lo que se va a escuchar, con acceso directo para cambiarlo.
function showSourceSummary() {
  const el = $('source-sum');
  if (!el) return;
  const change = $('source-change');
  if (!MOBILE && !settings.onboarded) {
    el.textContent = ui('Al pulsar Iniciar podrá elegir qué subtitular.');
    change.hidden = true;
    return;
  }
  change.hidden = MOBILE;
  // Con los nombres de Windows cuando se conocen: «Escucha Altavoces (Realtek(R) Audio) y Micrófono (Logi USB Headset).»
  const strong = (t) => Object.assign(document.createElement('strong'), { textContent: t });
  const src = MOBILE ? 'mic' : settings.source;
  const mic = micName() || ui('el micrófono');
  const sys = src === 'mic' ? '' : sysName() || (resolveSysDevice() === DISPLAY ? ui('el sonido del equipo (compartiendo la pantalla)') : ui('el sonido del equipo'));
  if (src === 'mic') el.replaceChildren(ui('Escucha '), strong(mic), '.');
  else if (src === 'system') el.replaceChildren(ui('Escucha '), strong(sys), '.');
  else el.replaceChildren(ui('Escucha '), strong(sys), ui(' y '), strong(mic), '.');
}

async function askDeviceNames(silent = false) {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
  } catch (e) { if (silent) return; setStatus(friendlyError(e), 'error'); }
  await listDevices();
}
// Una sola vez por página y solo si no aparecerá ninguna ventana de permiso: dentro del programa para Windows (que
// concede el micrófono a la página) o con el permiso ya concedido en este navegador. El micrófono se abre y se
// cierra al momento, solo para leer los nombres.
let namesAsked = false;
async function autoDeviceNames() {
  if (namesAsked || MOBILE || running || starting) return;
  namesAsked = true;
  let granted = lcBridge.available;
  if (!granted && navigator.permissions && navigator.permissions.query) {
    try { granted = (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch (e) { /* */ }
  }
  if (granted) await askDeviceNames(true);
}

// ---------- Dónde se ven los subtítulos ----------
// Acoplado: en esta misma ventana, con los ajustes a un lado (también en teléfonos y tabletas, a pantalla
// completa). Desacoplado: en una ventana flotante siempre visible (Document Picture-in-Picture en Chrome y
// Edge 116 o posterior; ventana convencional en versiones anteriores). La portada queda como pantalla principal.
let floating = null;
let floatingEs = null; // segunda ventana: el español, con «En dos ventanas»
const floats = () => [floating, floatingEs].filter(Boolean);
let privacyUI = null; // espacio ocupado en Ajustes → Privacidad y datos (se recalcula al abrir los ajustes)
const refreshUsage = () => { if (privacyUI) privacyUI.refresh(); };
const settingsBody = $('settings-body');
const workspace = $('workspace');
const isWorkspace = () => document.body.dataset.view === 'workspace';
const WIDE = () => !MOBILE && window.innerWidth > 1000;

// El contenido de Ajustes se muestra en el diálogo (desde la portada) o en el panel lateral del modo acoplado.
function placeSettings() {
  const target = isWorkspace() && !$('settings-dlg').open ? $('ws-side-slot') : $('settings-dlg');
  if (settingsBody.parentElement !== target) target.append(settingsBody);
}
function setSide(open, remember = false) {
  workspace.dataset.side = open ? 'open' : 'closed';
  $('ws-side-toggle').setAttribute('aria-expanded', String(open));
  if (remember && WIDE()) { settings.sidePanel = open; saveSettings(); }
  if (open) { listDevices(); refreshUsage(); }
}
// Subtítulos e historial son una sola vista. nav: abrir la lista de grabaciones (desde «Historial» en la portada).
function showWorkspace(nav = false) {
  setNav(nav === true || $('hist').dataset.nav === 'open');
  if (!isWorkspace()) {
    document.body.dataset.view = 'workspace';
    $('cover').hidden = true;
    workspace.hidden = false;
    // Desde «Historial» los ajustes se pliegan para dejar sitio a la lista de grabaciones.
    setSide(WIDE() && settings.sidePanel !== false && nav !== true);
    placeSettings();
    historyUI.show();
  }
  dockView.toBottom();
  showHome();
}
function showCover() {
  if (isWorkspace()) historyUI.hide();
  document.body.dataset.view = 'cover';
  workspace.hidden = true;
  $('cover').hidden = false;
  for (const id of ['ws-recs', 'ws-side-toggle']) $(id).setAttribute('aria-expanded', 'false');
  placeSettings();
  showHome();
}
// Lista plegable de grabaciones (y «Todo el texto»), a la izquierda de los subtítulos.
function setNav(open) {
  $('hist').dataset.nav = open ? 'open' : 'closed';
  $('ws-recs').setAttribute('aria-expanded', String(open));
}
const openHistory = () => showWorkspace(true);

// La portada dice en qué estado está la aplicación: lista, escuchando o en pausa.
function showHome() {
  const live = running || starting;
  const state = paused ? 'paused' : live ? 'live' : 'ready';
  const willFloat = !MOBILE && settings.view === 'floating';
  $('cover').dataset.state = state;
  $('home-title').textContent = { paused: ui('En pausa'), live: running ? ui('Escuchando') : ui('Preparando…'), ready: ui('Listo para escuchar') }[state];
  const saved = recording && !recording.text ? ui('El texto y el audio se guardan en el Registro.') : ui('El texto se guarda en el Registro.');
  $('home-text').textContent = state === 'paused' ? ui('No se escucha ni se guarda nada. Pulse «Reanudar» para seguir en el mismo registro.')
    : state === 'live' ? `${floating ? ui('Los subtítulos están en la ventana flotante.') : ui('Los subtítulos siguen en marcha.')} ${running ? saved : ''}`
    : willFloat ? ui('Los subtítulos aparecerán en la ventana flotante.') : ui('Los subtítulos aparecerán en esta ventana.');
  const b = $('cover-show');
  b.hidden = !live;
  b.textContent = floating ? ui('Mostrar los subtítulos aquí') : ui('Ver los subtítulos');
  // El botón de la barra dice dónde están los subtítulos o, sin ninguna sesión, dónde aparecerán.
  const u = $('ws-undock');
  const on = !!floating || (willFloat && !live);
  u.setAttribute('aria-pressed', String(on));
  u.title = on ? ui('Los subtítulos se muestran en una ventana aparte, siempre visible. Púlselo para verlos en esta ventana.') : ui('Mostrar los subtítulos en una ventana aparte, siempre visible sobre las demás aplicaciones');
  // Con la ventana flotante (o con la portada a la vista), el texto en vivo no se escribe también en esta página.
  dockView.setQuiet(!!floating || !isWorkspace());
}

// Acoplar: los subtítulos vuelven a esta ventana y se cierra la ventana flotante.
function dock() {
  if (settings.view !== 'docked') { settings.view = 'docked'; showSetting('view'); saveSettings(); }
  const f = floating;
  if (running || starting || isWorkspace()) showWorkspace();
  if (f && f.win) { try { f.win.close(); } catch (e) { /* ya cerrada */ } }
  try { window.focus(); } catch (e) { /* */ }
}
// Desacoplar: abre la ventana flotante y esta ventana vuelve a la portada. Debe llamarse dentro de un clic.
async function undock() {
  let opened = false;
  let why = '';
  try { opened = await openFloating(); } catch (e) { why = e && e.message; console.warn('Sin ventana flotante:', e); }
  if (!opened) {
    showNote(ui`No se pudo abrir la ventana flotante${why ? ` (${why})` : ''}. Los subtítulos siguen en esta ventana.`,
      { help: 'ventana-flotante', actions: [{ label: ui('Abrir la ventana flotante'), run: () => { hideNote(); return undock(); } }] });
    if (settings.view !== 'docked') { settings.view = 'docked'; showSetting('view'); saveSettings(); }
    return false;
  }
  if (settings.view !== 'floating') { settings.view = 'floating'; showSetting('view'); saveSettings(); }
  showCover();
  return true;
}
// Al cambiar la opción con los subtítulos ya a la vista, el cambio se aplica en el acto.
function applyView() {
  if (MOBILE) return;
  const active = running || starting || floating || isWorkspace();
  if (!active) return;
  if (settings.view === 'floating' && !floating) undock();
  else if (settings.view === 'docked' && floating) dock();
}

// Devuelve true si la ventana flotante quedó abierta.
async function openFloating() {
  if (MOBILE) return false;
  if (floating) { try { floating.win.focus(); } catch (e) { /* */ } return true; }
  let win;
  const w = settings.winWidth, h = settings.winHeight;
  if ('documentPictureInPicture' in window && !nativeFloat()) {
    win = await window.documentPictureInPicture.requestWindow({ width: w, height: h });
  } else {
    win = popup('ip-subtitulos', w, h);
    if (!win) { setStatus(ui('El navegador bloqueó la ventana flotante. Permita las ventanas emergentes para este sitio.'), 'error'); return false; }
    if (!nativeFloat()) showNote(ui('Este navegador no admite ventanas siempre visibles. Se abrió una ventana convencional que puede moverse y cambiar de tamaño.'), { help: 'ventana-flotante' });
  }
  const state = setupFloat(win, nativeFloat());
  const { doc } = state;
  floating = state;
  state.status.textContent = document.querySelector('[data-status]').textContent;
  doc.getElementById('float-pause').addEventListener('click', () => (paused ? resume() : pause()));
  doc.getElementById('float-toggle').addEventListener('click', () => floatToggle(win));
  doc.getElementById('float-dock').addEventListener('click', () => dock());
  doc.getElementById('float-second').addEventListener('click', () => { if (!openSecond()) secondBlocked(); });
  state.onClose = () => {
    if (floating !== state) return;
    setPanes(state, []); floating = null; document.body.dataset.floating = 'false';
    closeSecond();
    // Si se cierra la ventana flotante mientras se escucha, los subtítulos siguen en esta ventana.
    if ((running || starting) && !isWorkspace()) showWorkspace();
    showHome();
  };
  watchClose(state);
  document.body.dataset.floating = 'true';
  applyLangView();
  renderMeters(paused ? {} : capture.levels(), running && !paused);
  showHome();
  return true;
}

// Ventana emergente vacía. Debe llamarse dentro de un clic; devuelve null si el navegador la bloquea.
function popup(name, w, h, place = '') {
  const win = window.open('', name, `popup=yes,width=${w},height=${h}${place}`);
  if (!win) return null;
  win.document.open();
  win.document.write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Interpreter Pro</title></head><body></body></html>');
  win.document.close();
  return win;
}

// Barra, estilos y recuadro de los subtítulos en una ventana recién abierta. native: ventana propia del programa.
function setupFloat(win, native, which = '') {
  const doc = win.document;
  doc.title = which ? ui('Subtítulos en español · Interpreter Pro') : ui('Subtítulos · Interpreter Pro');
  doc.documentElement.lang = UI_LANG;
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../css/captions.css', import.meta.url).href;
  doc.head.append(link);
  doc.body.className = 'float-body';
  doc.body.innerHTML = $('float-template').innerHTML;
  if (native) {
    // Sin marco de Windows: la ventana se mueve arrastrando la barra (fuera de los botones).
    doc.body.classList.add('native-float');
    doc.querySelector('.float-bar').addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('button, select, input')) return;
      e.preventDefault();
      lcBridge.send({ type: 'float-drag', win: which });
    });
  }
  return { win, doc, views: [], status: doc.getElementById('float-status') };
}
function watchClose(state) {
  state.win.addEventListener('pagehide', state.onClose);
  state.win.addEventListener('unload', state.onClose);
}

// Recuadros de una ventana flotante: [''] todo junto, ['en', 'es'] dos columnas, ['es'] solo ese idioma.
function setPanes(state, langs) {
  const key = langs.join();
  if (state.panes === key && langs.length) return;
  state.panes = key;
  for (const v of state.views) { views.delete(v); v.destroy(); }
  state.views = [];
  if (!langs.length) return;
  // Un recuadro nuevo cada vez: el anterior conservaría sus estilos y sus eventos.
  const old = state.doc.getElementById('float-captions');
  const host = state.doc.createElement('div');
  host.id = 'float-captions';
  host.className = langs.length > 1 ? 'float-captions float-cols' : 'float-captions';
  old.replaceWith(host);
  for (const lang of langs) {
    let root = host;
    if (langs.length > 1) { root = state.doc.createElement('div'); root.className = 'float-captions'; host.append(root); }
    const v = new CaptionsView(root, transcript, settings, lang);
    state.views.push(v);
    views.add(v);
  }
}

// Reparte los idiomas según «Inglés y español» en Ajustes. Con dos ventanas, mientras la segunda no esté abierta la
// primera muestra las dos columnas: nunca queda un idioma sin mostrar.
function applyLangView() {
  if (!floating) return;
  const two = splitLangs(settings) && settings.langView === 'windows';
  if (!two) closeSecond();
  else if (!floatingEs && floating.wantSecond !== false && !openSecond()) secondBlocked();
  setPanes(floating, !splitLangs(settings) ? [''] : two && floatingEs ? ['en'] : ['en', 'es']);
  floating.doc.getElementById('float-second').hidden = !two || !!floatingEs;
  applyFloatLook();
  syncToggle();
  showCaptionsHint();
}

// Segunda ventana flotante (español). El navegador permite una sola ventana siempre visible y una ventana por clic:
// la segunda es una ventana convencional y puede necesitar otro clic. En el programa para Windows, las dos son iguales.
function openSecond() {
  if (!floating) return false;
  if (floatingEs) { try { floatingEs.win.focus(); } catch (e) { /* */ } return true; }
  const w = settings.winWidth, h = settings.winHeight;
  let place = '';
  // Al lado de la primera si cabe; si no, encima o debajo. (El programa coloca las suyas.)
  try {
    const f = floating.win, s = window.screen, right = f.screenX + f.outerWidth + 8;
    const left = right + w <= s.availLeft + s.availWidth ? right : f.screenX - w - 8 >= s.availLeft ? f.screenX - w - 8 : f.screenX;
    const top = left !== f.screenX ? f.screenY : f.screenY - h - 40 >= s.availTop ? f.screenY - h - 40 : f.screenY + f.outerHeight + 8;
    place = `,left=${Math.round(left)},top=${Math.round(top)}`;
  } catch (e) { /* la coloca el navegador */ }
  const win = popup('ip-subtitulos-es', w, h, place);
  if (!win) return false;
  const state = setupFloat(win, nativeFloat() && !!lcBridge.info.twoFloats, 'es');
  state.doc.body.classList.add('float-second');
  const close = state.doc.getElementById('float-dock');
  close.textContent = ui('Cerrar');
  close.title = ui('Cerrar esta ventana: el español pasa a la primera, en una columna');
  close.addEventListener('click', () => win.close());
  floatingEs = state;
  setPanes(state, ['es']);
  state.onClose = () => {
    if (floatingEs !== state) return;
    setPanes(state, []); floatingEs = null;
    // La persona la cerró: no se vuelve a abrir sola, solo con el botón de la primera ventana.
    if (floating) { floating.wantSecond = false; applyLangView(); }
  };
  watchClose(state);
  if (floating.panes) { floating.wantSecond = true; applyLangView(); }
  return true;
}
function closeSecond() {
  const f = floatingEs;
  if (!f) return;
  floatingEs = null;
  setPanes(f, []);
  try { f.win.close(); } catch (e) { /* ya cerrada */ }
}
function secondBlocked() {
  if (floating) floating.wantSecond = false;
  showNote(ui('Falta abrir la ventana en español: el navegador abre una sola ventana con cada clic. Mientras tanto, los dos idiomas se muestran en columnas en la primera.'),
    { help: 'ventana-flotante', actions: [{ label: ui('Abrir la ventana en español'), run: () => { if (openSecond()) hideNote(); } }] });
}

// El fondo de la ventana sigue al color elegido, y en la ventana discreta la barra solo aparece al pasar el ratón
// (siempre encima del texto, nunca sobre él).
function applyFloatLook() {
  for (const { doc } of floats()) {
    const nf = doc.body.classList.contains('native-float');
    doc.body.style.background = nf ? 'transparent' : settings.bgColor;
    if (nf) doc.body.style.setProperty('--nf-bg', hexToRgba(settings.bgColor, Math.max(0.1, 1 - (Number(settings.floatAlpha) || 0) / 100)));
    doc.body.dataset.source = document.body.dataset.source || 'mic';
    doc.body.classList.toggle('compact', !!settings.floatCompact);
  }
}

// Mantiene la pantalla encendida mientras se transcribe (importante en teléfonos).
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) {
      const lock = await navigator.wakeLock.request('screen');
      // Mientras se concedía pudo detenerse la escucha.
      if (!running || wakeLock) { await lock.release(); return; }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* no disponible */ }
}
document.addEventListener('visibilitychange', () => { if (running && !paused && document.visibilityState === 'visible') keepAwake(true); });

// ---------- Utilidades ----------
const mb = (b) => (b / 1048576).toFixed(0) + ' MB';
// Milisegundos como segundos con un decimal y coma decimal: 1250 -> «1,3».
const secs = (ms) => dec((ms / 1000).toFixed(1));
const labelOf = (k) => ({ parakeet: 'Parakeet v3', 'moonshine-tiny': 'Moonshine tiny', 'moonshine-base': 'Moonshine base', tiny: 'Whisper tiny', base: 'Whisper base', small: 'Whisper small', turbo: 'Whisper large-v3-turbo' }[k] || k);

// Error de un motor a mitad de la sesión. Se vuelve a empezar la escucha sola, como mucho una vez cada 10 minutos (los
// modelos ya están guardados, tarda un par de segundos); si vuelve a fallar antes, el aviso ofrece hacerlo con un botón.
// broken: motor cuyo proceso falló; hay que cargarlo de nuevo (sin esto, la escucha seguiría «activa» sin texto).
const engineRestart = onceEvery(RESTART_EVERY);
function transcriptionError(message, broken = null) {
  if (paused) { stop(); setStatus(ui('El reconocimiento de voz falló durante la pausa y la sesión finalizó. Pulse Iniciar para seguir.'), 'error'); }
  if (!running) {
    if (broken) broken.stop(); // la próxima vez que se pulse Iniciar se carga de nuevo
    return;
  }
  const auto = engineRestart();
  if (auto || broken) { stop(); if (broken) broken.stop(); settlePending(); }
  if (auto) {
    start().then(() => { if (running) showNote(ui`Hubo un error en el reconocimiento de voz (${message}). Interpreter Pro volvió a empezar la escucha automáticamente; el texto anterior se conserva.`, { help: 'error-transcripcion' }); });
    return;
  }
  showNote(ui('Error de transcripción: ') + message + (broken ? ui('. La escucha se detuvo; el texto anterior se conserva.') : ''),
    { help: 'error-transcripcion', actions: [{ label: ui('Volver a empezar la escucha'), run: async () => { hideNote(); if (running) stop(); await start(); } }] });
}
// Frases que esperaban a un motor que ya no va a responder: quedan con su texto provisional.
function settlePending() {
  for (const l of transcript.lines.slice(-30)) if (l.pending && !pairs.has(l.seg)) transcript.resolve(l, l.text, l.lang);
}

// Avisos (descargas, ventanas bloqueadas, errores): en la portada y en el modo acoplado; se pueden cerrar.
// Aviso en la portada y en el modo acoplado. Cada aviso de un problema explica qué hizo ya la aplicación para
// resolverlo solo y lleva, si procede:
//   help: ancla de ayuda.html con la explicación y la solución paso a paso («Cómo solucionarlo»);
//   actions: [{ label, run }] botones que aplican la solución en el acto (por ejemplo, «Volver a probar»).
let noteSeq = 0;
function showNote(msg, opts = {}) {
  noteSeq++;
  for (const n of document.querySelectorAll('[data-note]')) {
    const box = n.firstElementChild;
    box.textContent = msg;
    const acts = (opts.actions || []).filter(Boolean);
    if (acts.length || opts.help) {
      const bar = document.createElement('span');
      bar.className = 'note-actions';
      for (const a of acts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ghost small-btn';
        b.textContent = a.label;
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { await a.run(); } catch (e) { console.warn('Solución del aviso:', e); } finally { b.disabled = false; }
        });
        bar.append(b);
      }
      if (opts.help) {
        const l = document.createElement('a');
        l.href = `${HELP_PAGE}#${opts.help}`;
        l.target = '_blank';
        l.rel = 'noopener';
        l.textContent = ui('Cómo solucionarlo');
        bar.append(l);
      }
      box.append(bar);
    }
    n.hidden = false;
  }
  return noteSeq;
}
// Con el número que devolvió showNote, solo se quita ese aviso (no uno posterior que lo haya sustituido).
function hideNote(id = 0) { if (id && id !== noteSeq) return; for (const n of document.querySelectorAll('[data-note]')) n.hidden = true; }
for (const b of document.querySelectorAll('[data-note] .note-close')) {
  b.addEventListener('click', () => hideNote());
}

function download(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---------- Eventos ----------
bindSettings();
listDevices();
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', listDevices);
// Botón principal (portada y modo acoplado): empieza a escuchar y muestra los subtítulos donde se eligió;
// si ya escucha, se detiene.
async function onStartClick() {
  if (running || starting) return;
  // El audio debe activarse dentro del mismo clic: Safari en iPhone y iPad no lo permite después.
  capture.prime((settings.denoise || settings.denoiseSys) && !MOBILE);
  // Primer uso en el ordenador: se pregunta qué se quiere subtitular.
  if (!MOBILE && !settings.onboarded) { openGuide('source'); return; }
  const share = needsShare();
  if (share) {
    // Hasta compartir bien una vez, primero se explica qué elegir; después el selector se abre directamente.
    if (!settings.shareOk || shareKind() === 'none') { openGuide('share'); return; }
    try { await shareSystemAudio(); } catch (e) { openGuide('share', e); return; }
  }
  launch();
}
for (const b of startButtons()) b.addEventListener('click', onStartClick);
for (const b of document.querySelectorAll('[data-action="pause"]')) b.addEventListener('click', () => (paused ? resume() : pause()));
for (const b of document.querySelectorAll('[data-action="finish"]')) b.addEventListener('click', finish);

// ---------- Ayuda inicial: qué subtitular y cómo compartir el sonido del equipo ----------
// La pantalla se comparte en el mismo clic, antes de cargar los modelos: Chrome 111 o posterior solo abre el
// selector durante unos segundos tras el clic, y la primera descarga de los modelos tarda mucho más.
let pendingDisplay = null;
function dropPendingDisplay() {
  if (pendingDisplay) pendingDisplay.getTracks().forEach((t) => t.stop());
  pendingDisplay = null;
}
async function shareSystemAudio(win = null) {
  dropPendingDisplay();
  pendingDisplay = await requestDisplayAudio(win);
  // Si se deja de compartir antes de empezar, se descarta.
  const s = pendingDisplay;
  s.getAudioTracks().forEach((t) => t.addEventListener('ended', () => { if (pendingDisplay === s) dropPendingDisplay(); }));
  if (!settings.shareOk) { settings.shareOk = true; saveSettings(); }
}

// Muestra los subtítulos donde se eligió y empieza a escuchar. Si la ventana flotante no puede abrirse (por
// ejemplo, porque el clic ya se usó para compartir la pantalla en un Chrome anterior al 139), los subtítulos
// se muestran en esta ventana y el botón «Ventana flotante» permite abrirla con un nuevo clic.
async function launch() {
  if ($('settings-dlg').open) $('settings-dlg').close();
  if (MOBILE || settings.view !== 'floating') showWorkspace();
  else {
    let opened = false;
    try { opened = await openFloating(); } catch (e) { console.warn('Sin ventana flotante:', e); }
    if (opened) showCover();
    else {
      showWorkspace();
      showNote(ui('No se pudo abrir la ventana flotante (el navegador solo la abre justo después de un clic). Los subtítulos se muestran en esta ventana.'),
        { help: 'ventana-flotante', actions: [{ label: ui('Abrir la ventana flotante'), run: () => { hideNote(); return undock(); } }] });
    }
  }
  if (!running && !starting) start();
}

// Botón de la ventana flotante: el selector se abre con el clic hecho en esa ventana.
async function floatToggle(win) {
  if (running) { finish(); return; }
  if (starting) return;
  capture.prime((settings.denoise || settings.denoiseSys) && !MOBILE);
  if (needsShare() && !pendingDisplay) {
    if (shareKind() === 'none') { openGuide('share'); try { window.focus(); } catch (e) { /* */ } return; }
    try { await shareSystemAudio(win); } catch (e) {
      setStatus(friendlyError(e), 'error');
      openGuide('share', e);
      try { window.focus(); } catch (x) { /* */ }
      return;
    }
  }
  if (isWorkspace()) showCover(); // el texto de la sesión anterior deja su sitio: los subtítulos están en la ventana flotante
  start();
}

const guide = $('guide-dlg');
let guideKeep = false; // al cerrar la guía tras compartir, la pantalla compartida se conserva para la captura
let guidePick = false; // «Cambiar» en la portada: solo se elige la fuente, sin empezar
function openGuide(step, err = null, pick = false) {
  guidePick = pick;
  for (const sec of guide.querySelectorAll('[data-guide]')) sec.hidden = sec.dataset.guide !== step;
  if (step === 'source') {
    for (const b of guide.querySelectorAll('[data-source]')) b.setAttribute('aria-pressed', String(settings.onboarded && b.dataset.source === settings.source));
  }
  if (step === 'share') {
    const kind = shareKind();
    renderShareGuide($('guide-share-body'), kind);
    $('guide-share').hidden = kind === 'none';
    $('guide-share').textContent = running ? ui('Detener y compartir el sonido') : ui('Compartir el sonido');
    $('guide-cable').hidden = !(kind === 'system' && WIN);
    showGuideError(err);
  }
  if (!guide.open) { if (guide.showModal) guide.showModal(); else guide.setAttribute('open', ''); }
  const focus = guide.querySelector(step === 'share' ? '#guide-share:not([hidden])' : '[data-source]');
  if (focus) focus.focus();
}
function closeGuide(keep = false) {
  guideKeep = keep;
  if (guide.close) guide.close(); else { guide.removeAttribute('open'); guide.dispatchEvent(new Event('close')); }
}
guide.addEventListener('close', () => {
  if (!guideKeep && !running && !starting) dropPendingDisplay();
  guideKeep = false;
});
function showGuideError(err) {
  const box = $('guide-error');
  const reason = err && err.name === 'ShareError' ? err.reason : err ? 'other' : '';
  box.hidden = !reason;
  box.textContent = reason ? shareErrorText(reason) : '';
  const mock = $('guide-share-body').querySelector('.pk');
  const n = shareErrorStep(reason);
  if (mock) { if (n) mock.dataset.focus = String(n); else delete mock.dataset.focus; }
  for (const li of $('guide-share-body').querySelectorAll('[data-step-n]')) li.classList.toggle('focus', Number(li.dataset.stepN) === n);
  if (reason) box.scrollIntoView({ block: 'nearest' });
}
guide.querySelector('[data-guide="source"]').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-source]');
  if (!b) return;
  capture.prime((settings.denoise || settings.denoiseSys) && !MOBILE);
  setSetting('source', b.dataset.source);
  settings.onboarded = true;
  saveSettings();
  showSourceSummary();
  if (running || guidePick) { closeGuide(); return; }
  if (needsShare()) { openGuide('share'); return; }
  closeGuide();
  launch();
});
$('guide-share').addEventListener('click', async () => {
  const btn = $('guide-share');
  if (running) stop();
  capture.prime((settings.denoise || settings.denoiseSys) && !MOBILE);
  showGuideError(null);
  btn.disabled = true;
  try { await shareSystemAudio(); } catch (e) { showGuideError(e); return; } finally { btn.disabled = false; }
  closeGuide(true);
  launch();
});
$('guide-mic').addEventListener('click', () => {
  capture.prime((settings.denoise || settings.denoiseSys) && !MOBILE);
  setSetting('source', 'mic');
  settings.onboarded = true;
  saveSettings();
  showSourceSummary();
  closeGuide();
  if (running) stop();
  launch();
});
$('source-change').addEventListener('click', () => openGuide('source', null, true));

// ---------- Guía de VB-Cable ----------
const cableDlg = $('cable-dlg');
let cablePage = 0;
let stopCableLevel = null;
function openCable(page = 0) {
  if (guide.open) closeGuide();
  if (!cableDlg.open) { if (cableDlg.showModal) cableDlg.showModal(); else cableDlg.setAttribute('open', ''); }
  showCablePage(page);
}
function showCablePage(n) {
  cablePage = Math.max(0, Math.min(CABLE_PAGES - 1, n));
  for (const b of cableDlg.querySelectorAll('[data-cable-page]')) {
    const i = Number(b.dataset.cablePage);
    if (i === cablePage) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.classList.toggle('done', i < cablePage);
  }
  renderCablePage($('cable-body'), cablePage);
  const last = cablePage === CABLE_PAGES - 1;
  $('cable-check').hidden = !last;
  $('cable-recheck').hidden = !last;
  $('cable-prev').hidden = cablePage === 0;
  $('cable-next').textContent = last ? ui('Listo') : ui('Siguiente');
  cableDlg.querySelector('.cable-intro').hidden = cablePage > 0;
  cableDlg.scrollTop = 0;
  $('cable-next').focus();
  if (last) runCableCheck(); else endCableLevel();
}
function endCableLevel() {
  if (stopCableLevel) { stopCableLevel(); stopCableLevel = null; }
}
// Comprobación final: VB-Cable instalado, el micrófono real como micrófono, y sonido que llega por el cable.
let cableCheckRun = 0;
async function runCableCheck() {
  const run = ++cableCheckRun;
  endCableLevel();
  const list = $('cable-results');
  const item = (ok, text, sub = '') => {
    const li = document.createElement('li');
    li.dataset.ok = String(ok);
    const span = document.createElement('span');
    span.textContent = text;
    if (sub) { const sm = document.createElement('small'); sm.textContent = sub; span.append(sm); }
    li.append(span);
    return li;
  };
  list.replaceChildren(item('wait', ui('Buscando VB-Cable…')));
  $('cable-level').hidden = true;
  $('cable-mic-row').hidden = true;
  $('cable-use').hidden = true;
  await askDeviceNames();
  if (run !== cableCheckRun || !cableDlg.open) return;
  const named = inputs.some((d) => d.label);
  const cables = inputs.filter((d) => isCable(d.label));
  const cable = cables.find((d) => /output/i.test(d.label)) || cables[0] || null;
  const micDev = micPhysical();
  const micIsCable = !!(micDev && isCable(micDev.label));
  const items = [];
  if (!named) items.push(item(false, ui('No se pudo consultar la lista de dispositivos.'), ui('Permita el acceso al micrófono cuando el navegador lo solicite y pulse «Comprobar de nuevo».')));
  else if (!cable) items.push(item(false, ui('No se encontró VB-Cable.'), ui('Complete el paso 1 y reinicie el equipo. Después pulse «Comprobar de nuevo».')));
  else items.push(item(true, ui`VB-Cable está instalado: «${deviceName(cable.label)}».`));
  if (named && micIsCable) items.push(item(false, 'Windows usa «CABLE Output» como micrófono.', ui('Elija su micrófono real en la lista siguiente; de lo contrario, su voz no se escuchará.')));
  else if (named && micDev) items.push(item(true, ui`Micrófono: «${deviceName(micDev.label)}».`));
  list.replaceChildren(...items);
  $('cable-mic-row').hidden = !micIsCable;
  $('cable-use').hidden = !(cable && settings.source === 'mic');
  if (!cable) return;
  $('cable-level').hidden = false;
  const meter = $('cable-level').querySelector('.meter');
  try {
    const stop = await levelMeter(cable.deviceId, meter, () => {});
    if (run !== cableCheckRun || !cableDlg.open) { stop(); return; }
    stopCableLevel = stop;
  } catch (e) {
    console.warn('Sin medición de VB-Cable:', e);
    $('cable-level').hidden = true;
  }
}
cableDlg.addEventListener('close', () => { cableCheckRun++; endCableLevel(); showSysChoice(); });
$('cable-next').addEventListener('click', () => {
  if (cablePage < CABLE_PAGES - 1) showCablePage(cablePage + 1);
  else if (cableDlg.close) cableDlg.close(); else cableDlg.removeAttribute('open');
});
$('cable-prev').addEventListener('click', () => showCablePage(cablePage - 1));
$('cable-recheck').addEventListener('click', () => runCableCheck());
cableDlg.querySelector('.cable-steps').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cable-page]');
  if (b) showCablePage(Number(b.dataset.cablePage));
});
cableDlg.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cable-source]');
  if (!b) return;
  setSetting('source', b.dataset.cableSource);
  settings.onboarded = true;
  saveSettings();
  showSourceSummary();
  $('cable-use').hidden = true;
});
// Enlaces a la guía (portada, guía para compartir la pantalla) y botones del estado del sonido en Ajustes.
document.addEventListener('click', (e) => {
  const open = e.target.closest('[data-open-cable]');
  if (open) { openCable(Number(open.dataset.openCable) || 0); return; }
  const act = e.target.closest('[data-sys-action]');
  if (!act) return;
  const a = act.dataset.sysAction;
  if (a === 'scan') askDeviceNames();
  else if (a === 'share') openGuide('share', null, true);
  else if (a.startsWith('cable:')) openCable(Number(a.slice(6)));
  else if (a === 'program') window.open(PROGRAM_PAGE, '_blank', 'noopener');
});

// ---------- Modo acoplado ----------
$('ws-home').addEventListener('click', showCover);
$('cover-show').addEventListener('click', () => {
  if (floating && (running || starting)) { dock(); return; }
  if (settings.view === 'floating' && !MOBILE && (running || starting)) undock(); else showWorkspace();
});
// «Ventana flotante»: con una sesión en marcha (o con el texto a la vista) la abre o la cierra; en la portada, sin sesión,
// solo elige dónde aparecerán los subtítulos.
$('ws-undock').addEventListener('click', () => {
  if (floating) dock();
  else if (running || starting || isWorkspace()) undock();
  else setSetting('view', settings.view === 'floating' ? 'docked' : 'floating');
});
// «Registro»: abre la lista. Al pulsarlo otra vez la pliega y, si los subtítulos no están en esta ventana, vuelve a la portada.
$('ws-recs').addEventListener('click', () => {
  if (!isWorkspace()) { openHistory(); return; }
  if ($('hist').dataset.nav !== 'open') setNav(true);
  else { setNav(false); if (floating || !(running || starting)) showCover(); }
});
// Menú «Qué se guarda»: se cierra al pulsar fuera o con Escape.
const saveMenu = $('save-menu');
document.addEventListener('click', (e) => { if (saveMenu.open && !saveMenu.contains(e.target)) saveMenu.open = false; });
saveMenu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { saveMenu.open = false; saveMenu.querySelector('summary').focus(); } });
$('ws-side-toggle').addEventListener('click', () => {
  if (isWorkspace()) { setSide(workspace.dataset.side !== 'open', true); return; }
  openDialog('settings-dlg'); listDevices(); refreshUsage();
});
$('ws-side-close').addEventListener('click', () => setSide(false, true));
// Fuera del panel de ajustes (cuando se abre por encima de los subtítulos), un clic lo cierra.
workspace.querySelector('.ws-main').addEventListener('click', (e) => { if (e.target === e.currentTarget && !WIDE()) setSide(false); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isWorkspace() && workspace.dataset.side === 'open' && !WIDE() && !document.querySelector('dialog[open]')) setSide(false);
});
$('settings-dlg').addEventListener('close', placeSettings);

// Información técnica debajo de los subtítulos: el mismo texto que Ajustes › Opciones avanzadas › Información técnica
// (motor, corrección con la tarjeta gráfica, Live Captions y tiempo de la última frase), siempre al día.
function showTechBar() {
  const bar = $('tech-bar');
  if (!bar) return;
  const parts = [];
  const add = (el) => { const t = el && !el.hidden ? el.textContent.trim() : ''; if (t) parts.push(t); };
  add($('engine-info')); add($('lc-info')); add($('speed'));
  const text = parts.join(' · ');
  if ($('tech-text').textContent !== text) $('tech-text').textContent = text;
  bar.hidden = !settings.techBar || !text;
}
{
  const watch = new MutationObserver(showTechBar);
  for (const id of ['engine-info', 'lc-info', 'speed']) {
    const el = $(id);
    if (el) watch.observe(el, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  $('tech-close').addEventListener('click', () => {
    setSetting('techBar', false);
    showNote(ui('La información técnica se ocultó. Puede volver a mostrarla en Ajustes › Opciones avanzadas.'));
  });
}

// Ajustes: el botón «i» de cada sección muestra u oculta sus explicaciones (ocultas mientras no se buscan).
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-more]');
  if (!b) return;
  const sec = b.closest('.set-sec');
  const on = sec.classList.toggle('show-more');
  b.setAttribute('aria-expanded', String(on));
});
// Menús de Historial y Ajustes.
function openDialog(id) {
  if (id === 'settings-dlg') { $(id).append(settingsBody); }
  const d = $(id);
  if (d.showModal) d.showModal(); else d.setAttribute('open', '');
}
$('dev-permission').addEventListener('click', () => askDeviceNames());
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', (e) => {
    const r = d.getBoundingClientRect();
    const outside = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    if (outside || e.target.closest('[data-close]')) { if (d.close) d.close(); else d.removeAttribute('open'); }
  });
}
const historyUI = initHistoryUI({
  $, transcript, captions: dockView, download, settings,
  isRecording: () => !!recording, active: () => activeRecording(), older: () => olderRecording, split: splitRecording,
  isVisible: () => isWorkspace(),
  // Enlace a los ajustes de grabación: el panel lateral, en la sección Historial.
  openSettings() {
    setSide(true);
    const card = document.querySelector('[data-choice="historyMode"]');
    if (card) card.closest('.set-sec').scrollIntoView({ block: 'start', behavior: 'smooth' });
  },
});
purgeOlderThan(Number(settings.recDays)).catch(() => {});

// «Comprobar la clave» de DeepL: valida la clave y muestra los caracteres usados este mes.
function showDeeplStatus(msg, ok) {
  const st = $('deepl-status');
  if (!st) return;
  st.textContent = msg;
  st.dataset.ok = ok == null ? '' : String(ok);
}
if ($('deepl-check')) $('deepl-check').addEventListener('click', async () => {
  const key = (settings.deeplKey || '').trim();
  if (!key) { showDeeplStatus(ui('Pegue primero su clave de DeepL.'), false); return; }
  const b = $('deepl-check');
  b.disabled = true;
  showDeeplStatus(ui('Comprobando…'));
  const n = (x) => Number(x || 0).toLocaleString(LOCALE);
  try {
    const r = await deeplUsage(key);
    if (r.status === 200 && r.data) {
      const used = r.data.character_count, lim = r.data.character_limit;
      showDeeplStatus(lim ? ui`Clave válida. Este mes se usaron ${n(used)} de ${n(lim)} caracteres.` : ui('Clave válida.'), true);
      translator.reset();
    } else if (r.status === 401 || r.status === 403) showDeeplStatus(ui('DeepL no aceptó esta clave. Cópiela de nuevo desde su cuenta de DeepL, completa.'), false);
    else if (r.status === 456) showDeeplStatus(ui('La clave es válida, pero se agotaron los caracteres de este mes.'), false);
    else showDeeplStatus(ui`DeepL no respondió como se esperaba (código ${r.status}). Inténtelo de nuevo en unos minutos.`, false);
  } catch (e) {
    showDeeplStatus(ui('No se pudo conectar con DeepL. Compruebe la conexión a internet.'), false);
  } finally { b.disabled = false; }
});
applyFloatLook();

if (!('documentPictureInPicture' in window) && !MOBILE) $('float-hint').hidden = false;
// El motor predeterminado ya se aplicó al cargar los ajustes (Kroko; Moonshine en los celulares con menos potencia).
// Perfil por equipo: Kroko en streaming en la CPU escribe el texto en todos los ordenadores. Con una tarjeta
// gráfica real (WebGPU) y más de 4 GB, además Whisper large-v3-turbo (el modelo de Vibe) corrige cada frase,
// siempre que la tarjeta gráfica sea lo bastante rápida (ver corrector).
// «Corregir cada frase con la tarjeta gráfica» (asrRefine) desactivado: Kroko solo, aunque haya tarjeta gráfica.
function applyAsrRefine() {
  if (TEST_MODE || MOBILE) return Promise.resolve();
  if (!settings.asrRefine) {
    if (settings.engine === 'hybrid') { settings.engine = 'kroko'; showEngine(); }
    return Promise.resolve();
  }
  return capableGpu().then((ok) => {
    if (ok && settings.asrRefine && settings.engine === 'kroko') { settings.engine = 'hybrid'; settings.model = 'turbo'; settings.device = 'auto'; showEngine(); }
  });
}
const engineDefaultReady = applyAsrRefine();

// Con GPU disponible, el modelo turbo es el más preciso y va rápido.
if (settings.engine === 'whisper' && settings.model !== 'turbo') {
  capableGpu().then((ok) => { if (ok && settings.model !== 'turbo') $('turbo-hint').hidden = false; });
}
// En reposo no hace falta un mensaje: el botón principal ya dice qué hacer.
setStatus('');
showCaptionsHint();
showSourceSummary();
showHome();
if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
  setStatus(window.isSecureContext ? ui('Este navegador no permite capturar audio.') : ui('La captura de audio requiere abrir la página con https://.'), 'error');
}

// ---------- Pantalla de inicio ----------
// Al abrir la página: comprueba el equipo, descarga (la primera vez) o carga del disco los modelos que este equipo
// va a usar, y muestra el progreso de cada uno, para que el inicio no parezca detenido (petición de PolKent,
// 21-12-2026). Los modelos imprescindibles (Kroko; Moonshine en los celulares con menos potencia) quedan cargados, así
// que «Iniciar» responde al momento. Los grandes y opcionales (Whisper para la tarjeta gráfica, la corrección de la
// traducción) siguen en segundo plano si la persona continúa antes. La primera vez muestra además los primeros
// pasos y el programa para Windows y espera a que se pulse el botón; después se cierra sola en cuanto todo está listo.
// En los navegadores automatizados de las pruebas (navigator.webdriver) no aparece, salvo con ?inicio.
const BOOT_PARAMS = new URLSearchParams(location.search);
const BOOT_SKIP = !!navigator.webdriver && !BOOT_PARAMS.has('inicio');
const fmtSize = (b) => (b >= 1e9 ? `${dec((b / 1e9).toFixed(1))} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
const boot = {
  rows: new Map(), // id → { el, st, loaded, total, essential }
  closed: false,
  page: 0,
  el: $('boot'),
};
const INTRO_PAGES = introPages({ mobile: MOBILE, win: WIN, program: lcBridge.available });

// Primeros pasos, en la pantalla de inicio y en el diálogo «Instrucciones»: barra de pasos, página y Anterior/Siguiente.
function bindIntro(root, body, onDone) {
  let n = 0;
  const show = (i) => {
    n = renderIntro(body, INTRO_PAGES, i);
    const prev = root.querySelector('[data-intro-prev]');
    const next = root.querySelector('[data-intro-next]');
    prev.disabled = n === 0;
    prev.style.visibility = n === 0 ? 'hidden' : '';
    next.textContent = n === INTRO_PAGES.length - 1 ? (onDone ? ui('Listo') : ui('Volver al principio')) : ui('Siguiente');
  };
  root.addEventListener('click', (e) => {
    const p = e.target.closest('[data-intro-page]');
    if (p) { show(Number(p.dataset.introPage)); return; }
    if (e.target.closest('[data-intro-prev]')) show(n - 1);
    else if (e.target.closest('[data-intro-next]')) {
      if (n < INTRO_PAGES.length - 1) show(n + 1);
      else if (onDone) onDone(); else show(0);
    }
  });
  show(0);
  return show;
}
const showBootIntro = bindIntro($('boot-intro'), $('boot-intro-body'));
const showDlgIntro = bindIntro($('intro-dlg'), $('intro-body'), () => $('intro-dlg').close());
function openIntro(id = '') {
  const i = Math.max(0, INTRO_PAGES.findIndex((p) => p.id === id));
  showDlgIntro(i);
  openDialog('intro-dlg');
}
$('open-intro').addEventListener('click', () => openIntro());
$('open-program').addEventListener('click', () => openIntro('programa'));
if (lcBridge.available) $('open-program').hidden = true;

function bootRow(id, title, sub, { essential = false, size = '' } = {}) {
  const li = document.createElement('li');
  li.dataset.row = id;
  li.innerHTML = '<span class="bl-ico" aria-hidden="true"></span><span><b></b><small></small></span><span class="bl-size"></span><span class="bl-bar"><i></i></span>';
  li.querySelector('b').textContent = title;
  $('boot-list').append(li);
  const row = { el: li, st: 'wait', loaded: 0, total: 0, files: {}, essential, size };
  boot.rows.set(id, row);
  bootSet(id, 'wait', sub);
  return row;
}
function bootSet(id, st, sub, size) {
  const r = boot.rows.get(id);
  if (!r) return;
  r.st = st;
  r.el.dataset.st = st;
  if (sub != null) r.el.querySelector('small').textContent = sub;
  const sz = size != null ? size : r.total ? (st === 'ok' ? fmtSize(r.total) : ui`${fmtSize(r.loaded)} de ${fmtSize(r.total)}`) : r.size;
  r.el.querySelector('.bl-size').textContent = sz || '';
  r.el.querySelector('.bl-bar i').style.width = `${r.total ? Math.min(100, (r.loaded / r.total) * 100) : 0}%`;
  bootTotal();
}
// Progreso por archivo de un modelo (los mensajes «progress» de sus workers).
function bootFile(id, file, loaded, total) {
  const r = boot.rows.get(id);
  if (!r || !file || r.st === 'ok') return;
  const f = r.files[file] || (r.files[file] = { loaded: 0, total: 0 });
  f.loaded = Math.max(f.loaded, loaded || 0); f.total = Math.max(f.total, total || 0, f.loaded);
  const all = Object.values(r.files);
  r.loaded = all.reduce((x, y) => x + y.loaded, 0);
  // Total conocido de antemano (los dos modelos Kroko): la barra no salta cuando empieza el segundo modelo.
  r.total = Math.max(r.minTotal || 0, all.reduce((x, y) => x + y.total, 0));
  bootSet(id, r.st === 'wait' ? 'run' : r.st);
}
function bootTotal() {
  let loaded = 0, total = 0, done = 0, n = 0;
  for (const r of boot.rows.values()) {
    if (r.st === 'skip') continue;
    n++;
    if (r.st === 'ok' || r.st === 'err') { done++; if (r.total) { loaded += r.total; total += r.total; } continue; }
    loaded += r.loaded; total += r.total;
  }
  // Sin tamaños conocidos (lectura del disco), el avance es por pasos terminados.
  const pct = total ? loaded / total : n ? done / n : 0;
  const v = Math.round(Math.min(1, pct) * 100);
  $('boot-fill').style.width = `${v}%`;
  $('boot-pct').textContent = `${v} %`;
  bootBackground();
}
// Después de cerrar la pantalla, lo que sigue descargándose se ve en la portada.
function bootBackground() {
  const line = $('bg-dl');
  const bg = [...boot.rows.values()].find((r) => r.st === 'bg' || (r.st === 'run' && !r.essential));
  if (!boot.closed || !bg) { line.hidden = true; return; }
  line.hidden = false;
  const name = bg.el.querySelector('b').textContent;
  line.firstElementChild.textContent = bg.total
    ? ui`${name}: descargando en segundo plano, ${fmtSize(bg.loaded)} de ${fmtSize(bg.total)}.`
    : ui`${name}: preparando en segundo plano…`;
  line.querySelector('b').style.width = `${bg.total ? Math.min(100, (bg.loaded / bg.total) * 100) : 5}%`;
}
function bootClose() {
  if (boot.closed) return;
  boot.closed = true;
  settings.introSeen = true; saveSettings();
  const done = () => { document.body.dataset.boot = 'false'; boot.el.classList.remove('leaving'); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
  else { boot.el.classList.add('leaving'); setTimeout(done, 300); }
  bootBackground();
  const go = document.querySelector('.cover .start-btn');
  if (go && !isWorkspace()) go.focus();
}
// Sin los modelos en el equipo, nada se descarga al abrir la página: la descarga empieza al pulsar Iniciar en
// esta pantalla, después de leer los primeros pasos (petición de PolKent, 21-12-2026).
$('boot-go').addEventListener('click', () => {
  if (boot.waiting) { const go = boot.waiting; boot.waiting = null; go(); } else bootClose();
});
$('boot-retry').addEventListener('click', () => { $('boot-retry').hidden = true; $('boot-error').hidden = true; runBoot(); });
$('boot-program-how').addEventListener('click', () => {
  $('boot-intro').open = true;
  showBootIntro(INTRO_PAGES.findIndex((p) => p.id === 'programa'));
  $('boot-intro').scrollIntoView({ behavior: 'smooth', block: 'start' });
});
$('boot-program-dl').href = PROGRAM_ZIP;

let bootRun = null;
async function runBoot() {
  const first = !settings.introSeen;
  boot.el.dataset.state = 'loading';
  $('boot-title').textContent = first ? ui('Preparando Interpreter Pro') : ui('Cargando Interpreter Pro');
  $('boot-go').disabled = true; $('boot-go').textContent = ui('Preparando…');
  $('boot-list').textContent = ''; boot.rows.clear();
  bootRow('equipo', ui('Comprobar este equipo'), ui('Procesador, memoria y tarjeta gráfica.'));
  bootSet('equipo', 'run');
  $('boot-sub').textContent = ui('Comprobando este equipo…');
  await engineDefaultReady;
  const gpu = gpuProfile();
  const threads = navigator.hardwareConcurrency || 0;
  bootSet('equipo', 'ok', MOBILE ? ui`Teléfono o tableta: se usa el micrófono y ${LIGHT ? ui('un modelo ligero') : ui('el mismo modelo que en el ordenador')}.`
    : gpu ? ui`Tarjeta gráfica compatible: el texto se escribe en el procesador${threads ? ui` (${threads} hilos)` : ''} y se corrige con la tarjeta gráfica.`
      : ui`Sin tarjeta gráfica compatible: todo funciona en el procesador${threads ? ui` (${threads} hilos)` : ''}.`);

  // Perfil de modelos de este equipo; si ya se preparó entero antes, todo se lee del disco.
  const profile = LIGHT ? 'moonshine' : gpu ? 'kroko+turbo' : 'kroko';
  const cached = settings.modelsReady === profile || (profile === 'kroko' && settings.modelsReady === 'kroko+turbo');
  const verb = cached ? ui('Cargando desde este equipo') : ui('Descarga única; después funciona sin conexión');
  const essentialId = LIGHT ? 'moonshine' : 'kroko';
  bootRow(essentialId, ui('Reconocimiento de voz en inglés y español'), ui`${LIGHT ? 'Moonshine' : 'Kroko'}: escribe el texto mientras se habla. ${verb}.`,
    { essential: true, size: LIGHT ? ui('unos 130 MB') : ui('unos 225 MB') });
  if (!LIGHT) boot.rows.get('kroko').minTotal = Object.values(KROKO_MODELS).reduce((t, m) => t + Object.values(m.sizes).reduce((a, b) => a + b, 0), 0);
  if (gpu) bootRow('whisper', ui('Corrección de alta precisión'), ui`Whisper large-v3-turbo, en la tarjeta gráfica. ${cached ? ui('Guardado en este equipo') : ui('Puede seguir descargándose en segundo plano')}.`, { size: ui('unos 1,3 GB') });
  if (settings.translate) bootRow('traductor', ui('Traducción de cada frase'), ui('Traductor sin conexión (inglés ↔ español).'));
  await refineGpuReady;
  if (refineOn()) bootRow('refine', ui('Corrección de la traducción'), ui`${refiner.model.name}, en la tarjeta gráfica. Se prepara en segundo plano.`, { size: refiner.model.size });
  // Primera vez (o modelos borrados): se espera a que la persona pulse Iniciar antes de descargar nada.
  if (!cached && !boot.started) {
    boot.el.dataset.state = 'waiting';
    $('boot-title').textContent = ui('Bienvenido a Interpreter Pro');
    $('boot-sub').textContent = ui('Lea los primeros pasos y pulse «Descargar y continuar» para obtener los modelos que usará este equipo. La descarga solo se realiza la primera vez; después la aplicación funciona sin conexión.');
    $('boot-go').disabled = false; $('boot-go').textContent = ui('Descargar y continuar');
    await new Promise((resolve) => { boot.waiting = resolve; });
    $('boot-intro').open = false;
    $('boot-title').textContent = ui('Preparando Interpreter Pro');
    boot.el.dataset.state = 'loading';
    $('boot-go').disabled = true; $('boot-go').textContent = ui('Descargando…');
  }
  const clicked = !cached;
  boot.started = true;
  $('boot-sub').textContent = cached ? ui('Cargando los modelos guardados en este equipo…')
    : ui('Descargando los modelos que usará este equipo. Solo ocurre la primera vez: después la aplicación funciona sin conexión.');

  // Progreso de los motores (loadMessage).
  bootHook = (kind, m) => {
    const id = kind === 'kroko' || kind === 'moonshine' ? essentialId : null;
    if (!id) return;
    if (m.type === 'progress') bootFile(id, m.file, m.loaded, m.total);
    else if (m.type === 'status') bootSet(id, 'run', m.message);
  };
  bootSet(essentialId, 'run');
  const essential = (async () => {
    const need = new Set([asr.live(), asr.final()]);
    if (streaming()) await engines.kroko.load(); else await Promise.all([...need].map((e) => e.load()));
    setProgress(null);
    if (!running && !starting) setStatus('');
    showEngineInfo();
  })();

  // Opcionales, en paralelo y sin bloquear: Whisper (solo se descarga; se carga al pulsar Iniciar), traductor y
  // corrección de la traducción.
  const optional = [];
  if (gpu && !bootGpuDownload) {
    bootSet('whisper', 'run');
    bootGpuDownload = downloadOnly('./asr-worker.js', { modelKey: 'turbo', devicePref: settings.device }, (m) => {
      if (m.type === 'progress') bootFile('whisper', m.file, m.loaded, m.total);
      else if (m.type === 'cache' && m.cached) bootSet('whisper', boot.rows.get('whisper').st, ui('Whisper large-v3-turbo, en la tarjeta gráfica. Guardado en este equipo.'), '');
    }).then(() => { bootSet('whisper', 'ok', ui('Whisper large-v3-turbo, en la tarjeta gráfica. Listo: se usará al pulsar Iniciar.')); return true; },
      (e) => {
        bootSet('whisper', 'err', ui`No se pudo descargar (${(e.download && e.download.reason) || e.message || e}). Se volverá a intentar al pulsar Iniciar; mientras tanto, Kroko escribe y corrige el texto.`);
        bootGpuDownload = null;
        return false;
      });
    optional.push(bootGpuDownload);
  } else if (gpu) optional.push(bootGpuDownload.then(() => bootSet('whisper', 'ok')));
  if (settings.translate) {
    bootSet('traductor', 'run');
    bootTrHook = (st) => {
      if (st.state === 'loading' && st.pct != null) { const r = boot.rows.get('traductor'); if (!r) return; r.total = (st.mb || 0) * 2e6; r.loaded = r.total * st.pct / 100; bootSet('traductor', 'run'); }
    };
    optional.push((async () => {
      await pickTrBase();
      if (translator.local === localMT && (await Promise.all([localMT.preload('en', 'es'), localMT.preload('es', 'en')])).includes(false)) throw new Error(ui('la descarga se interrumpió'));
      bootSet('traductor', 'ok', translator.local === localMT ? ui('Firefox Translations, sin conexión. Listo.') : ui('Traductor integrado de Chrome, sin conexión. Listo.'));
    })().catch((e) => bootSet('traductor', 'err', ui`No se pudo preparar (${e.message || e}). Se volverá a intentar con la primera frase.`)).finally(() => { bootTrHook = null; }));
  }
  // Con el equipo ya preparado y sin este modelo (por ejemplo, al pasar de Qwen3 4B a Gemma 4 E2B), no se descarga al
  // abrir la página: se hará con la primera frase traducida.
  if (refineOn() && cached && !(await refineModelSaved(settings.trModel))) {
    bootSet('refine', 'skip', ui`${refiner.model.name}: se descargará al traducir la primera frase. Mientras tanto se usa la traducción rápida.`);
  } else if (refineOn()) {
    bootSet('refine', 'run');
    bootRefineHook = (st) => {
      if (st.state === 'ready') { bootRefineHook = null; bootSet('refine', 'ok', ui`${refiner.model.name}, en la tarjeta gráfica. Listo.`, ''); }
      else if (st.state === 'error') { bootRefineHook = null; bootSet('refine', 'err', st.text); }
      else if (st.text) bootSet('refine', boot.rows.get('refine').st, st.text);
    };
    refiner.start();
  }

  try {
    await essential;
    bootHook = null;
    bootSet(essentialId, 'ok', ui`${LIGHT ? 'Moonshine' : 'Kroko'}: escribe el texto mientras se habla. Listo.`);
    // Con el reconocimiento de voz ya en el equipo, las próximas visitas lo cargan del disco sin esperar al botón.
    if (settings.modelsReady !== 'kroko+turbo') { settings.modelsReady = profile; saveSettings(); }
  } catch (e) {
    bootHook = null;
    console.warn('Pantalla de inicio: el modelo no se pudo preparar.', e);
    bootSet(essentialId, 'err', friendlyError(e).replace(ui(' y pulse Iniciar de nuevo'), ''));
    boot.el.dataset.state = 'error';
    $('boot-sub').textContent = ui('No se pudo preparar el reconocimiento de voz.');
    $('boot-error').hidden = false;
    $('boot-error').textContent = e.download
      ? ui('La descarga se interrumpió. Lo ya descargado queda guardado: pulse «Reintentar» para continuar donde quedó, o «Continuar» para intentarlo de nuevo al pulsar Iniciar.')
      : ui('Pulse «Reintentar», o «Continuar» para usar la aplicación (al pulsar Iniciar se usará el modelo ligero si el principal no carga).');
    $('boot-retry').hidden = false;
    $('boot-go').disabled = false; $('boot-go').textContent = ui('Continuar');
    return;
  }
  const pending = [...boot.rows.values()].some((r) => r.st === 'run');
  boot.el.dataset.state = pending ? 'loading' : 'ready';
  $('boot-title').textContent = ui('Interpreter Pro está listo');
  $('boot-sub').textContent = pending
    ? ui('Ya puede usarlo. Lo que falta se sigue descargando en segundo plano y se usará en cuanto termine.')
    : ui('Todo está preparado en este equipo.');
  $('boot-go').disabled = false;
  $('boot-go').textContent = first && !clicked ? ui('Abrir Interpreter Pro') : ui('Continuar');
  // Después de pulsar Iniciar, y las siguientes veces, la pantalla se cierra sola (con lo que falte en segundo plano).
  if (!first || clicked) setTimeout(bootClose, 350);
  Promise.all(optional).then(() => {
    if (![...boot.rows.values()].some((r) => r.st === 'run' || r.st === 'bg')) {
      boot.el.dataset.state = 'ready';
      if (!boot.closed) $('boot-sub').textContent = ui('Todo está preparado en este equipo.');
    }
    bootBackground();
  });
  // En la portada se marcan como «en segundo plano» las descargas que siguen.
  for (const [id, r] of boot.rows) if (r.st === 'run') bootSet(id, 'bg');
}

if (BOOT_SKIP) {
  // Pruebas automáticas: sin pantalla de inicio; el traductor se prepara como antes.
  document.body.dataset.boot = 'false';
  setTimeout(() => { if (settings.translate) pickTrBase(); }, 3000);
} else {
  if (!settings.introSeen) $('boot-intro').open = true;
  $('boot-program').hidden = !(WIN && !lcBridge.available);
  // Primera visita: la página se recarga una vez para usar varios núcleos (aislamiento de origen, ver index.html).
  // Mientras tanto solo se muestra «Cargando…»; si la recarga no llega en 5 s, se prepara todo igualmente.
  const go = () => { if (!bootRun) bootRun = runBoot(); };
  if (window.ipCoiReloadPending) {
    $('boot-sub').textContent = ui('Cargando…');
    const t0 = Date.now();
    const wait = setInterval(() => { if (!window.ipCoiReloadPending || Date.now() - t0 > 5000) { clearInterval(wait); setTimeout(go, window.ipCoiReloadPending ? 0 : 1500); } }, 250);
  } else go();
}

// ---------- Privacidad y datos ----------
// Cómo llega el audio del sistema, sin el nombre del dispositivo.
function systemVia() {
  const id = resolveSysDevice();
  if (id === DISPLAY) return 'compartir pantalla';
  if (isNative(id)) return 'altavoces de Windows (programa)';
  const d = inputs.find((x) => x.deviceId === id);
  return ['cable virtual', 'VoiceMeeter', 'mezcla estéreo'][d ? loopbackRank(d.label) : -1] || 'otra entrada';
}
// Restos de los informes técnicos opcionales, retirados en la v1.28.0: los pendientes no se envían.
try { for (const k of ['v1', 'queue', 'open']) localStorage.removeItem('ip.diag.' + k); } catch (e) { /* sin almacenamiento */ }
privacyUI = initPrivacyUI({
  showNote,
  isRunning: () => running || starting || !!recording,
  // Antes de borrar: se detienen los modelos y las descargas en segundo plano, y se cierra la ventana flotante,
  // para que nada vuelva a escribir en el almacenamiento mientras se borra.
  beforeWipe() {
    transcript.freeze();
    refiner.stop();
    localMT.stop();
    for (const e of Object.values(engines)) e.stop();
    for (const w of [...bgWorkers]) w.terminate();
    lastRecording = null; olderRecording = null;
    if (floating && floating.win) { try { floating.win.close(); } catch (e) { /* */ } }
  },
});

// Para pruebas automáticas.
window.__ip = { engines, sentTurns, get floating() { return floating; }, get floatingEs() { return floatingEs; }, translator, historyUI, setNav, startRecording, stop, get recording() { return recording; }, transcript, settings, asr, segmenter, capture, onSamples, onResult, commitFinal, correctLines, openFloating, MOBILE, corrector, dock, undock, showWorkspace, showCover, pause, resume, finish, get paused() { return paused; }, openCable, setStatus, showNote };
