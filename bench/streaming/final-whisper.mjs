// Motor v1.5.0: precisión de la versión final en el perfil con tarjeta gráfica con la regla nueva (el texto final es el
// de Whisper salvo que no aporte nada válido; nada lo desactiva) frente a la anterior (Whisper solo si coincidía con
// Kroko, y se dejaba de usar si dejaba de coincidir), con las llamadas reales y el mismo evaluador (score.py).
// Necesita, por llamada: kroko-phrases.mjs con TOKENS=1, turbo-phrases.py, split-pieces.mjs y turbo-pieces.py.
// Uso: node final-whisper.mjs carpeta-json carpeta-referencias
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';
import { splitLang } from '../../js/kroko.js';
import { makeChooser } from '../../js/bench-choose.js';
const here = path.dirname(fileURLToPath(import.meta.url));
const [, , dir, refs] = process.argv;
const CALLS = [['call85', 'call.txt', 'en'], ['rec1', 'rec1.txt', 'es'], ['rec2', 'rec2.txt', 'en'], ['rec3', 'rec3.txt', 'en'], ['medica', 'medica.txt', 'mix']];
const VARIANTS = [
  ['Solo Kroko', { kroko: true }],
  ['Solo Whisper (por tramos en frases bilingües)', { raw: true }],
  ['Regla anterior v1.4 (coincidencia ≥ 0,25 y desactivación)', { legacy: true }],
  ['Regla anterior sin desactivación', { legacy: true, distrust: false }],
  ['Nueva, sin filtros', { disjoint: 0, langCheck: false }],
  ['Nueva, filtro 0,05', { disjoint: 0.05, langCheck: false }],
  ['Nueva, filtro 0,10 sin idioma', { disjoint: 0.1, langCheck: false }],
  ['Nueva, filtro 0,15', { disjoint: 0.15, langCheck: false }],
  ['Nueva, filtro 0,20', { disjoint: 0.2, langCheck: false }],
  ['Nueva, filtro 0,10 con cualquier longitud de Kroko', { disjoint: 0.1, minP: 1, langCheck: false }],
  ['Nueva, filtro 0,15 con cualquier longitud de Kroko', { disjoint: 0.15, minP: 1, langCheck: false }],
  ['Nueva, filtro 0,20 con cualquier longitud de Kroko', { disjoint: 0.2, minP: 1, langCheck: false }],
  ['Nueva, filtro 0,25 con cualquier longitud de Kroko', { disjoint: 0.25, minP: 1, langCheck: false }],
  ['Nueva 0,10 + idioma de Whisper = idioma final de Kroko (v1.5.0)', { disjoint: 0.1, langCheck: true }],
  ['Nueva 0,15 + idioma', { disjoint: 0.15, langCheck: true }],
  ['Nueva 0,10 cualquier longitud + idioma', { disjoint: 0.1, minP: 1, langCheck: true }],
  ['Nueva 0,10 + repetir Whisper con el idioma final de Kroko', { disjoint: 0.1, redo: true }],
  ['Nueva 0,10 cualquier longitud + repetir', { disjoint: 0.1, minP: 1, redo: true }],
];
// Frases en las que el idioma final de Kroko no es el que se dio a Whisper, transcritas otra vez con ese idioma
// (MIS=archivo JSON { "llamada:frase": texto }).
const REDO = process.env.MIS ? JSON.parse(fs.readFileSync(process.env.MIS)) : {};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'final-whisper-'));
const jobs = [];
for (const [name, ref, lang] of CALLS) {
  const json = path.join(dir, name + '.json');
  if (!fs.existsSync(json)) continue;
  const d = JSON.parse(fs.readFileSync(json));
  if (!d.phrases.some((p) => 'whisper' in p)) continue;
  const pieces = fs.existsSync(json.replace(/\.json$/, '.pieces.json')) ? JSON.parse(fs.readFileSync(json.replace(/\.json$/, '.pieces.json'))) : {};
  const reqs = fs.existsSync(json.replace(/\.json$/, '.pieces-req.json')) ? JSON.parse(fs.readFileSync(json.replace(/\.json$/, '.pieces-req.json'))) : [];
  VARIANTS.forEach(([label, opt], vi) => {
    let prev = null; const ch = makeChooser(opt); const lines = [];
    for (const p of d.phrases) {
      if (!('whisper' in p)) break;
      const r = splitLang(p.en, p.es, prev); if (r.text) prev = r.lang;
      const base = { text: r.text, lang: r.parts.length ? r.parts[0].lang : r.lang, parts: r.parts };
      ch.note(r.parts.length ? r.parts : [{ lang: r.lang }]);
      const my = reqs.filter((q) => q.id === p.id);
      const wh = my.length
        ? { split: true, parts: my.map((q) => ({ text: pieces[`${q.id}:${q.offset}:${q.samples}:${q.lang}`] || '', lang: q.lang })) }
        : { text: p.whisper || '', lang: p.wlang };
      const key = `${name}:${d.phrases.indexOf(p)}`;
      if (opt.redo && REDO[key] != null) { wh.text = REDO[key]; wh.lang = base.lang; }
      let out = base;
      if (opt.raw) out = wh.split ? { parts: wh.parts } : wh;
      else if (!opt.kroko) out = ch.choose(base, wh, true, (p.offset + p.samples) / 16000);
      for (const x of out.parts && out.parts.length > 1 ? out.parts : [{ text: out.text }]) if (x.text) lines.push(x.text);
    }
    const f = path.join(tmp, `${name}.${vi}.txt`);
    fs.writeFileSync(f, lines.join('\n'));
    jobs.push([name, vi, lang, path.join(refs, ref), f]);
  });
}
fs.writeFileSync(path.join(tmp, 'jobs.json'), JSON.stringify(jobs));
const py = `import sys, json; sys.path.insert(0, ${JSON.stringify(here)}); from score import wer
for name, vi, lang, ref, hyp in json.load(open(sys.argv[1])):
    e, n, _ = wer(open(ref).read(), open(hyp).read(), lang); print(json.dumps([name, vi, e, n]))`;
const res = execFileSync('python3', ['-c', py, path.join(tmp, 'jobs.json')]).toString().trim().split('\n').map((l) => JSON.parse(l));
const names = [...new Set(res.map((r) => r[0]))];
console.log('| Versión final | ' + names.join(' | ') + ' | Total |');
console.log('| --- |' + names.map(() => ' --- |').join('') + ' --- |');
VARIANTS.forEach(([label], vi) => {
  let te = 0, tn = 0; const cells = [];
  for (const n of names) { const r = res.find((x) => x[0] === n && x[1] === vi); te += r[2]; tn += r[3]; cells.push((r[2] / r[3] * 100).toFixed(1)); }
  console.log(`| ${label} | ${cells.join(' | ')} | ${(te / tn * 100).toFixed(1)} |`);
});
