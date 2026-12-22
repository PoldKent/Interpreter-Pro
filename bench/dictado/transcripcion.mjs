// js/transcript.js fuera del navegador: lo mínimo que usa de la página.
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
globalThis.addEventListener ??= () => {};
globalThis.document ??= { addEventListener() {}, visibilityState: 'visible' };
export const { Transcript } = await import('../../js/transcript.js');
