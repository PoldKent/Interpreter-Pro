// Perfil con tarjeta gráfica desde la rc.14: Kroko escribe el texto en vivo y la frase definitiva, y Whisper
// large-v3-turbo corrige cada frase. Este script simula la aplicación con Kroko sobre un WAV (mismo detector de
// frases, mismo js/kroko.js) y guarda, por frase, lo que necesita la corrección:
//   - texto definitivo y idioma de Kroko, y cuándo estuvo listo (segundos después del final de la frase);
//   - texto e idioma en vivo en el momento en que se cierra la frase (la pista de idioma que recibe Whisper);
//   - el audio de la frase tal como se envía a Whisper (Segmenter.audioOf), en un archivo .f32 aparte.
// Uso: KROKO=/ruta/modelos node kroko-phrases.mjs carpeta-salida llamada1.wav [llamada2.wav ...]
// Después: python3 turbo-phrases.py carpeta-salida/<llamada>.json (Whisper turbo) y score-correction.py.
import fs from 'fs';
import path from 'path';
import { Segmenter } from '../../js/audio.js';
import { createKroko, KrokoStream, DualStream } from '../../js/kroko.js';
import { midDictation } from '../../js/dictation.js';
import { KROKO_MODELS } from '../../js/kroko-models.js';

const SEGMENTATION = { sensitivity: 6, silenceMs: 400, minSeconds: 1.5, longPauseMs: 900, maxSeconds: 6 };
const MIN_VOICED = 15;
const [, , outDir, ...wavs] = process.argv;
const ORTMOD = process.env.ORT === 'web' ? 'onnxruntime-web' : 'onnxruntime-node';
const ort = await import(process.env.ORT_PATH ? path.join(process.env.ORT_PATH, ORTMOD, process.env.ORT === 'web' ? 'dist/ort.node.min.mjs' : 'dist/index.js') : ORTMOD);
const models = {};
for (const lang of ['en', 'es']) {
  const d = path.join(process.env.KROKO, KROKO_MODELS[lang].dir);
  const rd = (f) => new Uint8Array(fs.readFileSync(path.join(d, f)));
  models[lang] = await createKroko(ort.default || ort, { encoder: rd('encoder.onnx'), decoder: rd('decoder.onnx'), joiner: rd('joiner.onnx'), tokens: fs.readFileSync(path.join(d, 'tokens.txt'), 'utf8') }, { meta: KROKO_MODELS[lang].meta, cpu: process.env.ORT !== 'web' });
}
fs.mkdirSync(outDir, { recursive: true });
for (const wav of wavs) {
  const name = path.basename(wav, '.wav');
  const buf = fs.readFileSync(wav); const pcm = new Int16Array(buf.buffer, buf.byteOffset + 44, (buf.length - 44) >> 1);
  const audio = Float32Array.from(pcm, (x) => x / 32768);
  const seg = new Segmenter(SEGMENTATION); const st = { en: new KrokoStream(models.en), es: new KrokoStream(models.es) };
  const dual = new DualStream(); let heard = 0; st.es.remember(); const phrases = new Map(); const chunks = []; let offset = 0; let fed = 0; let last = null;
  // TOKENS=1 guarda también las piezas de los dos modelos de cada frase (para probar la elección de idioma sin cálculo).
  const taken = [];
  if (process.env.TOKENS) { const take = dual.take.bind(dual); dual.take = (lang, end) => { const r = take(lang, end); taken.push(r); return r; }; }
  const step = async (chunk) => {
    fed += chunk.length;
    for (const ev of seg.push(chunk)) {
      if (ev.type !== 'end' || ev.seg.voiced < MIN_VOICED) continue;
      // Texto en vivo justo antes de cerrar la frase (lo que la aplicación usa como pista de idioma).
      const live = dual.live();
      const a = Segmenter.audioOf(ev.seg);
      chunks.push(Buffer.from(a.buffer));
      phrases.set(ev.seg.id, { id: ev.seg.id, start: ev.seg.start / 16000, end: ev.seg.end / 16000, live: live.text, liveLang: live.lang, offset, samples: a.length });
      offset += a.length;
      dual.endPhrase(ev.seg.id, ev.seg.end / 16000);
    }
    for (const lang of ['en', 'es']) { st[lang].accept(chunk); dual.add(lang, await st[lang].decode(), st[lang].until); }
    // Como la aplicación: mientras se dicta un dato, las pausas cortas no cierran la frase (HOLD=0 lo quita).
    const now = seg.seg && process.env.HOLD !== '0' ? dual.live() : null;
    seg.hold = !!now && midDictation(now.text, now.lang, last && fed - last.at < 320000 ? last.text : '');
    for (const p of dual.ready()) {
      last = p.text ? { text: p.text, at: fed } : last;
      Object.assign(phrases.get(p.id), { kroko: p.text, lang: p.lang, krokoAt: +(fed / 16000 - p.end).toFixed(2) });
      if (process.env.TOKENS) { const [en, es] = taken.splice(0, 2); Object.assign(phrases.get(p.id), { en, es }); }
    }
    if (st.en.until > heard) {
      heard = st.en.until;
      const mem = dual.memory(seg.seg ? dual.live() : null);
      if (mem && mem.keep != null) st.es.keep(mem.keep);
      if (mem && mem.recall) st.es.recall(mem.at);
    }
  };
  for (let i = 0; i < audio.length; i += 1600) await step(audio.subarray(i, i + 1600));
  for (let k = 0; k < 20; k++) await step(new Float32Array(1600));
  fs.writeFileSync(path.join(outDir, `${name}.f32`), Buffer.concat(chunks));
  fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify({ name, phrases: [...phrases.values()] }, null, 1));
  console.log(name, phrases.size, 'frases');
}
