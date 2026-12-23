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
