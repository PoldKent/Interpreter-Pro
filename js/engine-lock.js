// Aviso de «otra pestaña ya está trabajando». Cada pestaña carga sus propios modelos: con la aplicación escuchando
// y la prueba de precisión (o una segunda pestaña de la aplicación) a la vez, el trabajo se duplica, la CPU no da
// abasto y la prueba mide mal el retraso y la carga.
// Se usa la Web Locks API con el mismo nombre en index.html y prueba.html. La pestaña que trabaja tiene el bloqueo;
// el navegador lo libera solo si se cierra. Sin la API (navegadores antiguos), todo sigue como hasta ahora.
const NAME = 'interpreter-pro-motor';
const NONE = { busy: false, owned: false, release() {} };

// Pide el bloqueo al empezar a trabajar. Devuelve { busy, owned, release }:
// - busy: true si otra pestaña lo tenía en ese momento (hay que avisar).
// - owned: true mientras esta pestaña tiene el bloqueo.
// - release(): se llama al detener, terminar o fallar.
// Si estaba ocupado y se continúa igualmente, la pestaña queda en espera y lo toma en cuanto la otra lo suelte,
// para que una tercera pestaña también reciba el aviso.
// prev: el bloqueo anterior de esta misma pestaña. Si ya es suyo se conserva (soltarlo y pedirlo al momento podría
// encontrarlo todavía ocupado por ella misma); si no, se suelta antes de pedir uno nuevo.
export async function takeEngineLock(prev) {
  if (prev && prev.owned) { prev.busy = false; return prev; }
  if (prev) prev.release();
  const locks = typeof navigator !== 'undefined' && navigator.locks;
  if (!locks || !locks.request) return NONE;
  let free = null;
  const held = new Promise((r) => { free = r; });
  const me = { busy: false, owned: false, released: false };
  const hold = () => { if (me.released) return null; me.owned = true; return held.then(() => { me.owned = false; }); };
  try {
    me.busy = await new Promise((answer, fail) => {
      locks.request(NAME, { ifAvailable: true }, (lock) => { answer(!lock); return lock ? hold() : null; }).catch(fail);
    });
  } catch (e) { return NONE; }
  let ctrl = null;
  if (me.busy) {
    // Ocupado: espera en la cola hasta que la otra pestaña termine, salvo que esta se detenga antes.
    ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    locks.request(NAME, ctrl ? { signal: ctrl.signal } : {}, hold).catch(() => {});
  }
  me.release = () => { me.released = true; me.owned = false; free(); if (ctrl) ctrl.abort(); };
  return me;
}
