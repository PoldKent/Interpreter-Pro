// Qué puede usar este equipo. Lo comparten la aplicación (js/main.js) y la página de pruebas (js/bench-run.js), para que
// la prueba no cargue nunca un modelo que la aplicación no usaría aquí.

// Teléfonos y tabletas: no hay ventanas flotantes ni audio del sistema, solo el micrófono.
export const MOBILE = !!((navigator.userAgentData && navigator.userAgentData.mobile)
  || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  // Android con «Sitio de escritorio»: se presenta como un ordenador con Linux, pero se maneja con el dedo.
  || (/X11; Linux/.test(navigator.userAgent) && navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches));
export const LOW_MEMORY = !!(navigator.deviceMemory && navigator.deviceMemory <= 4);
// Whisper large-v3-turbo, Gemma y Qwen (de 1,6 a 3,1 GB): en un celular o con poca memoria, el navegador cierra la página.
export const BIG_MODELS = !MOBILE && !LOW_MEMORY;

// Celulares que pueden con Kroko, el modelo del ordenador (v1.25.5): con la consulta médica, 16 % de error frente a 31 %
// o más de Moonshine. En un Android de 8 núcleos y 8 GB usó la cuarta parte del tiempo disponible. Solo donde el navegador
// dice cuánta memoria hay (Safari y Firefox no lo hacen) y si en los últimos 7 días no se quedó atrás (ver phoneTooSlow).
const SLOW_KEY = 'ip.celular.lento', WEEK = 7 * 864e5;
export const PHONE_KROKO = MOBILE && navigator.deviceMemory > 4 && navigator.hardwareConcurrency >= 8 && !recentlySlow();
function recentlySlow() { try { return Date.now() - Number(localStorage.getItem(SLOW_KEY) || 0) < WEEK; } catch (e) { return false; } }
export function phoneTooSlow() { try { localStorage.setItem(SLOW_KEY, String(Date.now())); } catch (e) { /* sin almacenamiento */ } }
