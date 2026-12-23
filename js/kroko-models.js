// Modelos Kroko de Banafo (https://huggingface.co/Banafo/Kroko-ASR, licencia CC-BY-SA 4.0), en la exportación
// ONNX de sherpa-onnx (k2-fsa). Metadatos del codificador copiados del archivo ONNX, porque ONNX Runtime Web no
// los expone: definen las formas del estado inicial del Zipformer en streaming.
const COMMON = { T: '141', decode_chunk_len: '128', value_head_dims: '12,12,12,12,12,12', left_context_len: '256,128,64,32,64,128', query_head_dims: '32,32,32,32,32,32', num_heads: '4,4,4,8,4,4', cnn_module_kernels: '31,31,15,15,15,31' };
export const KROKO_MODELS = {
  en: {
    dir: 'sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06',
    repo: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-en-kroko-2025-08-06/resolve/main/',
    sizes: { encoder: 70092599, decoder: 617488, joiner: 336817, tokens: 6310 },
    meta: { ...COMMON, lang: 'en', num_encoder_layers: '2,2,3,4,3,2', encoder_dims: '192,256,384,512,384,256' },
  },
  es: {
    dir: 'sherpa-onnx-streaming-zipformer-es-kroko-2025-08-06',
    repo: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-es-kroko-2025-08-06/resolve/main/',
    sizes: { encoder: 154878102, decoder: 617488, joiner: 336817, tokens: 6385 },
    meta: { ...COMMON, lang: 'es', num_encoder_layers: '2,2,4,5,4,2', encoder_dims: '192,256,512,768,512,256' },
  },
};

// Hilos de cada modelo. Con dos hilos, el modelo de español tarda un 15 % menos pero gasta un 55 % más de procesador
// (medido con ONNX Runtime Web 1.22), y con otro programa ocupando el equipo tarda más que con uno. En un portátil de
// 2 núcleos y 4 hilos no compensa: uno por modelo. Con 8 procesadores lógicos o más sobra sitio, y el de español usa dos
// si hay aislamiento de origen (SharedArrayBuffer).
// La prueba de rendimiento (prueba.html) puede guardar otro reparto si en ese equipo resultó más rápido
// (saveKrokoThreads); solo vale mientras el equipo tenga los mismos procesadores.
const THREADS_KEY = 'ip.hilos.v1';
const coresOf = (g) => (g.navigator && g.navigator.hardwareConcurrency) || 1;
export function autoThreads(lang, g = globalThis) {
  if (lang !== 'es') return 1;
  return g.crossOriginIsolated && coresOf(g) >= 8 ? 2 : 1;
}
export function savedThreads(g = globalThis) {
  try {
    const t = JSON.parse(g.localStorage.getItem(THREADS_KEY));
    const ok = (n) => Number.isInteger(n) && n >= 1 && n <= 4;
    return t && ok(t.en) && ok(t.es) && t.cores === coresOf(g) ? { en: t.en, es: t.es } : null;
  } catch (e) { return null; }
}
// threads: { en, es }, o null para volver al reparto automático. Devuelve false si el navegador no deja guardarlo.
export function saveKrokoThreads(threads, g = globalThis) {
  try {
    if (threads) g.localStorage.setItem(THREADS_KEY, JSON.stringify({ en: threads.en, es: threads.es, cores: coresOf(g) }));
    else g.localStorage.removeItem(THREADS_KEY);
    return true;
  } catch (e) { return false; }
}
export function krokoThreads(lang, g = globalThis) {
  const saved = g.crossOriginIsolated ? savedThreads(g) : null;
  return saved ? saved[lang === 'es' ? 'es' : 'en'] : autoThreads(lang, g);
}
