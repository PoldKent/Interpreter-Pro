// Conexión con el programa de Interpreter Pro para Windows 11 (windows/InterpreterPro), que muestra esta misma
// página dentro de su ventana (WebView2). El programa abre dos Live Captions ocultas, una en inglés y otra en
// español, y envía a la página el texto de cada una cada vez que cambia. En un navegador normal no hay programa:
// `available` es falso y la aplicación funciona como siempre.
//
// Mensajes de la página al programa: { type: 'lc-hello' } · { type: 'lc-start', mode, lang } · { type: 'lc-stop' }
//   mode (programa 0.7 o posterior): qué oye Live Captions, como su ajuste AudioCaptureMode de Windows:
//     1 sonido del equipo · 2 micrófono · 3 los dos
//   lang (programa 0.9 o posterior): 'en' o 'es' abre solo la de ese idioma y deja abierta la Live Captions que la
//     persona tenga a la vista; 'auto' abre las dos (y cierra la de la persona hasta que se cierran ellas)
//   { type: 'lc-fix' }      (0.7 o posterior) Live Captions no oye la conversación: activa el sonido del equipo y
//                           el micrófono en Live Captions y vuelve a abrir las dos
//   { type: 'lc-restart' }  (0.7 o posterior) vuelve a abrir las dos Live Captions (después de un error)
//   { type: 'upd-check' }   (0.7 o posterior) busca ahora una versión nueva del programa
//   { type: 'audio-info', ms } (0.8 o posterior) ruta del audio: responde audio-info (midiendo el volumen ms)
//   { type: 'audio-default', device } (0.8 o posterior) hace de esa salida la predeterminada de Windows
// Mensajes del programa a la página:
//   { type: 'lc-hello', version, liveCaptions: true|false,        respuesta al saludo; loopback: el programa (0.3 o
//     loopback: true|false }                                      posterior) puede escuchar los altavoces de Windows
//   { type: 'sys-pcm', d } · { type: 'sys-status', state, detail } audio de los altavoces (js/native-audio.js)
//   { type: 'sys-devices', devices } salidas de audio de Windows (programa 0.5 o posterior)
//   { type: 'upd', state: 'ready'|'manual', version, url }        hay una versión nueva del programa (js/program-update.js)
//     con upd-check, también: 'checking' · 'downloading' · 'none' (ya es la última) · 'error' (detail)
//   { type: 'float-closed', win }                                  se cerró la ventana flotante propia del programa
//     win: 'es' si es la segunda, la del español (programa 0.10); también en float-drag
//   { type: 'audio-info', lcMode, outputs, inputs }                ruta del audio (0.8): cada dispositivo con
//     { id, name, def, com, peak }: predeterminado (multimedia), de comunicaciones y pico de volumen (0-1);
//     lcMode = AudioCaptureMode de Live Captions (null si no está guardado)
//   { type: 'audio-default', ok, error }                           resultado de audio-default
// lc-hello también indica twoFloats: true (0.10 o posterior) si el programa pone también la segunda ventana flotante
// (inglés y español en dos ventanas), y floating: true (0.4 o posterior) si la ventana flotante es del programa (transparente).
// y outputs: true (0.5 o posterior) si puede enumerar las salidas de audio de Windows (mensaje sys-list).
//   { type: 'lc-status', state: 'starting'|'ready'|'error'|'stopped', detail }
//   { type: 'lc', lang: 'en'|'es', text, baseline }               texto completo de una ventana, cuando cambia;
//                                                                 baseline: el que ya tenía al empezar la sesión

import { uiParts } from './i18n.js';

export class LcBridge {
  constructor() {
    this.view = (typeof window !== 'undefined' && window.chrome && window.chrome.webview) || null;
    this.available = !!this.view;
    this.info = null;      // respuesta del programa al saludo
    this.state = 'off';    // estado de las Live Captions
    this.detail = '';
    this.onText = null;    // (lang, text, now)
    this.onStatus = null;  // (state, detail)
    this.onPcm = null;     // (base64) audio de los altavoces
    this.onSys = null;     // (state, detail) estado de la captura de los altavoces
    this.onOutputs = null; // (devices) salidas de audio de Windows con sus nombres
    this.onUpdate = null;  // ({ state, version, url }) versión nueva del programa
    this.update = null;    // último aviso de versión nueva
    this.onCheck = null;   // ({ state, version, url, detail }) progreso de «Buscar actualizaciones»
    this.onFloatClosed = null; // se cerró la ventana flotante del programa (por ejemplo, con Alt+F4)
    this.waiters = [];
    this.audioWaiters = [];
    this.lastAudio = null; // última ruta del audio recibida
    if (this.view) this.view.addEventListener('message', (e) => this.receive(e.data));
  }

  receive(m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'sys-pcm') {
      if (this.onPcm) this.onPcm(m.d);
    } else if (m.type === 'sys-status') {
      if (this.onSys) this.onSys(m.state, uiParts(m.detail));
    } else if (m.type === 'sys-devices') {
      if (this.onOutputs) this.onOutputs(m.devices);
    } else if (m.type === 'audio-info') {
      this.lastAudio = { lcMode: m.lcMode ?? null, outputs: m.outputs || [], inputs: m.inputs || [], at: Date.now() };
      this.audioWaiters.splice(0).forEach((fn) => fn(this.lastAudio));
    } else if (m.type === 'audio-default') {
      if (this.onDefault) this.onDefault(!!m.ok, m.error || '');
    } else if (m.type === 'float-closed') {
      if (this.onFloatClosed) this.onFloatClosed(m.win || '');
    } else if (m.type === 'upd') {
      const u = { state: m.state, version: m.version || '', url: m.url || '', detail: uiParts(m.detail) };
      // Solo «ready» y «manual» son avisos de versión nueva; los demás son el progreso de «Buscar actualizaciones».
      if (u.state === 'ready' || u.state === 'manual') this.update = u;
      if (this.onUpdate) this.onUpdate(this.update);
      if (this.onCheck) this.onCheck(u);
    } else if (m.type === 'lc' && (m.lang === 'en' || m.lang === 'es')) {
      if (this.onText) this.onText(m.lang, String(m.text || ''), performance.now(), !!m.baseline);
    } else if (m.type === 'lc-status') {
      this.state = m.state; this.detail = uiParts(m.detail);
      if (this.onStatus) this.onStatus(this.state, this.detail);
    } else if (m.type === 'lc-hello') {
      this.info = { version: m.version || '', liveCaptions: !!m.liveCaptions, loopback: !!m.loopback, floating: !!m.floating, outputs: !!m.outputs, audioInfo: !!m.audioInfo, oneLang: !!m.oneLang, twoFloats: !!m.twoFloats };
      this.waiters.splice(0).forEach((fn) => fn(this.info));
    }
  }

  send(m) { if (this.view) this.view.postMessage(m); }

  // Pregunta al programa si este equipo tiene Live Captions. Devuelve null fuera del programa o sin respuesta.
  hello(timeout = 2000) {
    if (!this.view) return Promise.resolve(null);
    if (this.info) return Promise.resolve(this.info);
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.waiters = this.waiters.filter((f) => f !== done); resolve(null); }, timeout);
      const done = (info) => { clearTimeout(t); resolve(info); };
      this.waiters.push(done);
      this.send({ type: 'lc-hello' });
    });
  }

  get usable() { return !!(this.info && this.info.liveCaptions); }
  // Programa 0.7 o posterior: corrige solo lo que oye Live Captions, la vuelve a abrir y busca actualizaciones.
  get canFix() { return !!(this.info && atLeast(this.info.version, '0.7.0')); }

  start(mode, lang = 'auto') { if (this.usable) { this.state = 'starting'; this.send({ type: 'lc-start', mode, lang }); } }
  fix() { if (this.usable && this.canFix) { this.state = 'starting'; this.send({ type: 'lc-fix' }); return true; } return false; }
  restart() { if (this.usable && this.canFix) { this.state = 'starting'; this.send({ type: 'lc-restart' }); return true; } return false; }
  stop() { if (this.usable && this.state !== 'off') { this.send({ type: 'lc-stop' }); this.state = 'off'; } }
  // Programa 0.8 o posterior: ruta del audio (ver arriba). Devuelve null fuera del programa o sin respuesta.
  audioInfo(ms = 1500) {
    if (!this.info || !this.info.audioInfo) return Promise.resolve(null);
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.audioWaiters = this.audioWaiters.filter((f) => f !== done); resolve(null); }, ms + 4000);
      const done = (r) => { clearTimeout(t); resolve(r); };
      this.audioWaiters.push(done);
      this.send({ type: 'audio-info', ms });
    });
  }
  setDefaultOutput(id) { if (this.info && this.info.audioInfo && id) { this.send({ type: 'audio-default', device: id }); return true; } return false; }
}

// Compara versiones «1.2.3»: true si a es igual o posterior a b.
export function atLeast(a, b) {
  const x = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const y = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return true;
}
