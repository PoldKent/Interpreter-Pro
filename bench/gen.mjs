import fs from 'fs';
import ort from 'onnxruntime-node';
import { phonemize } from 'phonemizer';
import { execFileSync } from 'child_process';
const vocab = JSON.parse(fs.readFileSync('data/vocab.json', 'utf8'));
const S = JSON.parse(fs.readFileSync('sentences.json', 'utf8'));
const sess = await ort.InferenceSession.create('data/kokoro-q8.onnx');
const voice = (n) => { const b = fs.readFileSync(`node_modules/kokoro-js/voices/${n}.bin`); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const VOICES = { en: ['af_heart', 'am_michael', 'bf_emma', 'am_adam'], es: ['ef_dora', 'em_alex', 'em_santa'] };
async function ph(text, lang) {
  let p = (await phonemize(text, lang === 'en' ? 'en-us' : 'es')).join(' ');
  return p.replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').trim();
}
// Español: Kokoro usa espeak "es" sin cambiar r/x (la r española se representa con r y ɾ).
async function phEs(text) {
  // espeak-ng (español latinoamericano) por frases, para conservar la puntuación que usa Kokoro en la entonación.
  return text.split(/(?<=[,.?!])\s+/).map((part) => {
    const punct = (part.match(/[,.?!]$/) || [''])[0];
    return execFileSync('espeak-ng', ['-v', 'es-419', '-q', '--ipa', part.replace(/[¿¡]/g, '')]).toString().replace(/\s+/g, ' ').trim() + punct;
  }).join(' ');
}
const out = [];
for (const lang of ['en', 'es']) {
  for (let i = 0; i < S[lang].length; i++) {
    const text = S[lang][i];
    const p = lang === 'en' ? await ph(text, lang) : await phEs(text);
    const ids = [0, ...[...p].map((c) => vocab[c]).filter((x) => x !== undefined), 0];
    const v = voice(VOICES[lang][i % VOICES[lang].length]);
    const row = Math.min(ids.length - 2, 509);
    const style = v.slice(row * 256, row * 256 + 256);
    const r = await sess.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), style: new ort.Tensor('float32', style, [1, 256]), speed: new ort.Tensor('float32', Float32Array.of(1), [1]) });
    const wav24 = r.waveform.data;
    // 24 kHz -> 16 kHz (interpolación lineal; Kokoro tiene poca energía por encima de 8 kHz)
    const n = Math.floor(wav24.length * 2 / 3); const w = new Float32Array(n);
    for (let k = 0; k < n; k++) { const x = k * 1.5, a = Math.floor(x), f = x - a; w[k] = wav24[a] * (1 - f) + (wav24[a + 1] || 0) * f; }
    const id = `${lang}${String(i).padStart(2, '0')}`;
    fs.writeFileSync(`data/${id}.f32`, Buffer.from(w.buffer));
    out.push({ id, lang, text, voice: VOICES[lang][i % VOICES[lang].length], seconds: +(n / 16000).toFixed(2), phon: p.slice(0, 60) });
    process.stdout.write('.');
  }
}
fs.writeFileSync('data/set.json', JSON.stringify(out, null, 1));
console.log('\n', out.length, out.slice(0, 2), out[20]);
