// Worker de los modelos de lenguaje que corrigen la traducción (js/tr-refiner.js) y de la prueba de traductores
// (prueba.html): carga UN modelo de Transformers.js con UNA combinación
// de dispositivo y precisión, y traduce frases. Cada intento usa un worker nuevo: si ONNX Runtime falla (en la
// primera prueba devolvía solo un número, como «374631128»), el worker se descarta entero y el siguiente intento o
// el siguiente traductor empiezan limpios, sin memoria de la tarjeta gráfica ocupada por el anterior.

import { ui } from './i18n.js';
import { installRobustFetch } from './download.js';

const TJS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
const HF = 'https://huggingface.co';

let T = null;
let run = null; // (frase, contexto) => Promise<string>

const post = (m) => self.postMessage(m);

// ONNX Runtime lanza a veces un número (la dirección de la excepción en WebAssembly) en lugar de un Error.
function describe(e) {
  if (typeof e === 'number' || /^\d+$/.test(String(e && e.message || e))) return ui`error interno de ONNX Runtime (${String(e && e.message || e)}); suele ser falta de memoria o una operación que este dispositivo no admite`;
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

// Instrucciones en inglés (los modelos pequeños las siguen mejor), con ejemplos que muestran el trato de «usted».
// En la primera prueba, Qwen3 4B tuteaba aunque se le pedía «usted» y SmolLM3 a veces traducía el contexto o
// contestaba en lugar de traducir; los ejemplos como turnos de conversación lo corrigen en buena parte.
const SYS = {
  en: 'You are a professional interpreter for medical appointments and customer-support phone calls. Translate the given English sentence into Latin American Spanish. Always address the listener formally with "usted" (usted, su, le, tiene, puede), never with "tú" forms (tú, te, tu, tienes, puedes). Keep names, brands and numbers unchanged. Translate only the sentence after "Translate:"; the earlier lines are context. Output only the Spanish translation, with no quotes, notes or explanations. Never answer the sentence or refuse: just translate it.',
  es: 'You are a professional interpreter for medical appointments and customer-support phone calls. Translate the given Spanish sentence into natural American English. Keep names, brands and numbers unchanged. Translate only the sentence after "Translate:"; the earlier lines are context. Output only the English translation, with no quotes, notes or explanations. Never answer the sentence or refuse: just translate it.',
};
const SHOTS = {
  en: [
    ['Can you tell me your date of birth?', '¿Me puede decir su fecha de nacimiento?'],
    ['Your blood pressure looks good, so keep taking your medication.', 'Su presión arterial se ve bien, así que siga tomando su medicamento.'],
    ['Did you get the email I sent you yesterday?', '¿Recibió el correo electrónico que le envié ayer?'],
    ['It looks like you already went to the pharmacy today.', 'Parece que usted ya fue a la farmacia hoy.'],
  ],
  es: [
    ['¿Me puede dar su número de cuenta, por favor?', 'Can you give me your account number, please?'],
    ['Ya reinicié la máquina, pero sigue sin funcionar.', 'I already restarted the machine, but it still doesn\'t work.'],
    ['Me duele aquí desde hace tres días.', 'It has been hurting here for three days.'],
  ],
};
const PE_SYS = {
  en: 'You are a professional interpreter and translation reviewer for medical appointments and customer-support phone calls. You get an English sentence and a draft Spanish translation made by a machine. Return the corrected Latin American Spanish translation: fix mistranslations, wrong word choices and literal phrasing. The listener must ALWAYS be addressed formally with "usted": change every informal form (tú, te, ti, tu, tus, contigo, and verbs such as tienes, puedes, has, estás, eres, sigues, fueras) into the "usted" form (usted, le, lo, la, su, sus, tiene, puede, ha, está, es, sigue, fuera). Keep names, brands and numbers. If the draft is already correct and formal, return it unchanged. Output only the final Spanish translation, with no quotes or explanations.',
  es: 'You are a professional interpreter and translation reviewer for medical appointments and customer-support phone calls. You get a Spanish sentence and a draft English translation made by a machine. Return the corrected natural American English translation: fix mistranslations, wrong word choices and literal phrasing. Keep names, brands and numbers. If the draft is already correct, return it unchanged. Output only the final English translation, with no quotes or explanations.',
};
const PE_SHOTS = {
  en: [
    ['Can you tell me your date of birth?', '¿Puedes decirme tu fecha de nacimiento?', '¿Me puede decir su fecha de nacimiento?'],
    ['Please take a seat, the doctor will be right with you.', 'Por favor toma asiento, el doctor estará contigo enseguida.', 'Por favor, tome asiento; el doctor lo atenderá enseguida.'],
    ['It looks like you already paid your bill this month.', 'Parece que ya has pagado tu factura este mes.', 'Parece que usted ya pagó su factura este mes.'],
    ['If you have any questions, the pharmacist will help you.', 'Si tienes alguna pregunta, el farmacéutico te ayudará.', 'Si tiene alguna pregunta, el farmacéutico le ayudará.'],
  ],
  es: [
    ['Le voy a transferir con el departamento de facturación.', 'I\'m going to transfer him to the billing department.', 'I\'m going to transfer you to the billing department.'],
    ['Tengo cita a las tres con el dentista.', 'I have appointment at three with the dentist.', 'I have an appointment with the dentist at three.'],
  ],
};
const ctxBlock = (ctx) => (ctx ? `Context (earlier lines, do not translate):\n${ctx}\n\n` : '');
function prompts(lang, ctx, text, noThink, draft) {
  const think = noThink ? noThink + '\n' : '';
  const m = [];
  if (draft !== undefined) {
    m.push({ role: 'system', content: think + PE_SYS[lang] });
    for (const [src, d, fix] of PE_SHOTS[lang]) m.push({ role: 'user', content: `Source: ${src}\nDraft: ${d}` }, { role: 'assistant', content: fix });
    m.push({ role: 'user', content: `${ctxBlock(ctx)}Source: ${text}\nDraft: ${draft}` });
    return m;
  }
  m.push({ role: 'system', content: think + SYS[lang] });
  for (const [src, t] of SHOTS[lang]) m.push({ role: 'user', content: `Translate: ${src}` }, { role: 'assistant', content: t });
  m.push({ role: 'user', content: `${ctxBlock(ctx)}Translate: ${text}` });
  return m;
}

const clean = (t) => (t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/<\/?think>/g, '').replace(/^\s*(Traducción|Translation|Translate|Spanish|English|Español|Inglés)\s*:\s*/i, '').replace(/^["«“]|["»”]$/g, '').trim().split('\n').filter(Boolean)[0] || '';

// tjs y main: versión de Transformers.js y archivo principal, para los modelos que necesitan otra (la versión 4 ya sabe
// por la configuración del modelo cuántas partes tiene cada archivo).
async function load({ kind, id, models, device, dtype, noThink, tjs, main = 'model' }) {
  T = await import(tjs ? `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${tjs}` : TJS);
  T.env.allowLocalModels = false;
  installRobustFetch();
  if (device === 'webgpu') {
    const a = navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null);
    if (!a) throw new Error(ui('este equipo no ofrece WebGPU'));
    if (dtype.includes('f16') && !a.features.has('shader-f16')) throw new Error(ui('la tarjeta gráfica no admite fp16'));
  }
  const files = new Map();
  let lastPost = 0;
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.total) files.set(p.file, [p.loaded, p.total]);
    else if (p.status !== 'progress') { post({ type: 'tick', text: p.status === 'ready' ? ui('preparando el modelo') : null }); return; }
    const now = Date.now();
    if (now - lastPost < 250) return;
    lastPost = now;
    let a = 0, b = 0;
    for (const [x, y] of files.values()) { a += x; b += y; }
    post({ type: 'tick', text: ui`descargando ${Math.round((a / b) * 100)} % de ${Math.round(b / 1e6)} MB` });
  };

  if (kind === 'marian') {
    const make = (mid) => T.pipeline('translation', mid, { device, dtype, progress_callback });
    const p = { en: await make(models.en), es: await make(models.es) };
    post({ type: 'tick', text: ui('preparando el modelo') });
    run = async (s) => (await p[s.lang](s.text, { max_new_tokens: 256 }))[0].translation_text;
    return;
  }

  const list = await listOnnx(id);
  if (list && !list.some((f) => f.name === `${main}_${dtype}.onnx`)) throw new Error(ui`el modelo no tiene versión ${dtype}`);
  const parts = tjs ? undefined : externalParts(list, `${main}_${dtype}`);
  const tok = await T.AutoTokenizer.from_pretrained(id, { progress_callback });
  const opts = { dtype, device, progress_callback };
  if (parts !== undefined) opts.use_external_data_format = parts || false;
  const model = await T.AutoModelForCausalLM.from_pretrained(id, opts);
  post({ type: 'tick', text: ui('preparando el modelo') });
  run = async (s, ctx, draft) => {
    const inputs = tok.apply_chat_template(prompts(s.lang, ctx, s.text, noThink, draft), { add_generation_prompt: true, return_dict: true, enable_thinking: false });
    const n = inputs.input_ids.dims[1];
    const out = await model.generate({ ...inputs, max_new_tokens: Math.min(200, 24 + Math.round(s.text.length * 0.8)), do_sample: false });
    return clean(tok.batch_decode(out.slice(null, [n, null]), { skip_special_tokens: true })[0]);
  };
}

self.onmessage = async (ev) => {
  const m = ev.data;
  if (m.type === 'load') {
    try { await load(m); post({ type: 'ready' }); } catch (e) { console.warn(e); post({ type: 'error', message: describe(e) }); }
  } else if (m.type === 'tr') {
    try { post({ type: 'out', n: m.n, text: String(await run(m.s, m.ctx, m.draft) || '') }); } catch (e) { post({ type: 'out', n: m.n, error: describe(e) }); }
  }
};
