// Página única de pruebas (prueba.html). Responde tres preguntas con el mismo audio y un solo botón:
//   Subtítulos (js/bench-run.js): ¿acierta las palabras y llegan a tiempo? Con el equipo en calma.
//   Uso real (js/bench-perf.js): lo mismo, traduciendo y con un vídeo abierto. La diferencia es lo que cuesta el equipo.
//   Traducción (js/mt-bench.js): ¿qué traductor acierta más con frases de llamadas?
//   Corrector (js/tinyasr.js, a prueba y sin marcar): lo mismo que uso real, corrigiendo cada turno. ¿Cabe en este equipo?
// Al final dice qué conviene hacer, qué cambió desde la vez anterior y da un resumen que cabe en el chat.
// prueba.html#traduccion (o #precision, #uso, separados por comas) abre la página con solo esas partes marcadas.

import { ui, dec } from './i18n.js';
import { machineInfo, initPrecision, runPrecision, lockChoices, loadReferenceAudio, setStatus, savedSettings, state } from './bench-run.js';
import { runReal, runCorrected, threadsText } from './bench-perf.js';
import { TinyCorrector } from './tinyasr.js';
import { stallText } from './bench-stalls.js';
import { callScore } from './bench-ref-tr.js';
import { lastRun, saveRun, packSegs, changes, keepUnfinished, takeUnfinished } from './bench-history.js';
import { CANDIDATES, runCandidate, closeEngines, chromeState, prepareChrome, appTranslator, chrf, clearlyBetter } from './mt-bench.js';
import { MT_SENTENCES } from './mt-bench-data.js';
import { savedThreads, saveKrokoThreads, autoThreads } from './kroko-models.js';
import { takeEngineLock } from './engine-lock.js';
import { mountReportMail } from './report-mail.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
const n1 = (x, d = 1) => (x == null ? '—' : dec(x.toFixed(d)));
const secs = (x, d = 1) => (x == null ? '—' : n1(x, d) + ' s');
const pct = (x) => (x == null ? '—' : n1(x * 100) + ' %');
const per100 = (rate) => Math.max(0, Math.round(100 - rate * 100));
const errorText = (e) => String((e && e.message) || e);
const LEVEL = { bien: ui('Bien'), justo: ui('Justo'), mal: ui('Mal') };

const PARTS = [
  { id: 'precision', name: ui('Subtítulos'), run: runCalm },
  { id: 'uso', name: ui('Uso real'), run: runUse },
  { id: 'corrector', name: ui('Corrector'), run: runFix },
  { id: 'traduccion', name: ui('Traducción'), run: runMt },
];
const ALIAS = { rendimiento: 'uso' };
const boxes = [...document.querySelectorAll('#partes input')];
const cardOf = (id) => document.querySelector(`.parte[data-parte="${id}"]`);
const chosen = () => PARTS.filter((p) => boxes.find((b) => b.value === p.id).checked);
const full = () => document.querySelector('input[name=prueba]:checked').value === 'exigente';

let machine = null, version = '', lock = null, shared = false, running = null, audioReady = false, power = '', hidden = false;
let res = {}; // { calm, use, fix, mt } de la prueba en curso

function refresh() {
  $('empezar').disabled = !!running || !machine || !chosen().length || (!audioReady && chosen().some((p) => p.id !== 'traduccion'));
  for (const b of boxes) cardOf(b.value).classList.toggle('fuera', !b.checked);
}
function progress(text, frac) { setStatus(text); if (frac != null) $('barra').style.width = `${Math.round(frac * 100)}%`; }

// Respuesta de una tarjeta. level: bien, justo, mal o '' (sin juicio).
function answer(id, { level = '', title, facts = [] }) {
  const card = cardOf(id);
  card.dataset.nivel = level;
  card.querySelector('.respuesta').innerHTML = `${level ? `<p class="estado">${LEVEL[level]}</p>` : ''}<p class="cifra">${esc(title)}</p><ul>${facts.filter(Boolean).map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`;
}
function clearAnswer(id) { const c = cardOf(id); delete c.dataset.nivel; c.classList.remove('ahora'); c.querySelector('.respuesta').innerHTML = ''; }

// ---------- Ejecución ----------

// Versión publicada ahora mismo.
const published = () => fetch('index.html', { cache: 'no-store', signal: AbortSignal.timeout(4000) }).then((r) => r.text()).then((t) => (t.match(/id="app-version">v([\d.]+)/) || ['', ''])[1]);

async function begin() {
  $('empezar').disabled = true; $('ocupado').hidden = true;
  // Una página que quedó abierta desde antes mediría con la versión anterior, y con sus fallos.
  const latest = await published().catch(() => '');
  if (version && latest && latest !== version) {
    try { sessionStorage.setItem('ip.pruebas.nueva', latest); } catch (e) { /* sin almacenamiento */ }
    location.reload();
    return;
  }
  // Otra pestaña de Interpreter Pro trabajando falsearía la medida (js/engine-lock.js).
  lock = await takeEngineLock(lock);
  shared = false;
  if (!lock.busy) { run(); return; }
  $('ocupado').hidden = false;
  refresh();
  setStatus(ui('Hay otra pestaña de Interpreter Pro trabajando.'));
}
function releaseLock() { if (lock) { lock.release(); lock = null; } }

async function run() {
  const parts = chosen();
  res = {};
  running = new AbortController();
  const { signal } = running;
  refresh();
  const inputs = [...boxes, ...document.querySelectorAll('#cands input, #modos input')];
  const usable = inputs.filter((b) => !b.disabled); // los traductores que no caben en este equipo siguen bloqueados
  for (const b of inputs) b.disabled = true;
  lockChoices(true);
  for (const p of PARTS) clearAnswer(p.id);
  for (const id of ['informe-caja', 'res-rendimiento', 'res-traduccion', 'consejos', 'cambios-caja']) $(id).hidden = true;
  $('progreso').hidden = false; $('detener').hidden = false; $('empezar').hidden = true;
  // La pantalla no se apaga mientras se mide (se suspendería la prueba).
  let wake = null;
  try { wake = await navigator.wakeLock.request('screen'); } catch (e) { /* sin permiso o sin la función */ }
  // Con batería, muchos portátiles bajan la velocidad del procesador.
  power = '';
  try { power = (await navigator.getBattery()).charging ? ui('enchufado') : ui('con batería'); } catch (e) { /* no disponible */ }
  hidden = document.hidden;
  const onHide = () => { if (document.hidden) hidden = true; };
  document.addEventListener('visibilitychange', onHide);

  const blocks = [], failed = [];
  // Si el navegador cierra la página (por falta de memoria, por ejemplo), al volver se sabe dónde fue y no se pierde lo medido.
  let now = '', done = '';
  const keep = () => keepUnfinished({ part: now, step: $('estado').textContent, text: done });
  const keeping = setInterval(keep, 2000), leave = () => { clearInterval(keeping); keepUnfinished(null); };
  window.addEventListener('pagehide', leave);
  for (const p of parts) {
    now = p.name;
    if (blocks.length) done = `${summary([], false, failed)}\n\n${blocks.join('\n\n')}\n`;
    keep();
    $('barra').style.width = '0%'; $('parcial').textContent = '';
    const head = `##### ${p.name.toUpperCase()} #####\n`;
    cardOf(p.id).classList.add('ahora');
    try { blocks.push(head + await p.run(signal)); }
    catch (e) {
      if (signal.aborted) { blocks.push(ui`${head}Detenida antes de terminar.`); break; }
      console.error(p.id, e);
      failed.push(p.name);
      answer(p.id, { title: ui('No se pudo medir'), facts: [errorText(e)] });
      blocks.push(ui`${head}No se pudo medir: ${errorText(e)}`);
    } finally { cardOf(p.id).classList.remove('ahora'); }
  }
  leave(); window.removeEventListener('pagehide', leave);
  closeEngines();
  document.removeEventListener('visibilitychange', onHide);
  if (wake) wake.release().catch(() => {});
  releaseLock();
  const stopped = signal.aborted;
  running = null;
  const diff = stopped ? [] : compareWithLast();
  const brief = summary(diff, stopped, failed);
  $('resumen').value = brief;
  $('informe').value = `${brief}\n\n${blocks.join('\n\n')}\n`;
  showAdvice(); showChanges(diff);
  $('informe-caja').hidden = false;
  $('progreso').hidden = true; $('detener').hidden = true; $('empezar').hidden = false;
  for (const b of usable) b.disabled = false;
  lockChoices(false); refresh();
  setStatus(stopped ? ui('Detenido. El resumen tiene lo que dio tiempo a medir.') : failed.length ? ui`Terminado. No se pudo medir: ${failed.join(', ')}.` : ui('Terminado.'));
}

// ---------- Subtítulos ----------

async function runCalm(signal) {
  const text = await runPrecision(signal);
  const r = res.calm = state.result, g = state.corrected, lc = state.lc;
  const best = g && g.wer && !g.slow ? g.wer.global.rate : r.wer ? r.wer.global.rate : null;
  const live = r.screenLat.p50;
  const level = best == null ? '' : best > 0.2 || live > 3 ? 'mal' : best > 0.1 || live > 2 ? 'justo' : 'bien';
  answer('precision', {
    level, title: best == null ? ui`Texto a los ${secs(live)}` : ui`Acierta ${per100(best)} de cada 100 palabras`,
    facts: [best != null && ui`El texto aparece a los ${secs(live)}`,
      r.detail && r.detail.critical && ui`Cifras y negaciones: ${r.detail.criticalOk} de ${r.detail.critical}`,
      lc && lc.words && ui`Live Captions: ${lc.wer ? ui`${per100(lc.wer.global.rate)} de cada 100, ` : ''}a los ${secs(lc.latency.p50)}`,
      best == null && ui('Pegue el texto correcto para medir la precisión')],
  });
  return text;
}

// ---------- Uso real ----------

// Lo que usa CaptionsView, por si la aplicación aún no se abrió en este navegador.
const LOOK = { fontSize: 24, lineHeight: 1.35, fontFamily: 'system-ui, sans-serif', textColor: '#ffffff', bgColor: '#101418', bgOpacity: 88, trScale: 78, bold: false, showLangTags: true, showTimes: false, lang: 'auto', trView: 'below' };

// Lo que comparten «Uso real» y «Corrector»: audio, traductor y escena. load: opciones de runReal y runCorrected.
async function realLoad(signal) {
  const saved = savedSettings();
  if (!state.audio) state.audio = state.audioName === 'referencia' ? await loadReferenceAudio() : state.ownAudio;
  const segments = state.refSegments();
  let translator = null, trError = '';
  progress(ui('Uso real: preparando la traducción…'), 0);
  try { translator = await appTranslator(saved, (t) => progress(ui`Uso real: traductor, ${t}`, 0)); } catch (e) { trError = errorText(e); }
  signal.throwIfAborted();
  // Con la corrección de la tarjeta gráfica la aplicación no se salta nada.
  const g = state.corrected, gpu = machine.webgpu === 'sí' && !(res.calm && g && (g.error || g.noGpu || g.slow));
  return { trError, gpu, load: {
    audio: state.audio, segments, translator, late: !gpu, signal, onStep: progress,
    stage: { video: $('escena-video'), captions: $('escena-texto') }, settings: { ...LOOK, ...saved, translate: !!translator, trView: 'below', langView: '' },
  } };
}
async function onStage(measure) {
  $('escena').hidden = false; $('parcial').hidden = true;
  try { return await measure(); } finally { $('escena').hidden = true; $('parcial').hidden = false; }
}

async function runUse(signal) {
  const { load, trError, gpu } = await realLoad(signal), { segments, translator } = load;
  const r = res.use = await onStage(() => runReal({ ...load, calm: res.calm || null, search: full() }));
  if (translator && state.audioName === 'referencia') {
    // Lo que leyó la persona, y lo que habría leído si los subtítulos no fallaran: dice cuál de los dos hay que mejorar.
    r.trScore = callScore(state.prueba, segments, r.tr.lines, chrf);
    const ideal = [];
    for (const s of segments) ideal.push({ lang: s.lang, text: await translator.translate(s) });
    r.trIdeal = callScore(state.prueba, segments, ideal, chrf);
  }
  if (r.rows.length) showRows(r);
  const lost = Math.round(r.missing * 100), known = !!(r.calm || r.vsCalm);
  answer('uso', {
    level: r.level, title: r.level === 'bien' ? ui('Aguanta una llamada') : r.level === 'justo' ? ui('Aguanta, pero va justo') : ui('No aguanta: se pierde texto'),
    facts: [known && (lost ? ui`En calma acierta ${lost} palabras más de cada 100` : ui('Acierta lo mismo que en calma')),
      r.skipped.total >= 1 && ui`Se saltó ${secs(r.skipped.total, 0)} de audio`,
      ui`Carga: ${Math.round(r.rtf.max * 100)} %${r.calm ? ui` (en calma, ${Math.round(r.calm.rtf.max * 100)} %)` : ''}`,
      r.videoLost > 0.1 && ui`El vídeo va a tirones: pierde ${Math.round(r.videoLost * 100)} de cada 100 imágenes`,
      r.tr && r.tr.n && ui`La traducción aparece a los ${secs(r.tr.p50)}`],
  });
  return useReport(r, trError, gpu);
}
function showRows(r) {
  const body = $('perf-tabla').tBodies[0];
  body.innerHTML = '';
  for (const x of r.rows) {
    const tr = body.insertRow();
    [`${threadsText(x.threads)}${x.repeat ? ui(' (repetición)') : x.current ? ui(' (el actual)') : ''}`, n1(x.rtf.max, 2), secs(x.skipped), secs(x.live.p50, 2), secs(x.live.p90, 2)]
      .forEach((t, i) => { const td = tr.insertCell(); td.textContent = t; if (i) td.className = 'num'; });
    if (x === r.best) tr.className = 'elegido';
  }
  $('res-rendimiento').hidden = false;
}
function useReport(r, trError, gpu) {
  const row = (x) => `  ${threadsText(x.threads)}${x.repeat ? ' (repetición)' : x.current ? ' (el actual)' : ''}: carga inglés ${n1(x.rtf.en, 2)}, español ${n1(x.rtf.es, 2)} · saltado ${secs(x.skipped)} · en vivo ${secs(x.live.p50, 2)} (p90 ${secs(x.live.p90, 2)}) · frase ${secs(x.final.p50, 2)} · retraso máximo ${secs(x.maxLag)}${x.incomplete ? ' · no llegó al final' : ''}`;
  return `Todo a la vez: subtítulos dibujados, ${r.translator ? `traducción con ${r.translator}` : `sin traducción (${trError || 'no disponible'})`} y vídeo VP9 1280 × 720${r.videoError ? ` (NO se reprodujo: ${r.videoError})` : ''}, ${n1(r.seconds, 0)} s.
  Hilos: ${threadsText(r.threads)} · Salta lo atrasado como la aplicación: ${gpu ? 'no (con tarjeta gráfica no se salta nada)' : 'sí'}
  Carga: inglés ${n1(r.rtf.en, 2)}, español ${n1(r.rtf.es, 2)}${r.calm ? ` · en calma: inglés ${n1(r.calm.rtf.en, 2)}, español ${n1(r.calm.rtf.es, 2)}` : ''}
  Audio saltado: ${secs(r.skipped.total)} (modelo inglés ${secs(r.skipped.en)}, español ${secs(r.skipped.es)})
${r.vsCalm ? `  Respecto a la medición en calma: faltan ${r.vsCalm.lost} de ${r.vsCalm.words} palabras y cambian ${r.vsCalm.changed}\n` : ''}${r.detail ? `  Error: ${pct(r.detail.rate)}${r.calm && r.calm.detail ? ` (en calma, ${pct(r.calm.detail.rate)})` : ''} · faltan ${r.detail.lost}, cambiadas ${r.detail.changed}, de más ${r.detail.extra} · cifras y negaciones ${r.detail.criticalOk} de ${r.detail.critical}\n` : ''}  Texto en vivo: ${secs(r.engineLat.p50, 2)} (p90 ${secs(r.engineLat.p90, 2)}) · en pantalla ${secs(r.screenLat.p50, 2)} · frase definitiva ${secs(r.finalLat.p50, 2)} (p90 ${secs(r.finalLat.p90, 2)})
${r.tr ? `  Traducción en pantalla: ${secs(r.tr.p50, 2)} (p90 ${secs(r.tr.p90, 2)}) después de la frase; traducir tarda ${secs(r.tr.ms / 1000, 2)}${r.tr.error ? `; error: ${r.tr.error}` : ''}\n` : ''}${r.trScore != null ? `  Precisión de la traducción de la llamada: ${n1(r.trScore)}; con los subtítulos perfectos sería ${n1(r.trIdeal)} (0 a 100)\n` : ''}  Vídeo: ${r.videoLost == null ? 'sin dato' : `${pct(r.videoLost)} de fotogramas perdidos`} · página parada como mucho ${secs(r.froze / 1000, 2)} · procesador del equipo alto o al límite ${n1(r.cpuHigh * 100, 0)} % del tiempo
${stallText(r.stalls)}
${r.rows.length ? `\nREPARTOS DE HILOS, con el vídeo y la traducción (44 s cada uno)\n${r.rows.map(row).join('\n')}\n  Variación propia entre las dos medidas iguales: ${n1(r.search ? r.search.drift * 100 : null, 0)} %\n` : ''}
TEXTO CON EL EQUIPO OCUPADO
${r.lines.map((l) => `  [${(l.lang || '?').toUpperCase()}] ${l.text}`).join('\n')}${r.tr && r.tr.lines.length ? `\nTRADUCCIÓN\n${r.tr.lines.map((l) => `  ${l.text}`).join('\n')}` : ''}`;
}

// ---------- Corrector ----------

const corrections = (f) => ui`${f.applied} de ${f.turns}`;
async function runFix(signal) {
  progress(ui('Corrector: descargando y preparando…'), 0);
  const corrector = await TinyCorrector.load((f) => progress(ui('Corrector: descargando y preparando…'), Math.min(1, f)), signal);
  let r;
  try {
    const { load } = await realLoad(signal);
    // Sin la medición de «Uso real» no se sabría cuánto cuesta el corrector.
    const use = res.use || await onStage(() => runReal({ ...load, calm: null }));
    signal.throwIfAborted();
    r = res.fix = await onStage(() => runCorrected({ ...load, use, corrector }));
  } finally { corrector.close(); }
  r.loadMs = corrector.loadMs;
  const f = r.fix, u = r.use, a = f.before.detail, b = r.detail, more = r.skipped.total - u.skipped.total;
  answer('corrector', {
    level: r.level, title: r.level === 'bien' ? ui('Cabe en este equipo') : r.level === 'justo' ? ui('Cabe, pero va justo') : ui('No cabe en este equipo'),
    facts: [a && b && ui`Errores: de ${pct(a.rate)} a ${pct(b.rate)}`,
      ui`Turnos corregidos: ${corrections(f)}`,
      f.applied && ui`Corrige a los ${secs(f.delay.p50)} de acabar el turno`,
      ui`Carga del corrector: ${Math.round(f.load * 100)} %`,
      more >= 1 && ui`Por su culpa se saltó ${secs(more, 0)} de audio`,
      r.videoLost != null && u.videoLost != null && r.videoLost - u.videoLost > 0.05 && ui`El vídeo pierde ${Math.round(r.videoLost * 100)} de cada 100 imágenes (sin él, ${Math.round(u.videoLost * 100)})`],
  });
  return fixReport(r);
}
function fixReport(r) {
  const f = r.fix, u = r.use, a = f.before.detail, b = r.detail;
  const row = (name, x) => `  ${name}: carga inglés ${n1(x.rtf.en, 2)}, español ${n1(x.rtf.es, 2)} · saltado ${secs(x.skipped.total)} · atraso máximo ${secs(x.maxLag)} · en vivo ${secs(x.engineLat.p50, 2)} (p90 ${secs(x.engineLat.p90, 2)}) · frase ${secs(x.finalLat.p50, 2)} (p90 ${secs(x.finalLat.p90, 2)}) · vídeo ${x.videoLost == null ? 'sin dato' : `${pct(x.videoLost)} de fotogramas perdidos`} · procesador alto o al límite ${n1(x.cpuHigh * 100, 0)} % del tiempo`;
  const err = (name, d) => `  ${name}: error ${pct(d.rate)} · faltan ${d.lost}, cambiadas ${d.changed}, de más ${d.extra} · cifras y negaciones ${d.criticalOk} de ${d.critical}\n`;
  const text = (lines) => lines.map((l) => `  [${(l.lang || '?').toUpperCase()}] ${l.text}`).join('\n');
  return `A prueba: TinyASR corrige cada turno cuando termina, con el procesador. La aplicación todavía no lo usa. ${n1(r.seconds, 0)} s de audio.
${row('Sin corrector', u)}
${row('Con corrector', r)}
  Corrector: carga ${n1(f.load, 2)} · tarda ${n1(f.factor, 2)} s por segundo de audio · turno más lento ${secs(f.slowest / 1000)} · memoria ${n1(f.memory / 1e6, 0)} MB · preparación ${secs(r.loadMs / 1000)}
  Turnos: ${f.turns}; corregidos ${f.applied}, rechazados ${f.rejected}, sin tiempo ${f.dropped}, con fallo ${f.failed}${f.error ? ` (${f.error})` : ''}
  El texto corregido aparece ${secs(f.delay.p50)} después de acabar el turno (p90 ${secs(f.delay.p90)}, máximo ${secs(f.delay.max)})
${a && b ? err('Antes de corregir', a) + err('Corregido', b) : ''}${stallText(r.stalls)}

TEXTO ANTES DE CORREGIR
${text(f.before.lines)}

TEXTO CORREGIDO
${text(r.lines)}`;
}

// ---------- Traducción ----------

const SLOW_TR_MS = 3000; // por encima, la traducción llega tarde para una conversación
// Un dato perdido (una dosis, un teléfono) pesa más que una frase algo menos parecida a la referencia.
const worth = (r) => r.chrf - 1.5 * (r.data - r.kept);
async function runMt(signal) {
  const picked = CANDIDATES.filter((c) => document.querySelector(`#cands input[value="${c.id}"]`).checked);
  if (!picked.length) throw new Error(ui('no se eligió ningún traductor'));
  const results = [], failed = [];
  $('frases').innerHTML = '';
  const body = $('mt-tabla').tBodies[0];
  body.innerHTML = '';
  $('res-traduccion').hidden = false;
  const rows = new Map(picked.map((c) => {
    const tr = body.insertRow();
    tr.innerHTML = `<td><b>${esc(c.name)}</b></td>${'<td class="num"></td>'.repeat(6)}<td class="tenue">${ui('en espera')}</td>`;
    return [c.id, tr];
  }));
  for (const [k, c] of picked.entries()) {
    const tr = rows.get(c.id), td = tr.cells;
    const say = (t, f) => { td[7].textContent = t; progress(ui`Traducción, ${c.name}: ${t}`, (k + f) / picked.length); };
    try {
      const r = await runCandidate(c, { onProgress: say, signal });
      results.push(r); r.tr_el = tr;
      [n1(r.chrf), n1(r.chrfEnEs), n1(r.chrfEsEn), ui`${r.kept} de ${r.data}`, ui`${r.tu} de ${r.en}`, `${r.msMedian} ms`].forEach((t, i) => { td[i + 1].textContent = t; });
      td[7].textContent = 'terminado';
    } catch (e) {
      if (signal.aborted) { td[7].textContent = 'detenido'; throw e; }
      failed.push(`  ${c.name}: no se midió (${errorText(e)})`);
      td[7].textContent = ui`no se midió: ${errorText(e)}`;
    }
  }
  const best = results.filter((r) => r.msMedian <= SLOW_TR_MS).sort((a, b) => worth(b) - worth(a))[0] || null;
  const tie = best ? results.filter((r) => r !== best && r.msMedian <= SLOW_TR_MS && r.kept === best.kept && !clearlyBetter(best, r)) : [];
  res.mt = { results, best, tie };
  if (best) best.tr_el.classList.add('elegido');
  showPhrases(results);
  if (!results.length) throw new Error(failed.map((x) => x.trim()).join('; '));
  answer('traduccion', best ? {
    level: best.kept < best.data - 2 || best.tu > best.en / 4 ? 'justo' : 'bien', title: best.name,
    facts: [ui`Conserva ${best.kept} de ${best.data} datos (dosis, fechas, teléfonos)`, ui`Tarda ${secs(best.msMedian / 1000, best.msMedian < 100 ? 2 : 1)} por frase`,
      best.tu ? ui`Tutea en ${best.tu} de ${best.en} frases` : ui('Trata siempre de usted'), tie.length && ui`Casi igual: ${tie.map((r) => r.name).join(', ')}`],
  } : { level: 'mal', title: ui('Todos tardan más de 3 s') });
  const line = (r) => `  ${r.name}: precisión ${n1(r.chrf)} (EN → ES ${n1(r.chrfEnEs)}, ES → EN ${n1(r.chrfEsEn)}) · datos ${r.kept} de ${r.data} · en «tú» ${r.tu} de ${r.en} · ${r.msMedian} ms por frase (p90 ${r.msP90}) · preparación ${n1(r.loadS)} s`;
  const phrase = (s, i) => `[${i + 1}] ${s.lang.toUpperCase()}: ${s.text}\n${results.map((r) => { const x = r.rows[i]; return `   ${r.name} (${n1(x.chrf, 0)}, ${x.ms} ms${x.lost.length ? `, FALTA ${x.lost.join(' y ')}` : ''}${x.tu ? ', TUTEA' : ''}): ${x.out}`; }).join('\n')}`;
  // Primero lo que hay que arreglar: las frases con peor resultado del mejor traductor.
  const order = best ? MT_SENTENCES.map((_, i) => i).sort((a, b) => (best.rows[b].lost.length - best.rows[a].lost.length) || best.rows[a].chrf - best.rows[b].chrf) : MT_SENTENCES.map((_, i) => i);
  return `Precisión de 0 a 100 (chrF), más es mejor; ${MT_SENTENCES.length} frases.
${[...results.map(line), ...failed].join('\n')}

FRASES TRADUCIDAS, de peor a mejor
${order.map((i) => phrase(MT_SENTENCES[i], i)).join('\n')}`;
}
function showPhrases(results) {
  $('frases').innerHTML = `<table><thead><tr><th>#</th><th>${ui('Original')}</th><th>${ui('Referencia')}</th>${results.map((r) => `<th>${esc(r.name)}</th>`).join('')}</tr></thead><tbody>${
    MT_SENTENCES.map((s, i) => `<tr><td>${i + 1}</td><td>${s.lang.toUpperCase()} · ${esc(s.text)}</td><td class="tenue">${esc(s.ref)}</td>${
      results.map((r) => { const x = r.rows[i]; return `<td>${esc(x.out)}<br><small>${n1(x.chrf, 0)} · ${x.ms} ms${x.lost.length ? ` · <span class="bajo">${ui('falta')} ${esc(x.lost.join(ui(' y ')))}</span>` : ''}${x.tu ? ` · <span class="bajo">${ui('tutea')}</span>` : ''}</small></td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
}

async function showChrome() {
  const st = await chromeState();
  $('chrome-st').textContent = st.text;
  $('chrome-prep').disabled = st.ok || !('Translator' in self);
  // Si solo falta descargarlo, el botón queda a la vista.
  if (!st.ok && st.st && Object.values(st.st).includes('downloadable')) $('op-traduccion').open = true;
}
$('chrome-prep').onclick = () => {
  // Sin ningún await antes: Chrome exige que la descarga se pida dentro del clic.
  const p = prepareChrome((t) => { $('chrome-st').textContent = t; });
  $('chrome-prep').disabled = true;
  p.then(showChrome, (e) => { $('chrome-st').textContent = ui`No se pudo: ${e.message}`; $('chrome-prep').disabled = false; });
};

// ---------- Qué hacer, cambios y resumen ----------

function advice() {
  const out = [], { use, calm, mt } = res;
  if (use && use.best) out.push(ui`Cambie el reparto del trabajo entre los modelos: ${use.best.skipped < use.search.skipped - 0.5 ? ui`se salta ${secs(use.best.skipped)} de audio en lugar de ${secs(use.search.skipped)}` : ui`la carga baja un ${n1(use.search.gain * 100, 0)} %`}. Es el botón de abajo.`);
  if (power === ui('con batería')) out.push(ui('Enchufe el equipo y repita: con batería, el procesador puede ir más lento.'));
  if (use && use.level !== 'bien') {
    if (use.calm && use.calm.rtf.max < 0.7) out.push(ui`Mientras interpreta, baje la calidad del vídeo o ciérrelo. Sin él ni la traducción, la carga es del ${Math.round(use.calm.rtf.max * 100)} % en lugar del ${Math.round(use.rtf.max * 100)} %.`);
    if (!use.best && !use.rows.length && use.searchable) out.push(ui('Haga la prueba completa: busca si hay un ajuste más rápido para este equipo.'));
  }
  if (calm && calm.stalls.stalls.length) out.push(ui('El equipo se atrasó incluso en calma: cierre otros programas y repita.'));
  if (use && use.trScore != null && use.trIdeal - use.trScore > 8) out.push(ui('Lo que más daña la traducción son los errores de los subtítulos, no el traductor.'));
  if (mt && mt.best && use && use.translator && !mt.best.name.includes(use.translator.replace(/^Traductor de | Translations$/g, ''))) out.push(ui`El traductor más preciso aquí es ${mt.best.name}. Se elige en Ajustes › Traducción.`);
  if (hidden) out.push(ui('Repita con la pestaña a la vista: estuvo oculta y el navegador la frena.'));
  return out;
}
function showAdvice() {
  const list = advice(), use = res.use;
  $('consejos').querySelector('ul').innerHTML = list.map((t) => `<li>${esc(t)}</li>`).join('');
  $('perf-aplicar').hidden = !(use && use.best); $('perf-auto').hidden = !savedThreads(); $('perf-st').textContent = '';
  $('consejos').hidden = !list.length && $('perf-auto').hidden;
}
$('perf-aplicar').onclick = () => {
  const t = res.use.best.threads, auto = { en: autoThreads('en'), es: autoThreads('es') };
  const done = saveKrokoThreads(t.en === auto.en && t.es === auto.es ? null : t);
  $('perf-st').textContent = done ? ui('Guardado. Se usará la próxima vez que abra Interpreter Pro.') : ui('El navegador no permitió guardarlo.');
  $('perf-aplicar').hidden = done; $('perf-auto').hidden = !savedThreads();
};
$('perf-auto').onclick = () => { saveKrokoThreads(null); $('perf-auto').hidden = true; $('perf-st').textContent = ui('Hecho. Vuelve el ajuste automático.'); };

const day = () => new Date().toISOString().slice(0, 10);
const dmy = (d) => d.split('-').reverse().join('-');
// Compara con la última medición del mismo audio en este equipo y guarda la de ahora. Una medición poco fiable no se guarda.
function compareWithLast() {
  const { calm, use } = res;
  if (!calm && !use) return [];
  const mix = state.mix || {};
  const id = `${state.audioName === 'referencia' ? state.prueba : `${state.audioName}·${(calm || use).seconds}`}${mix.music ? `·${mix.music}` : ''}${mix.clean ? '·limpio' : ''}`;
  const now = {
    date: day(), version,
    calm: calm && calm.detail ? { segs: packSegs(calm.detail.segs), live: calm.engineLat.p50, load: calm.rtf.max } : null,
    real: use ? { skipped: use.skipped.total, load: use.rtf.max } : null,
  };
  const prev = lastRun(id);
  if (!hidden && !shared) saveRun(id, now);
  const list = changes(prev, now);
  if (list.length) list.from = `${prev.version || ui('versión desconocida')}, ${dmy(prev.date)}`;
  return list;
}
function showChanges(list) {
  $('cambios').innerHTML = list.map((c) => `<li><span class="${c.verdict}">${{ mejor: ui('▲ Mejor'), peor: ui('▼ Peor'), igual: ui('= Igual') }[c.verdict]}</span> · ${esc(c.text)}</li>`).join('');
  $('cambios-caja').hidden = !list.length;
}

// Todo lo necesario para decidir qué mejorar, en menos de 2000 caracteres: cabe entero en un mensaje del chat.
function summary(diff, stopped, failed) {
  const m = machine, { calm: r, use: u, mt } = res, g = state.corrected, lc = state.lc, out = [];
  out.push(ui`INTERPRETER PRO ${version} · PRUEBA ${full() ? 'COMPLETA' : 'RÁPIDA'} · ${dmy(day())}${window.chrome && window.chrome.webview ? ui(' · programa para Windows') : ''}`);
  out.push(ui`${m.so}, ${m.navegador}, ${m.nucleos} procesadores, ${m.memoria}${power ? `, ${power}` : ''}, tarjeta gráfica: ${m.webgpu === 'sí' ? m.adaptador : 'no'}${state.audioName !== 'referencia' ? ui`, audio propio (${state.audioName})` : ''}`);
  if (m.ligero) out.push(ui('NOTA: en este celular la aplicación usa Moonshine; esta prueba mide Kroko, el modelo del ordenador.'));
  if (r) {
    out.push(ui`SUBTÍTULOS (en calma): ${r.detail ? ui`error ${pct(r.detail.rate)}${r.detail.margin == null ? '' : ` ±${n1(r.detail.margin * 100)}`} (inglés ${pct(r.wer.en.rate)}, español ${pct(r.wer.es.rate)}); faltan ${r.detail.lost}, cambiadas ${r.detail.changed}, de más ${r.detail.extra}; cifras y negaciones ${r.detail.criticalOk}/${r.detail.critical}` : ui('sin texto correcto')}. En vivo ${secs(r.engineLat.p50, 2)} (p90 ${secs(r.engineLat.p90, 2)}), en pantalla ${secs(r.screenLat.p50, 2)}, frase ${secs(r.finalLat.p50, 2)}. Carga ${n1(r.rtf.en, 2)}/${n1(r.rtf.es, 2)}, hilos ${r.threads.en}+${r.threads.es}, atraso máximo ${secs(r.maxLag)}.`);
    if (g && g.wer) out.push(ui`CON WHISPER: error ${pct(g.wer.global.rate)}, ${secs(g.phraseMsP50 / 1000, 2)} por frase${g.slow ? ui(' (demasiado lento: la aplicación no lo usa)') : ''}.`);
    if (lc && lc.words) out.push(ui`LIVE CAPTIONS: ${lc.wer ? ui`error ${pct(lc.wer.global.rate)}, ` : ''}en vivo ${secs(lc.latency.p50, 2)}.`);
  }
  if (u) {
    out.push(ui`USO REAL (vídeo y ${u.translator || ui('sin traducción')}): ${LEVEL[u.level].toLowerCase()}. Carga ${n1(u.rtf.en, 2)}/${n1(u.rtf.es, 2)}, hilos ${u.threads.en}+${u.threads.es}, saltado ${secs(u.skipped.total)}${u.vsCalm ? ui`, faltan ${u.vsCalm.lost} de ${u.vsCalm.words} palabras de la calma` : ''}${u.detail ? ui`, error ${pct(u.detail.rate)}` : ''}. En vivo ${secs(u.engineLat.p50, 2)} (p90 ${secs(u.engineLat.p90, 2)}), traducción ${u.tr ? secs(u.tr.p50, 2) : '—'}. Vídeo: ${u.videoLost == null ? ui('sin dato') : ui`${pct(u.videoLost)} de fotogramas perdidos`}. Procesador alto ${n1(u.cpuHigh * 100, 0)} % del tiempo.`);
    if (u.trScore != null) out.push(ui`Traducción de la llamada ${n1(u.trScore)}; con subtítulos perfectos, ${n1(u.trIdeal)}.`);
    if (u.rows.length) out.push(ui`Hilos con carga (carga, saltado): ${u.rows.map((x) => `${x.threads.en}+${x.threads.es} ${n1(x.rtf.max, 2)}, ${secs(x.skipped)}`).join(' · ')}.${u.best ? ui` Mejor: ${u.best.threads.en}+${u.best.threads.es}.` : ui(' Ninguno mejora claramente.')}`);
  }
  if (res.fix) {
    const x = res.fix, f = x.fix, o = x.use, a = f.before.detail;
    out.push(ui`CORRECTOR A PRUEBA (TinyASR): ${LEVEL[x.level].toLowerCase()}. ${a && x.detail ? ui`Error de ${pct(a.rate)} a ${pct(x.detail.rate)}. ` : ''}Turnos corregidos ${corrections(f)}, sin tiempo ${f.dropped}. Carga del corrector ${n1(f.load, 2)}; modelos ${n1(x.rtf.en, 2)}/${n1(x.rtf.es, 2)} (sin él ${n1(o.rtf.en, 2)}/${n1(o.rtf.es, 2)}). Corrige a los ${secs(f.delay.p50)} (p90 ${secs(f.delay.p90)}). Saltado ${secs(x.skipped.total)} (sin él ${secs(o.skipped.total)}), atraso máximo ${secs(x.maxLag)} (${secs(o.maxLag)}). Vídeo perdido ${pct(x.videoLost)} (${pct(o.videoLost)}).`);
  }
  if (mt) out.push(`TRADUCCIÓN: ${mt.results.map((x) => ui`${x.name} ${n1(x.chrf)}, datos ${x.kept}/${x.data}, tutea ${x.tu}, ${x.msMedian} ms`).join(' · ')}.`);
  if (diff.length) out.push(ui`FRENTE A LA VEZ ANTERIOR (${diff.from}): ${diff.map((c) => `${c.verdict}: ${c.text}`).join(' · ')}.`);
  if (shared) out.push(ui('AVISO: había otra pestaña de Interpreter Pro trabajando; la carga y el retraso no son fiables.'));
  if (hidden) out.push(ui('AVISO: la pestaña estuvo oculta; la carga y el retraso salen peor.'));
  if (failed.length) out.push(ui`NO SE PUDO MEDIR: ${failed.join(', ')}.`);
  if (stopped) out.push(ui('Detenida antes de terminar.'));
  return out.join('\n');
}

const fileName = () => ui`InterpreterPro-pruebas-${day()}.txt`;
$('copiar').onclick = async () => {
  try { await navigator.clipboard.writeText($('resumen').value); $('copiar').textContent = ui('Copiado'); setTimeout(() => { $('copiar').textContent = ui('Copiar el resumen'); }, 1500); }
  catch (e) { $('resumen').closest('details').open = true; $('resumen').select(); }
};
$('descargar').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([$('informe').value], { type: 'text/plain' }));
  a.download = fileName();
  a.click();
};
mountReportMail($('correo'), () => ({ subject: ui`Interpreter Pro: resultado de las pruebas (${day()})`, text: $('informe').value, file: fileName() }));

// La página se cerró sola a mitad de la prueba anterior.
function showUnfinished() {
  const u = takeUnfinished();
  if (!u || running) return;
  const what = ui`La prueba anterior se cerró sola durante «${u.part}»${u.step ? ` (${u.step})` : ''}.`;
  setStatus(ui`${what} ${u.text ? ui('Lo medido hasta ese momento está abajo.') : ui('No dio tiempo a medir nada.')} Lo más probable es que el navegador se quedara sin memoria: cierre otras pestañas y aplicaciones, y marque una sola parte cada vez.`);
  const text = `${u.text ? `${u.text}\n` : ui`INTERPRETER PRO ${version}\n${machine.so}, ${machine.navegador}, ${machine.memoria}\n`}AVISO: ${what}`;
  $('resumen').value = u.text ? `${u.text.split('\n\n')[0]}\nAVISO: ${what}` : text;
  $('informe').value = text;
  $('informe-caja').hidden = false;
}

// ---------- Arranque ----------

(async function init() {
  const only = location.hash.slice(1).split(',').map((x) => ALIAS[x] || x).filter((x) => PARTS.some((p) => p.id === x));
  if (only.length) for (const b of boxes) b.checked = only.includes(b.value);
  for (const b of boxes) b.onchange = refresh;
  refresh();
  setStatus(ui('Detectando el equipo…'));
  machine = await machineInfo();
  version = await published().catch(() => '');
  $('equipo').textContent = `${version ? ui`Versión ${version} · ` : ''}${machine.so} · ${machine.navegador} · ${ui`${machine.nucleos} procesadores`} · ${machine.webgpu === 'sí' ? ui`tarjeta gráfica ${machine.adaptador}` : ui('sin tarjeta gráfica útil')}`;
  for (const c of CANDIDATES) {
    const l = document.createElement('label');
    l.className = 'cand';
    const usable = !(c.llm && machine.webgpu !== 'sí') && !(c.base === 'chrome' && !('Translator' in self));
    l.innerHTML = `<input type="checkbox" value="${c.id}" ${c.def && usable ? 'checked' : ''} ${usable ? '' : 'disabled'}><span>${esc(c.name)}<br><small>${usable ? esc(c.note) : ui`No disponible en ${machine.movil ? ui('un celular') : ui('este equipo')}`}</small></span>`;
    $('cands').append(l);
  }
  $('chrome-box').hidden = !('Translator' in self);
  showChrome();
  $('empezar').onclick = begin;
  $('detener').onclick = () => { if (running) { setStatus(ui('Deteniendo…')); running.abort(new Error('detenida')); } };
  $('ocupado-seguir').onclick = () => { $('ocupado').hidden = true; shared = true; run(); };
  $('ocupado-cancelar').onclick = () => { $('ocupado').hidden = true; releaseLock(); refresh(); setStatus(ui('Listo.')); };
  $('descarga').textContent = ui`La primera vez descarga unos ${machine.webgpu === 'sí' ? '5 GB' : '275 MB'}.`;
  $('movil').hidden = !machine.ligero;
  await initPrecision(machine, (ok) => { audioReady = ok; refresh(); });
  try {
    const fresh = sessionStorage.getItem('ip.pruebas.nueva');
    sessionStorage.removeItem('ip.pruebas.nueva');
    if (fresh) setStatus(ui`Página actualizada a la versión ${fresh}. Pulse «Empezar».`);
  } catch (e) { /* sin almacenamiento */ }
  showUnfinished();
}());
