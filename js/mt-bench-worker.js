// Worker de la prueba de traductores (prueba-traduccion.html): carga UN modelo de Transformers.js con UNA combinación
// de dispositivo y precisión, y traduce frases. Cada intento usa un worker nuevo: si ONNX Runtime falla (en la
// primera prueba devolvía solo un número, como «374631128»), el worker se descarta entero y el siguiente intento o
// el siguiente traductor empiezan limpios, sin memoria de la tarjeta gráfica ocupada por el anterior.

import { installRobustFetch } from './download.js';

const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const HF = 'https://huggingface.co';

let T = null;
let run = null; // (frase, contexto) => Promise<string>

const post = (m) => self.postMessage(m);

// ONNX Runtime lanza a veces un número (la dirección de la excepción en WebAssembly) en lugar de un Error.
function describe(e) {
  if (typeof e === 'number' || /^\d+$/.test(String(e && e.message || e))) return `error interno de ONNX Runtime (${String(e && e.message || e)}); suele ser falta de memoria o una operación que este dispositivo no admite`;
  return String((e && e.message) || e);
}

// Archivos .onnx del repositorio (para saber si existe la precisión pedida y cuántas partes de datos externos tiene).
async function listOnnx(id) {
  try {
    const r = await fetch(`${HF}/api/models/${id}/tree/main/onnx`);
    if (!r.ok) return null;
    return (await r.json()).map((f) => ({ name: String(f.path || '').split('/').pop(), size: f.size || 0 }));
  } catch (e) { return null; }
}
function externalParts(files, base) {
  if (!files) return undefined; // sin lista: lo decide la configuración del modelo
  return files.filter((f) => f.name === `${base}.onnx_data` || f.name.startsWith(`${base}.onnx_data_`)).length;
}

function prompts(lang, ctx, text, noThink) {
  if (lang === 'en') {
    return [
      { role: 'system', content: `${noThink ? noThink + '\n' : ''}Eres intérprete profesional en llamadas telefónicas y consultas médicas. Traduce del inglés al español de Latinoamérica. Trata de «usted» a la otra persona. Conserva nombres propios y marcas. Responde solo con la traducción de la frase indicada, sin comillas ni explicaciones.` },
      { role: 'user', content: `${ctx ? `Contexto de la conversación (no lo traduzcas):\n${ctx}\n\n` : ''}Frase a traducir:\n${text}` },
    ];
  }
  return [
    { role: 'system', content: `${noThink ? noThink + '\n' : ''}You are a professional interpreter for phone calls and medical appointments. Translate from Spanish into natural American English. Keep names and brands. Reply only with the translation of the given sentence, without quotes or explanations.` },
    { role: 'user', content: `${ctx ? `Conversation context (do not translate it):\n${ctx}\n\n` : ''}Sentence to translate:\n${text}` },
  ];
}

const clean = (t) => (t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<\/?think>/g, '').replace(/^\s*(Traducción|Translation)\s*:\s*/i, '').replace(/^["«“]|["»”]$/g, '').trim().split('\n').filter(Boolean)[0] || '';

async function load({ kind, id, models, device, dtype, noThink }) {
  T = await import(TJS);
  T.env.allowLocalModels = false;
  installRobustFetch();
  if (device === 'webgpu') {
    const a = navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null);
    if (!a) throw new Error('este equipo no ofrece WebGPU');
    if (dtype.includes('f16') && !a.features.has('shader-f16')) throw new Error('la tarjeta gráfica no admite fp16');
  }
  const files = new Map();
  let lastPost = 0;
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.total) files.set(p.file, [p.loaded, p.total]);
    else if (p.status !== 'progress') { post({ type: 'tick', text: p.status === 'ready' ? 'preparando el modelo' : null }); return; }
    const now = Date.now();
    if (now - lastPost < 250) return;
    lastPost = now;
    let a = 0, b = 0;
    for (const [x, y] of files.values()) { a += x; b += y; }
    post({ type: 'tick', text: `descargando ${Math.round((a / b) * 100)} % de ${Math.round(b / 1e6)} MB` });
  };

  if (kind === 'marian') {
    const make = (mid) => T.pipeline('translation', mid, { device, dtype, progress_callback });
    const p = { en: await make(models.en), es: await make(models.es) };
    post({ type: 'tick', text: 'preparando el modelo' });
    run = async (s) => (await p[s.lang](s.text, { max_new_tokens: 256 }))[0].translation_text;
    return;
  }

  const list = await listOnnx(id);
  if (list && !list.some((f) => f.name === `model_${dtype}.onnx`)) throw new Error(`el modelo no tiene versión ${dtype}`);
  const parts = externalParts(list, `model_${dtype}`);
  const tok = await T.AutoTokenizer.from_pretrained(id, { progress_callback });
  const opts = { dtype, device, progress_callback };
  if (parts !== undefined) opts.use_external_data_format = parts || false;
  const model = await T.AutoModelForCausalLM.from_pretrained(id, opts);
  post({ type: 'tick', text: 'preparando el modelo' });
  run = async (s, ctx) => {
    const inputs = tok.apply_chat_template(prompts(s.lang, ctx, s.text, noThink), { add_generation_prompt: true, return_dict: true, enable_thinking: false });
    const n = inputs.input_ids.dims[1];
    const out = await model.generate({ ...inputs, max_new_tokens: Math.min(200, 24 + s.text.length), do_sample: false });
    return clean(tok.batch_decode(out.slice(null, [n, null]), { skip_special_tokens: true })[0]);
  };
}

self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.type === 'load') {
    try { await load(m); post({ type: 'ready' }); } catch (e) { console.warn(e); post({ type: 'error', message: describe(e) }); }
  } else if (m.type === 'tr') {
    try { post({ type: 'out', n: m.n, text: String(await run(m.s, m.ctx) || '') }); } catch (e) { post({ type: 'out', n: m.n, error: describe(e) }); }
  }
};
