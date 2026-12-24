// Traductor libre y sin conexión: Firefox Translations (motor Bergamot de Mozilla, licencia MPL-2.0) con los modelos
// inglés <-> español «base-memory» de Mozilla. Funciona en la CPU de cualquier equipo, dentro de un Worker, y traduce
// una frase en unas decenas de milisegundos. Los modelos (unos 20 MB comprimidos por sentido) se sirven desde la propia
// página (vendor/bergamot/models, copiados por .github/workflows/modelos-traduccion.yml), se descargan la primera vez
// que se usan y quedan guardados en el equipo (caché «interpreter-pro-traduccion-v1»).

import { ui } from './i18n.js';
import { LatencyOptimisedTranslator, TranslatorBacking } from '../vendor/bergamot/translator.js';

const BASE = new URL('../vendor/bergamot/models/', import.meta.url);
export const MT_CACHE = 'interpreter-pro-traduccion-v1';

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

class Backing extends TranslatorBacking {
  constructor(onProgress) {
    super({ registryUrl: new URL('models.json', BASE).href, pivotLanguage: null, downloadTimeout: 0 });
    this.onProgress = onProgress || (() => {});
    this.loaded = new Map(); // url -> bytes recibidos
    this.total = 0;
  }

  async loadModelRegistery() {
    const r = await fetch(this.registryUrl, { cache: 'no-cache', credentials: 'omit' });
    if (!r.ok) throw new Error(`models.json: ${r.status}`);
    const m = await r.json();
    this.meta = m;
    return Object.entries(m.pares).map(([pair, p]) => ({
      from: pair.slice(0, 2),
      to: pair.slice(2, 4),
      files: Object.fromEntries(Object.entries(p.files).map(([kind, f]) => [kind, {
        name: new URL(`${pair}/${f.name}`, BASE).href, size: f.size, gzSize: f.gzSize, expectedSha256Hash: f.sha256,
      }])),
    }));
  }

  // Descarga (o lee de la caché) un archivo .gz, lo descomprime y comprueba su huella.
  async fetch(url, checksum) {
    let cache = null;
    try { cache = await caches.open(MT_CACHE); } catch (e) { /* sin Cache API */ }
    const key = `${url}#${checksum || ''}`;
    if (cache) {
      const hit = await cache.match(key);
      if (hit) {
        const buf = await hit.arrayBuffer();
        this.report(url, buf.byteLength, true);
        return buf;
      }
    }
    const r = await fetch(url, { credentials: 'omit' });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    // Se cuenta lo recibido para mostrar el avance de la descarga.
    const reader = r.body.getReader();
    const parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.byteLength;
      this.report(url, got);
    }
    let blob = new Blob(parts);
    if (url.endsWith('.gz')) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
    const buf = await blob.arrayBuffer();
    if (checksum && (await sha256Hex(buf)) !== checksum) throw new Error(ui`Huella incorrecta: ${url}`);
    if (cache) { try { await cache.put(key, new Response(buf.slice(0))); } catch (e) { /* disco lleno */ } }
    return buf;
  }

  report(url, bytes, cached = false) {
    this.loaded.set(url, cached ? -1 : bytes);
    this.onProgress({ url, bytes, cached });
  }
}

export class LocalMT {
  // onStatus({ state: 'loading' | 'ready' | 'error', pct?, mb?, error? })
  constructor(onStatus) {
    this.onStatus = onStatus || (() => {});
    this.tr = null;
    this.backing = null;
    this.ready = new Set(); // pares ya cargados ('enes', 'esen')
    this.queue = Promise.resolve();
    this.gen = 0;       // cambia con stop(): lo que esperaba de antes se descarta
    this.cancel = null; // rechaza la traducción en curso
  }

  start() {
    if (this.tr) return;
    this.backing = new Backing(({ url }) => this.progress(url));
    this.tr = new LatencyOptimisedTranslator({ workerUrl: new URL('../vendor/bergamot/worker/translator-worker.js', import.meta.url).href }, this.backing);
    this.tr.worker.catch((e) => this.onStatus({ state: 'error', error: e }));
  }

  async progress(url) {
    const backing = this.backing;
    if (!backing) return;
    const reg = await backing.registry;
    const pair = reg.find((m) => Object.values(m.files).some((f) => f.name === url));
    if (!pair) return;
    const files = Object.values(pair.files);
    const total = files.reduce((n, f) => n + (f.gzSize || f.size || 0), 0);
    let got = 0, cached = true;
    for (const f of files) {
      const v = backing.loaded.get(f.name);
      if (v === -1) got += f.gzSize || f.size || 0; else { cached = false; got += v || 0; }
    }
    if (!cached) this.onStatus({ state: 'loading', pct: Math.min(99, Math.round((got / total) * 100)), mb: Math.round(total / 1e6) });
  }

  // Precarga un sentido (por ejemplo, al activar la traducción), sin esperar a la primera frase.
  // Devuelve true si quedó listo.
  preload(from, to) {
    return this.translate('.', from, to).then(() => true, (e) => {
      if (!e.cancelled) { this.stop(); this.onStatus({ state: 'error', error: e }); }
      return false;
    });
  }

  // Cierra el proceso del traductor y libera su memoria. Si se vuelve a usar, se carga de nuevo desde la copia guardada.
  stop() {
    const tr = this.tr;
    this.gen++;
    if (this.cancel) this.cancel();
    this.tr = null; this.backing = null; this.ready.clear();
    if (tr) Promise.resolve(tr.delete()).catch(() => {});
  }

  // Las frases se traducen de una en una y en orden (el traductor de baja latencia descarta las que esperan).
  translate(text, from, to) {
    const gen = this.gen;
    const stopped = () => Object.assign(new Error(ui('traductor detenido')), { cancelled: true });
    const run = async () => {
      if (gen !== this.gen) throw stopped();
      this.start();
      const pair = from + to;
      const first = !this.ready.has(pair);
      const r = await new Promise((resolve, reject) => {
        this.cancel = () => reject(stopped());
        this.tr.translate({ from, to, text, html: false }).then(resolve, reject);
      }).finally(() => { this.cancel = null; });
      if (first) { this.ready.add(pair); this.onStatus({ state: 'ready' }); }
      return (r.target && r.target.text) || '';
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
}
