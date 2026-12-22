// Grabaciones del modo Manual: cada sesión (Grabar → Detener) guarda su texto y una copia del audio.
// Todo queda en este equipo (IndexedDB); nada se envía a ningún servidor.
//
// Audio: Opus a 32 kb/s en estéreo (micrófono a la izquierda, sistema a la derecha) o 24 kb/s con una sola
// fuente. Es la mejor relación calidad/tamaño para voz: unos 14 MB por hora. El audio se guarda en bloques
// de 10 s mientras se graba, para no perderlo si se cierra la pestaña.

export const DB_NAME = 'interpreter-pro';
const DB_VERSION = 1;
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('chunks')) {
          const c = d.createObjectStore('chunks', { keyPath: ['sid', 'seq'] });
          c.createIndex('sid', 'sid');
        }
      };
      req.onsuccess = () => {
        const d = req.result;
        // Si otra parte de la aplicación borra la base de datos («Borrar todos los datos»), se cierra la conexión
        // para no bloquear el borrado.
        d.onversionchange = () => { d.close(); dbp = null; };
        resolve(d);
      };
      req.onerror = () => reject(req.error);
    });
    // Un fallo al abrir no se recuerda: la próxima llamada lo vuelve a intentar.
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}

async function tx(stores, mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(stores, mode);
    let out;
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
    out = fn(t);
  });
}
const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// Hasta la v1.15 el nombre automático empezaba por «Grabación».
const renamed = (s) => { s.name = String(s.name || '').replace(/^Grabación (?=\d{4}-\d\d-\d\d )/, 'Registro '); return s; };

export async function listSessions() {
  const all = await tx(['sessions'], 'readonly', (t) => reqP(t.objectStore('sessions').getAll()));
  return (await all).map(renamed).sort((a, b) => b.start - a.start);
}

export async function getSession(id) {
  return tx(['sessions'], 'readonly', (t) => reqP(t.objectStore('sessions').get(id))).then((p) => p).then((s) => s && renamed(s));
}

export async function saveSession(s) {
  return tx(['sessions'], 'readwrite', (t) => { t.objectStore('sessions').put(s); });
}

export async function getAudio(s) {
  const chunks = await tx(['chunks'], 'readonly', (t) => reqP(t.objectStore('chunks').index('sid').getAll(s.id))).then((p) => p);
  chunks.sort((a, b) => a.seq - b.seq);
  return new Blob(chunks.map((c) => c.blob), { type: s.mime || 'audio/webm' });
}

export async function deleteSession(id) {
  return tx(['sessions', 'chunks'], 'readwrite', (t) => {
    t.objectStore('sessions').delete(id);
    const idx = t.objectStore('chunks').index('sid');
    idx.openKeyCursor(IDBKeyRange.only(id)).onsuccess = (e) => {
      const c = e.target.result;
      if (c) { t.objectStore('chunks').delete(c.primaryKey); c.continue(); }
    };
  });
}

// Borra las grabaciones con más de `days` días (0 = nunca).
export async function purgeOlderThan(days) {
  if (!days) return 0;
  const limit = Date.now() - days * 86400000;
  const old = (await listSessions()).filter((s) => s.start < limit);
  for (const s of old) await deleteSession(s.id);
  return old.length;
}

export async function storageInfo() {
  const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate().catch(() => null) : null;
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  return { usage: est ? est.usage : 0, quota: est ? est.quota : 0, persisted };
}

// Formato de audio: Opus en WebM (Chrome, Edge, Firefox) u Ogg; en Safari, AAC en MP4.
export function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  const opts = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm'];
  return opts.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

export const extOf = (mime) => (/ogg/.test(mime) ? 'ogg' : /mp4/.test(mime) ? 'm4a' : 'webm');

// Una sesión de grabación en curso.
export class Recording {
  // stream: MediaStream de audio (1 o 2 canales); stereo: true si lleva micrófono y sistema por separado.
  // onError(err): el audio no se pudo guardar (por ejemplo, disco lleno). Se llama una sola vez por grabación.
  constructor(stream, { stereo = false, sources = [], onError = null } = {}) {
    this.onError = onError;
    this.mime = pickMime();
    this.id = `s${Date.now()}`;
    this.start = Date.now();
    this.seq = 0;
    this.pending = Promise.resolve();
    this.lines = new Map(); // id de línea -> { t, offset, lang, text }
    this.session = {
      id: this.id, name: defaultName(this.start), start: this.start, end: this.start, mime: this.mime || '',
      stereo, sources, lines: [], bytes: 0, hasAudio: false,
    };
    if (this.mime !== null && stream) {
      try {
        this.rec = new MediaRecorder(stream, { ...(this.mime ? { mimeType: this.mime } : {}), audioBitsPerSecond: stereo ? 32000 : 24000 });
        this.session.mime = this.rec.mimeType || this.mime;
        this.rec.ondataavailable = (e) => {
          if (!e.data || !e.data.size) return;
          const seq = this.seq++;
          this.session.bytes += e.data.size;
          this.session.hasAudio = true;
          this.pending = this.pending.then(() => tx(['chunks'], 'readwrite', (t) => { t.objectStore('chunks').put({ sid: this.id, seq, blob: e.data }); })).catch((err) => this.audioFailed(err));
        };
        this.rec.onerror = (e) => this.audioFailed(e.error || e);
        this.rec.start(10000);
      } catch (e) {
        console.warn('Sin grabación de audio:', e);
        this.rec = null;
      }
    }
    this.save();
    this._timer = setInterval(() => this.save(), 15000);
  }

  audioFailed(err) {
    console.warn('No se guardó un bloque de audio:', err);
    const cb = this.onError; this.onError = null;
    if (cb) cb(err);
  }

  // Línea del historial creada o corregida durante la grabación.
  track(line, removed = false) {
    if (!line || line.pending) return;
    if (removed) { this.lines.delete(line.id); return; }
    const begin = line.start || line.t;
    this.lines.set(line.id, { t: line.t, offset: Math.max(0, (begin - this.start) / 1000), lang: line.lang, text: line.text });
  }

  save() {
    if (this.discarded) return Promise.resolve();
    this.session.end = Date.now();
    this.session.lines = [...this.lines.values()].sort((a, b) => a.offset - b.offset);
    return this.pending.then(() => saveSession(this.session)).catch((err) => console.warn('No se guardó la sesión:', err));
  }

  async stop() {
    clearInterval(this._timer);
    if (this.rec && this.rec.state !== 'inactive') {
      await new Promise((resolve) => { this.rec.addEventListener('stop', resolve, { once: true }); this.rec.stop(); });
    }
    this.stopped = Date.now();
    await this.save();
    return this.session;
  }

  // Tras Detener, la última frase todavía se está transcribiendo: se sigue aceptando texto durante 60 s.
  accepting() { return !this.discarded && (!this.stopped || Date.now() - this.stopped < 60000); }

  // Grabación ya detenida que se borra: no vuelve a guardarse.
  discard() { this.discarded = true; }
}

function defaultName(t) {
  const d = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `Registro ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}

// Tamaño con coma decimal, como el resto de la interfaz: «216,4 MB».
export function fmtBytes(b) {
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  return `${(b / 1024 / 1024 / 1024).toFixed(2).replace('.', ',')} GB`;
}

export function sessionText(s) {
  return s.lines.map((l) => `[${fmtDuration(l.offset)}] ${l.text}`).join('\n');
}
