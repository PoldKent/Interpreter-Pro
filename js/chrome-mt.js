// Traductor integrado de Chrome (Translator API, Chrome 138 o posterior en el ordenador). No es libre, pero en la
// prueba de traductores (prueba.html, 48 frases de llamadas reales) fue más preciso que Firefox
// Translations: chrF 70,9 frente a 69,2. Funciona sin conexión una vez descargado. No existe dentro del programa para
// Windows (WebView2) ni en otros navegadores: ahí se usa Firefox Translations.
//
// Chrome solo permite descargar sus modelos de traducción justo después de un clic. Por eso prepare() se llama
// desde un botón y, mientras los dos sentidos no estén descargados, la aplicación sigue con Firefox Translations.
// Misma interfaz que LocalMT (js/local-mt.js): translate(texto, de, a).

import { ui } from './i18n.js';
const DIRS = [['en', 'es'], ['es', 'en']];
const has = () => typeof self !== 'undefined' && 'Translator' in self;

export class ChromeMT {
  constructor() { this.tr = {}; }

  static supported() { return has(); }

  // Estado de cada sentido: 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'sin respuesta'.
  static async state() {
    if (!has()) return { en: 'unavailable', es: 'unavailable', ready: false };
    const st = {};
    for (const [a, b] of DIRS) {
      // availability() a veces no responde (por ejemplo, sin el componente de traducción): máximo 8 s.
      try { st[a] = await Promise.race([self.Translator.availability({ sourceLanguage: a, targetLanguage: b }), new Promise((r) => setTimeout(() => r('sin respuesta'), 8000))]); } catch (e) { st[a] = 'unavailable'; }
    }
    st.ready = st.en === 'available' && st.es === 'available';
    st.possible = [st.en, st.es].every((x) => x === 'available' || x === 'downloadable' || x === 'downloading');
    return st;
  }

  // Llamar directamente desde el manejador del clic, sin ningún await antes. Pide los dos sentidos a la vez; si
  // Chrome solo acepta uno, el botón queda visible para el segundo.
  prepare(onProgress = () => {}) {
    if (!has()) return Promise.reject(new Error(ui('Este navegador no tiene el traductor integrado.')));
    const jobs = DIRS.filter(([a]) => !this.tr[a]).map(([a, b]) => self.Translator.create({
      sourceLanguage: a, targetLanguage: b,
      monitor: (m) => m.addEventListener('downloadprogress', (e) => onProgress(Math.round(e.loaded * 100))),
    }).then((t) => { this.tr[a] = t; }));
    return Promise.allSettled(jobs).then((r) => { const bad = r.find((x) => x.status === 'rejected'); if (bad && !this.tr.en && !this.tr.es) throw bad.reason; });
  }

  async translate(text, from) {
    if (!this.tr[from]) {
      const to = from === 'en' ? 'es' : 'en';
      // Sin clic solo se puede crear si ya está descargado.
      this.tr[from] = await self.Translator.create({ sourceLanguage: from, targetLanguage: to });
    }
    return this.tr[from].translate(text);
  }

  preload() { /* se crea al traducir la primera frase */ }
}
