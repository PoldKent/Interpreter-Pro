// «Borrar todos los datos de la aplicación»: elimina de este navegador todo lo que Interpreter Pro guardó.
//
// La aplicación se publica en poldkent.github.io, una dirección que comparten todas las páginas de GitHub Pages
// del mismo autor: el almacenamiento del navegador (cachés, IndexedDB, localStorage) es común a todas ellas. Por eso
// solo se borra lo que pertenece a esta aplicación, nunca todo el almacenamiento de la dirección:
// - Cache Storage: las cachés «interpreter-pro-*» (modelos Kroko y Parakeet, traductor y copia de la página
//   para usarla sin conexión) y, en la caché compartida de
//   Transformers.js («transformers-cache»), solo los archivos de los modelos que usa esta aplicación.
// - IndexedDB: la base «interpreter-pro» (grabaciones del modo Manual).
// - localStorage y sessionStorage: las claves «ip.*» (ajustes, historial, diagnóstico, tarjeta gráfica lenta).
// - El service worker de esta carpeta (coi-sw.js); se vuelve a instalar al abrir la página.
// La caché HTTP general del navegador no es accesible desde una página web: se vacía desde el propio navegador.

import { ui } from './i18n.js';
import { DB_NAME, listSessions } from './sessions.js';

const OWN_CACHE = /^interpreter-pro/;
// Copia de la propia página para abrirla sin conexión (coi-sw.js): se borra con todo, pero no son modelos.
const APP_CACHE = 'interpreter-pro-app-v1';
const SHARED_CACHE = 'transformers-cache';
// Repositorios de Hugging Face de los modelos que esta aplicación guarda en la caché de Transformers.js.
const OWN_MODELS = [
  /\/onnx-community\/whisper-(tiny|base|small|large-v3-turbo)\//,
  /\/onnx-community\/moonshine-(tiny|base)-ONNX\//,
  /\/izaaku16\/moonshine-base-es-ONNX\//,
  /\/onnx-community\/Qwen3-(4B|1\.7B)-ONNX\//,
  // Modelos de la prueba de traducción (prueba.html), también los de versiones anteriores.
  /\/onnx-community\/(gemma-4-E2B-it-ONNX|Phi-4-mini-instruct-web-q4f16|granite-4\.0-micro-ONNX-web|opus-mt-(en-es|es-en)|SmolLM3-3B-ONNX)\//,
  /\/HuggingFaceTB\/SmolLM3-3B-ONNX\//,
  // ONNX Runtime que Transformers.js 4 (Gemma 4 E2B) guarda junto a los modelos.
  /^https:\/\/cdn\.jsdelivr\.net\/npm\/onnxruntime-web@/,
];
const isOwnModel = (url) => OWN_MODELS.some((re) => re.test(url));
const STORAGE_PREFIX = 'ip.';

const hasCaches = () => typeof caches !== 'undefined' && caches && typeof caches.keys === 'function';

// Archivos de modelos de esta aplicación en el navegador: [{ cache, request }].
async function ownCacheEntries() {
  if (!hasCaches()) return [];
  const out = [];
  for (const name of await caches.keys()) {
    if (!OWN_CACHE.test(name) && name !== SHARED_CACHE) continue;
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      if (name === SHARED_CACHE && !isOwnModel(request.url)) continue;
      out.push({ cache, name, request });
    }
  }
  return out;
}

function ownKeys(store) {
  const keys = [];
  try { for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(STORAGE_PREFIX)) keys.push(k); } } catch (e) { /* bloqueado */ }
  return keys;
}

// Bytes de modelos guardados (según sus cabeceras). Se usa para medir cuánto se descargó al cargar.
export async function modelBytes() {
  let total = 0;
  for (const { cache, name, request } of await ownCacheEntries()) {
    if (name === APP_CACHE) continue;
    const res = await cache.match(request);
    total += res ? Number(res.headers.get('content-length')) || 0 : 0;
  }
  return total;
}

// Espacio que ocupa la aplicación: { models, recordings, recordingCount, other, total } en bytes.
// El tamaño de cada modelo se lee de sus cabeceras, sin cargar los archivos en memoria.
export async function appUsage() {
  // Sin cabecera de tamaño no se lee el archivo (podría ocupar 1 GB de memoria): no se cuenta.
  let models = 0;
  try { models = await modelBytes(); } catch (e) { /* sin Cache Storage */ }
  let recordings = 0, recordingCount = 0;
  try {
    // Abrir la base la crearía vacía (por ejemplo, justo después de borrarlo todo): solo se lee si ya existe.
    const exists = indexedDB.databases ? (await indexedDB.databases()).some((d) => d.name === DB_NAME) : true;
    const all = exists ? await listSessions() : [];
    recordingCount = all.length;
    recordings = all.reduce((t, s) => t + (s.bytes || 0), 0);
  } catch (e) { /* sin IndexedDB */ }
  let other = 0;
  try { for (const k of ownKeys(localStorage)) other += 2 * (k.length + (localStorage.getItem(k) || '').length); } catch (e) { /* */ }
  return { models, recordings, recordingCount, other, total: models + recordings + other };
}

function deleteDatabase(name) {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(true); return; }
    let done = false;
    const finish = (ok) => { if (!done) { done = true; resolve(ok); } };
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => finish(true);
      req.onerror = () => finish(false);
      // Otra pestaña de la aplicación tiene la base abierta: se borrará en cuanto se cierre.
      req.onblocked = () => setTimeout(() => finish(false), 4000);
    } catch (e) { finish(false); }
  });
}

// Borra todo. Devuelve { ok, problems: [texto] }. `onStep(texto)` informa del progreso.
export async function wipeAppData(onStep = () => {}) {
  const problems = [];
  onStep(ui('Borrando los modelos descargados…'));
  try {
    const entries = await ownCacheEntries();
    const whole = new Set(entries.filter((e) => OWN_CACHE.test(e.name)).map((e) => e.name));
    for (const name of hasCaches() ? await caches.keys() : []) if (OWN_CACHE.test(name)) whole.add(name);
    for (const name of whole) await caches.delete(name);
    const shared = entries.filter((e) => e.name === SHARED_CACHE);
    for (const { cache, request } of shared) await cache.delete(request);
    // Si la caché compartida quedó vacía, se elimina también.
    if (shared.length && hasCaches() && await caches.has(SHARED_CACHE)) {
      const rest = await (await caches.open(SHARED_CACHE)).keys();
      if (!rest.length) await caches.delete(SHARED_CACHE);
    }
  } catch (e) {
    console.warn('No se pudieron borrar los modelos:', e);
    problems.push(ui('los modelos descargados'));
  }

  onStep(ui('Borrando el historial y los registros…'));
  if (!await deleteDatabase(DB_NAME)) problems.push(ui('los registros (cierre las demás pestañas de la aplicación e inténtelo de nuevo)'));

  onStep(ui('Borrando los ajustes…'));
  try { for (const k of ownKeys(localStorage)) localStorage.removeItem(k); } catch (e) { problems.push(ui('los ajustes')); }
  try {
    for (const k of ownKeys(sessionStorage)) sessionStorage.removeItem(k);
    // Permite que la página vuelva a instalar su service worker y se recargue una vez (ver index.html).
    sessionStorage.removeItem('coi-reload');
  } catch (e) { /* */ }

  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      const scope = new URL('./', location.href).href;
      for (const r of await navigator.serviceWorker.getRegistrations()) if (r.scope === scope) await r.unregister();
    }
  } catch (e) { /* no es un dato del usuario: se ignora */ }

  return { ok: !problems.length, problems };
}
