// Página única de pruebas (prueba.html): elige las partes, las hace una detrás de otra y arma un solo informe.
//   precisión y velocidad: js/bench-run.js · rendimiento: js/bench-perf.js · traducción: js/mt-bench.js
// prueba.html#traduccion (o #precision, #rendimiento, separados por comas) abre la página con solo esas partes marcadas.

import { machineInfo, initPrecision, runPrecision, lockChoices, loadReferenceAudio, setStatus, state } from './bench-run.js';
import { runPerf, threadsText } from './bench-perf.js';
import { verdict } from './bench-stalls.js';
import { CANDIDATES, runCandidate, closeEngines, chromeState, prepareChrome } from './mt-bench.js';
import { MT_SENTENCES } from './mt-bench-data.js';
import { savedThreads, saveKrokoThreads, autoThreads } from './kroko-models.js';
import { takeEngineLock } from './engine-lock.js';
import { mountReportMail } from './report-mail.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
const n1 = (x, d = 1) => (x == null ? '—' : x.toFixed(d).replace('.', ','));
const secs = (x) => (x == null ? '—' : n1(x, 2) + ' s');
const errorText = (e) => String((e && e.message) || e);

const PARTS = [
  { id: 'precision', name: 'Precisión y velocidad', run: async (signal) => { const text = await runPrecision(signal); long = state.result; return text; } },
  { id: 'rendimiento', name: 'Rendimiento', run: runPerfPart },
  { id: 'traduccion', name: 'Traducción', run: runMtPart },
];
const boxes = [...document.querySelectorAll('#partes input')];
const chosen = () => PARTS.filter((p) => boxes.find((b) => b.value === p.id).checked);

let long = null; // medición de precisión de esta misma prueba, si se hizo
let machine = null, lock = null, shared = false, running = null, audioReady = false;

function refresh() {
  $('empezar').disabled = !!running || !machine || !chosen().length || (boxes[0].checked && !audioReady);
  for (const d of document.querySelectorAll('details[data-parte]')) d.hidden = !boxes.find((b) => b.value === d.dataset.parte).checked;
}
function progress(text, frac) { setStatus(text); if (frac != null) $('barra').style.width = `${Math.round(frac * 100)}%`; }

// ---------- Ejecución ----------

async function begin() {
  $('empezar').disabled = true; $('ocupado').hidden = true;
  // Otra pestaña de Interpreter Pro trabajando falsearía la medida (js/engine-lock.js).
  lock = await takeEngineLock(lock);
  shared = false;
  if (!lock.busy) { run(); return; }
  $('ocupado').hidden = false;
  refresh();
  setStatus('Hay otra pestaña de Interpreter Pro trabajando. Deténgala o ciérrela antes de medir.');
}
function releaseLock() { if (lock) { lock.release(); lock = null; } }

async function run() {
  const parts = chosen();
  long = null;
  running = new AbortController();
  const { signal } = running;
  refresh();
  const inputs = [...boxes, ...document.querySelectorAll('#cands input')];
  for (const b of inputs) b.disabled = true;
  lockChoices(true);
  for (const id of ['informe-caja', 'res-rendimiento', 'res-traduccion']) $(id).hidden = true;
  $('descargar-piezas').hidden = true;
  $('progreso').hidden = false; $('detener').hidden = false;
  // La pantalla no se apaga mientras se mide (se suspendería la prueba).
  let wake = null;
  try { wake = await navigator.wakeLock.request('screen'); } catch (e) { /* sin permiso o sin la función */ }
  // Con batería, muchos portátiles bajan la velocidad del procesador.
  power = '';
  try { power = (await navigator.getBattery()).charging ? 'enchufado' : 'con batería'; } catch (e) { /* no disponible */ }
  let hidden = document.hidden;
  const onHide = () => { if (document.hidden) hidden = true; };
  document.addEventListener('visibilitychange', onHide);

  const blocks = [], failed = [];
  for (const p of parts) {
    $('barra').style.width = '0%'; $('parcial').textContent = '';
    try { blocks.push(`##### ${p.name.toUpperCase()} #####\n${await p.run(signal)}`); }
    catch (e) {
      if (signal.aborted) { blocks.push(`##### ${p.name.toUpperCase()} #####\nDetenida antes de terminar.`); break; }
      console.error(p.id, e);
      failed.push(p.name);
      blocks.push(`##### ${p.name.toUpperCase()} #####\nNo se pudo medir: ${errorText(e)}`);
    }
  }
  closeEngines();
  document.removeEventListener('visibilitychange', onHide);
  if (wake) wake.release().catch(() => {});
  releaseLock();
  const stopped = signal.aborted;
  running = null;
  $('informe').value = header(hidden) + blocks.join('\n\n') + '\n=================================================';
  $('informe-caja').hidden = false;
  $('progreso').hidden = true; $('detener').hidden = true;
  for (const b of inputs) b.disabled = false;
  lockChoices(false); refresh();
  setStatus(stopped ? 'Detenido. El informe tiene lo que dio tiempo a medir.'
    : failed.length ? `Terminado, pero no se pudo medir: ${failed.join(', ')}. El informe explica el motivo.` : 'Terminado. El informe está al final de la página.');
}

let power = '';
function header(hidden) {
  const m = machine;
  const saved = savedThreads();
  return `===== Interpreter Pro · pruebas de este equipo =====
Fecha: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC
Dónde: ${window.chrome && window.chrome.webview ? 'programa para Windows' : 'navegador'}
Equipo: ${m.so}, ${m.navegador}, ${m.nucleos} procesadores lógicos, memoria ${m.memoria}${power ? `, ${power}` : ''}
Tarjeta gráfica útil (WebGPU): ${m.webgpu}${m.adaptador ? ' — ' + m.adaptador : ''}
Varios hilos por modelo: ${self.crossOriginIsolated ? 'sí' : 'no disponible'} · Ajuste de hilos guardado: ${saved ? threadsText(saved) : 'automático'}
${shared ? 'AVISO: durante la medición había otra pestaña de Interpreter Pro trabajando. El retraso y la carga no son fiables.\n' : ''}${hidden ? 'AVISO: la pestaña estuvo oculta durante la medición. El retraso y la carga pueden salir peor de lo real.\n' : ''}
`;
}

// ---------- Rendimiento ----------

let perf = null;
async function runPerfPart(signal) {
  perf = null;
  $('perf-veredicto').textContent = ''; $('perf-aplicar').hidden = true; $('perf-auto').hidden = true; $('perf-st').textContent = '';
  const body = $('perf-tabla').tBodies[0];
  body.innerHTML = '';
  $('res-rendimiento').hidden = false;
  const cells = (r) => [
    `${threadsText(r.threads)}${r.repeat ? ' (repetición)' : r.current ? ' (los actuales)' : ''}`, r.translate || 'no',
    ...(r.error ? [`no se pudo: ${r.error}`] : [n1(r.rtf.max, 2), secs(r.live.p50), secs(r.live.p90), secs(r.final.p50),
      r.tr ? (r.tr.n ? `${Math.round(r.tr.p50)} ms` : 'falló') : '—'])];
  const audio = await loadReferenceAudio('estandar');
  perf = await runPerf({
    audio, signal, onStep: progress,
    onRow: (r) => {
      const tr = body.insertRow();
      cells(r).forEach((t, i, all) => { const td = tr.insertCell(); td.textContent = t; if (i > 1) td.className = 'num'; if (r.error && i === 2) td.colSpan = 7 - all.length + 1; });
      r.tr_el = tr;
    },
  });
  showPerf();
  const line = (r) => {
    const c = cells(r);
    return r.error ? `  ${c[0]} · traduciendo con ${c[1]}: ${c[2]}`
      : `  ${c[0]}${r.translate ? ` · traduciendo con ${c[1]}` : ''}: carga inglés ${n1(r.rtf.en, 2)}, español ${n1(r.rtf.es, 2)} · texto en vivo ${c[3]} (p90 ${c[4]}) · frase definitiva ${c[5]} (p90 ${secs(r.final.p90)}) · retraso máximo ${secs(r.maxLag)} · preparación ${n1(r.loadS)} s`
        + (r.tr ? ` · traducción ${r.tr.n ? `${Math.round(r.tr.p50)} ms (p90 ${Math.round(r.tr.p90)} ms, ${r.tr.n} frases)` : 'sin resultado'}${r.tr.error ? `, error: ${r.tr.error}` : ''}` : '')
        + (r.incomplete ? ' · AVISO: no llegó al final del audio' : '');
  };
  return `${perfVerdict()}
Mismo audio en cada medición (44 s, al ritmo real). Variación propia del equipo entre dos medidas iguales: ${n1(perf.drift * 100, 0)} %.
${perf.rows.map(line).join('\n')}`;
}
function perfVerdict() {
  const p = perf;
  if (p.load == null) return 'El motor no llegó al final del audio con los ajustes actuales: el equipo no da abasto. Cierre otros programas y repita.';
  // Cuenta la más exigente de las dos: estas mediciones duran 44 s y no recogen lo que pasa en una llamada larga.
  const load = Math.max(p.load, long ? long.rtf.max : 0), lag = Math.max(long ? long.maxLag : 0, ...p.rows.filter((r) => r.current).map((r) => r.maxLag));
  const now = `Con los ajustes actuales, este equipo ${verdict(load, lag)} (carga ${n1(p.load, 2)}${long ? `; en la prueba de ${n1(long.seconds, 0)} s, ${n1(long.rtf.max, 2)} y hasta ${n1(long.maxLag, 1)} s de atraso` : ''}).`;
  if (p.best) return `${now} Con hilos ${threadsText(p.best.threads)} la carga baja a ${n1(p.best.rtf.max, 2)} (${n1(p.gain * 100, 0)} % menos).`;
  return `${now} ${p.options ? 'Ningún otro reparto de hilos lo mejora de forma clara: déjelo como está.' : 'Aquí no se pueden comparar otros repartos de hilos.'}`;
}
function showPerf() {
  $('perf-veredicto').textContent = perfVerdict();
  $('perf-aplicar').hidden = !perf.best;
  $('perf-auto').hidden = !savedThreads();
  if (perf.best) perf.best.tr_el.classList.add('mejor');
}
$('perf-aplicar').onclick = () => {
  const t = perf.best.threads, auto = { en: autoThreads('en'), es: autoThreads('es') };
  const done = saveKrokoThreads(t.en === auto.en && t.es === auto.es ? null : t);
  $('perf-st').textContent = done ? 'Guardado. Interpreter Pro lo usará la próxima vez que se abra.' : 'El navegador no permitió guardarlo.';
  $('perf-aplicar').hidden = done; $('perf-auto').hidden = !savedThreads();
};
$('perf-auto').onclick = () => { saveKrokoThreads(null); $('perf-auto').hidden = true; $('perf-st').textContent = 'Hecho. Interpreter Pro vuelve a elegir los hilos por su cuenta.'; };

// ---------- Traducción ----------

const SLOW_TR_MS = 3000; // por encima, la traducción llega tarde para una conversación
let results = [];
async function runMtPart(signal) {
  const picked = CANDIDATES.filter((c) => document.querySelector(`#cands input[value="${c.id}"]`).checked);
  if (!picked.length) throw new Error('no se eligió ningún traductor');
  results = [];
  $('mt-veredicto').textContent = ''; $('frases').innerHTML = '';
  const body = $('mt-tabla').tBodies[0];
  body.innerHTML = '';
  $('res-traduccion').hidden = false;
  const rows = new Map(picked.map((c) => {
    const tr = body.insertRow();
    tr.innerHTML = `<td><b>${esc(c.name)}</b></td>${'<td class="num"></td>'.repeat(7)}<td class="tenue">en espera</td>`;
    return [c.id, tr];
  }));
  const failed = [];
  for (const [k, c] of picked.entries()) {
    const tr = rows.get(c.id), td = tr.cells;
    const say = (t, f) => { td[8].textContent = t; progress(`Traducción, ${c.name}: ${t}`, (k + f) / picked.length); };
    try {
      const r = await runCandidate(c, { onProgress: say, signal });
      results.push(r); r.tr_el = tr;
      [n1(r.chrf), n1(r.chrfEnEs), n1(r.chrfEsEn), `${r.kept} de ${r.data}`, `${r.tu} de ${r.en}`, `${r.msMedian} ms`, `${r.msP90} ms`].forEach((t, i) => { td[i + 1].textContent = t; });
      td[8].textContent = `terminado (preparación ${n1(r.loadS)} s)`;
    } catch (e) {
      if (signal.aborted) { td[8].textContent = 'detenido'; throw e; }
      failed.push(`  ${c.name}: no se midió (${errorText(e)})`);
      td[8].textContent = `no se midió: ${errorText(e)}`;
    }
    showPhrases();
  }
  $('mt-veredicto').textContent = mtVerdict();
  const best = bestMt();
  if (best) best.tr_el.classList.add('mejor');
  const line = (r) => `  ${r.name}: precisión ${n1(r.chrf)} (EN → ES ${n1(r.chrfEnEs)}, ES → EN ${n1(r.chrfEsEn)}; en las 48 frases de antes ${n1(r.chrfOld)}) · datos ${r.kept} de ${r.data} · en «tú» ${r.tu} de ${r.en} · ${r.msMedian} ms por frase (p90 ${r.msP90}) · preparación ${n1(r.loadS)} s`;
  const phrase = (s, i) => `[${i + 1}] ${s.lang.toUpperCase()}: ${s.text}\n${results.map((r) => { const x = r.rows[i]; return `   ${r.name} (${n1(x.chrf, 0)}, ${x.ms} ms${x.lost.length ? `, FALTA ${x.lost.join(' y ')}` : ''}${x.tu ? ', TUTEA' : ''}): ${x.out}`; }).join('\n')}`;
  return `${mtVerdict()}
Precisión de 0 a 100 (chrF), más es mejor; ${MT_SENTENCES.length} frases.
${[...results.map(line), ...failed].join('\n')}
${results.length ? `\nFRASES TRADUCIDAS\n${MT_SENTENCES.map(phrase).join('\n')}` : ''}`;
}
// El más preciso entre los que traducen a tiempo en este equipo.
const bestMt = () => results.filter((r) => r.msMedian <= SLOW_TR_MS).sort((a, b) => b.chrf - a.chrf)[0];
function mtVerdict() {
  if (!results.length) return 'No se pudo medir ningún traductor.';
  const b = bestMt();
  if (!b) return 'Todos los traductores medidos tardan más de 3 s por frase en este equipo.';
  return `El más preciso en este equipo: ${b.name} (${n1(b.chrf)}; ${b.msMedian} ms por frase; conserva ${b.kept} de ${b.data} datos).`;
}
function showPhrases() {
  $('frases').innerHTML = `<table><thead><tr><th>#</th><th>Original</th><th>Referencia</th>${results.map((r) => `<th>${esc(r.name)}</th>`).join('')}</tr></thead><tbody>${
    MT_SENTENCES.map((s, i) => `<tr><td>${i + 1}</td><td>${s.lang.toUpperCase()} · ${esc(s.text)}</td><td class="tenue">${esc(s.ref)}</td>${
      results.map((r) => { const x = r.rows[i]; return `<td>${esc(x.out)}<br><small>${n1(x.chrf, 0)} · ${x.ms} ms${x.lost.length ? ` · <span class="bajo">falta ${esc(x.lost.join(' y '))}</span>` : ''}${x.tu ? ' · <span class="bajo">tutea</span>' : ''}</small></td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
}

async function showChrome() {
  const st = await chromeState();
  $('chrome-st').textContent = st.text;
  $('chrome-prep').disabled = st.ok || !('Translator' in self);
}
$('chrome-prep').onclick = () => {
  // Sin ningún await antes: Chrome exige que la descarga se pida dentro del clic.
  const p = prepareChrome((t) => { $('chrome-st').textContent = t; });
  $('chrome-prep').disabled = true;
  p.then(showChrome, (e) => { $('chrome-st').textContent = `No se pudo: ${e.message}`; $('chrome-prep').disabled = false; });
};

// ---------- Informe ----------

const day = () => new Date().toISOString().slice(0, 10);
const fileName = () => `InterpreterPro-pruebas-${day()}.txt`;
$('copiar').onclick = async () => {
  try { await navigator.clipboard.writeText($('informe').value); $('copiar').textContent = 'Copiado'; setTimeout(() => { $('copiar').textContent = 'Copiar el informe'; }, 1500); }
  catch (e) { $('informe').select(); }
};
$('descargar').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([$('informe').value], { type: 'text/plain' }));
  a.download = fileName();
  a.click();
};
mountReportMail($('correo'), () => ({ subject: `Interpreter Pro: informe de las pruebas (${day()})`, text: $('informe').value, file: fileName() }));

// ---------- Arranque ----------

(async function init() {
  const only = location.hash.slice(1).split(',').filter((x) => PARTS.some((p) => p.id === x));
  if (only.length) for (const b of boxes) b.checked = only.includes(b.value);
  for (const b of boxes) b.onchange = refresh;
  refresh();
  setStatus('Detectando el equipo…');
  machine = await machineInfo();
  $('equipo').textContent = `${machine.so} · ${machine.navegador} · ${machine.nucleos} procesadores lógicos · tarjeta gráfica: ${machine.webgpu === 'sí' ? machine.adaptador : 'sin WebGPU'}`;
  for (const c of CANDIDATES) {
    const l = document.createElement('label');
    l.className = 'cand';
    const usable = !(c.llm && machine.webgpu !== 'sí') && !(c.base === 'chrome' && !('Translator' in self));
    l.innerHTML = `<input type="checkbox" value="${c.id}" ${c.def && usable ? 'checked' : ''}><span>${esc(c.name)}<br><small>${esc(c.note)}</small></span>`;
    $('cands').append(l);
  }
  $('chrome-box').hidden = !('Translator' in self);
  showChrome();
  $('empezar').onclick = begin;
  $('detener').onclick = () => { if (running) { setStatus('Deteniendo…'); running.abort(new Error('detenida')); } };
  $('ocupado-seguir').onclick = () => { $('ocupado').hidden = true; shared = true; run(); };
  $('ocupado-cancelar').onclick = () => { $('ocupado').hidden = true; releaseLock(); refresh(); setStatus('Listo. Pulse «Empezar».'); };
  await initPrecision(machine, (ok) => { audioReady = ok; refresh(); });
}());
