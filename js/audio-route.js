// Ruta del audio (v1.4.3): qué se eligió en Ajustes, cuáles son las salidas y micrófonos predeterminados de Windows,
// dónde está sonando el audio ahora y qué oye Live Captions. Sirve para el informe de la prueba de precisión y para
// Información técnica, y para explicar por qué Live Captions no oye una llamada.
//
// Live Captions solo escucha la salida predeterminada de Windows (y, si se lo pide, el micrófono predeterminado). Si
// la llamada suena en otra salida (por ejemplo, la aplicación de llamadas envía el sonido a unos auriculares que no
// son la salida predeterminada), Live Captions no la oye. Con el programa para Windows 0.8 o posterior se conoce el
// volumen de cada salida en ese momento; en el navegador solo se conocen los nombres.

import { ui } from './i18n.js';
import { deviceName, loopbackRank, DISPLAY } from './audio.js';
import { isNative, NATIVE } from './native-audio.js';

const SOURCES = { mic: ui('Micrófono'), system: ui('Sonido del equipo'), both: ui('Micrófono y sonido del equipo') };
const LC_MODES = { 0: ui('nada'), 1: ui('el sonido del equipo (salida predeterminada)'), 2: ui('el micrófono predeterminado'), 3: ui('el sonido del equipo y el micrófono predeterminado') };
// Volumen a partir del cual se considera que algo suena (pico de 0 a 1) y por debajo del cual, que está en silencio.
const SOUND = 0.02, QUIET = 0.005;

// Pico de 0 a 1 mostrado como porcentaje de la escala completa (100 % = al máximo, sin margen).
const level = (x) => `${Math.round(x * 100)} %`;
const tags = (d) => [d.def && 'predeterminada', d.com && 'comunicaciones'].filter(Boolean).join(', ');

// settings: ajustes de la aplicación; bridge: LcBridge (o null); ms: tiempo para medir el volumen de cada salida.
// Devuelve { lines, warnings, info } (info = respuesta del programa, o null en el navegador).
export async function audioRoute({ settings, bridge, ms = 1500 }) {
  const lines = [], warnings = [];
  let devs = [], names = [];
  try { devs = await navigator.mediaDevices.enumerateDevices(); } catch (e) { /* sin permiso */ }
  const mics = devs.filter((d) => d.kind === 'audioinput');
  const info = bridge && bridge.info && bridge.info.audioInfo ? await bridge.audioInfo(ms) : null;
  const s = settings || {};
  lines.push(ui`Qué escuchar (Ajustes): ${SOURCES[s.source || 'mic'] || s.source}`);
  const src = s.source || 'mic';
  if (src !== 'system') {
    const m = s.micDeviceId && mics.find((d) => d.deviceId === s.micDeviceId);
    lines.push(ui`Micrófono elegido: ${m ? ui`«${deviceName(m.label) || ui('sin nombre')}»` : ui('el predeterminado de Windows')}`);
  }
  if (src !== 'mic') {
    const id = s.sysDeviceId || '';
    const outName = (endpoint) => { const o = info && info.outputs.find((d) => d.id === endpoint); return o ? ui`«${o.name}»` : ui('una salida concreta'); };
    const input = mics.find((d) => d.deviceId === id);
    lines.push(ui`Sonido del equipo elegido: ${!id ? ui('automático (en el programa, la salida predeterminada de Windows; en el navegador, un cable virtual o compartir pantalla)')
      : id === NATIVE ? ui('la salida predeterminada de Windows (programa)')
        : isNative(id) ? ui`${outName(id.slice(NATIVE.length + 1))} (programa)`
          : id === DISPLAY ? ui('compartir pantalla')
            : input ? ui`la entrada «${deviceName(input.label)}»` : ui('una entrada que ya no está conectada')}`);
  }
  if (info) {
    lines.push(ui('Salidas de Windows (pico de volumen durante la comprobación; 0 % = en silencio, 100 % = al máximo):'));
    for (const d of info.outputs) lines.push(`  · ${d.name}${tags(d) ? ` [${tags(d)}]` : ''}: ${level(d.peak)}`);
    lines.push(ui('Micrófonos y entradas de Windows:'));
    for (const d of info.inputs) lines.push(`  · ${d.name}${tags(d) ? ` [${tags(d)}]` : ''}`);
    const out = info.outputs.find((d) => d.def), mic = info.inputs.find((d) => d.def);
    const mode = info.lcMode;
    lines.push(ui`Live Captions oye: ${mode == null ? ui('su ajuste de siempre (no guardado; normalmente el sonido del equipo)') : LC_MODES[mode] || ui`modo ${mode}`}`
      + `${out ? ui` · salida predeterminada «${out.name}»` : ''}${mode === 2 || mode === 3 ? (mic ? ui` · micrófono predeterminado «${mic.name}»` : '') : ''}`);
    // La llamada suena por una salida que Live Captions no escucha.
    const loud = info.outputs.filter((d) => !d.def && d.peak >= SOUND).sort((a, b) => b.peak - a.peak)[0];
    if (loud && (!out || out.peak < QUIET)) {
      warnings.push(ui`Suena audio en «${loud.name}», pero la salida predeterminada de Windows es «${out ? out.name : 'ninguna'}»: Live Captions solo oye la salida predeterminada${s.source !== 'mic' && (!s.sysDeviceId || s.sysDeviceId === NATIVE) ? ui(', y el sonido del equipo de Interpreter Pro también la escucha a ella') : ''}.`);
    }
    // Interpreter Pro escucha una salida concreta que no es la predeterminada: Live Captions oye otra distinta.
    const chosenOut = src !== 'mic' && isNative(s.sysDeviceId) && s.sysDeviceId !== NATIVE
      ? info.outputs.find((d) => d.id === s.sysDeviceId.slice(NATIVE.length + 1)) : null;
    if (chosenOut && out && chosenOut.id !== out.id && !warnings.length) {
      warnings.push(ui`Interpreter Pro escucha «${chosenOut.name}» (Ajustes), pero Live Captions oye la salida predeterminada «${out.name}». Si las llamadas suenan por «${chosenOut.name}», Live Captions no las oye y el modo híbrido se queda sin su texto en vivo; para que lo oigan los dos, haga de «${chosenOut.name}» la salida predeterminada de Windows.`);
    }
    if (s.source !== 'system' && s.micDeviceId && (mode === 2 || mode === 3)) {
      const chosen = mics.find((d) => d.deviceId === s.micDeviceId);
      if (chosen && mic && deviceName(chosen.label) && !deviceName(chosen.label).includes(mic.name) && !mic.name.includes(deviceName(chosen.label))) {
        warnings.push(ui`El micrófono elegido en Ajustes («${deviceName(chosen.label)}») no es el predeterminado de Windows («${mic.name}»): Live Captions oye el predeterminado.`);
      }
    }
    names = [...info.outputs, ...info.inputs].map((d) => d.name);
  } else {
    const def = mics.find((d) => d.deviceId === 'default'), com = mics.find((d) => d.deviceId === 'communications');
    if (def && def.label) lines.push(ui`Micrófono predeterminado de Windows: «${deviceName(def.label)}»${com && com.label ? ui` · de comunicaciones: «${deviceName(com.label)}»` : ''}`);
    const outs = devs.filter((d) => d.kind === 'audiooutput');
    const defOut = outs.find((d) => d.deviceId === 'default');
    if (defOut && defOut.label) lines.push(ui`Salida predeterminada de Windows: «${deviceName(defOut.label)}»`);
    names = devs.map((d) => d.label || '');
  }
  const has = (re) => names.some((n) => re.test(n || ''));
  const extras = [has(/cable/i) && 'VB-Cable', has(/voicemeeter/i) && 'VoiceMeeter', has(/noiseclear/i) && 'NoiseClear', mics.some((d) => loopbackRank(d.label) === 2) && ui('mezcla estéreo')].filter(Boolean);
  lines.push(ui`Dispositivos virtuales detectados: ${extras.length ? extras.join(', ') : ui('ninguno')}${info ? '' : ui(' (en el navegador solo se ven los nombres; abra la prueba desde el programa para Windows para ver el volumen de cada salida)')}`);
  return { lines, warnings, info };
}

// Salida que suena y no es la predeterminada (para el botón «Usar … como salida predeterminada»), o null.
export function loudOtherOutput(info) {
  if (!info) return null;
  const out = info.outputs.find((d) => d.def);
  const loud = info.outputs.filter((d) => !d.def && d.peak >= SOUND).sort((a, b) => b.peak - a.peak)[0];
  return loud && (!out || out.peak < QUIET) ? loud : null;
}
