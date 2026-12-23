// Qué puede usar este equipo. Lo comparten la aplicación (js/main.js) y la página de pruebas (js/bench-run.js), para que
// la prueba no cargue nunca un modelo que la aplicación no usaría aquí.

// Teléfonos y tabletas: no hay ventanas flotantes ni audio del sistema, solo el micrófono.
export const MOBILE = !!((navigator.userAgentData && navigator.userAgentData.mobile)
  || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const LOW_MEMORY = !!(navigator.deviceMemory && navigator.deviceMemory <= 4);
