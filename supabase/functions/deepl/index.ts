// Puente entre Interpreter Pro (página web y programa para Windows) y la API de DeepL.
// DeepL no acepta llamadas directas desde un navegador (bloqueo CORS), así que la página envía aquí cada frase con la
// clave de DeepL de la propia persona y esta función la reenvía tal cual. No guarda ni registra textos ni claves.
// Desplegada en el proyecto de Supabase «PolKent Projects» (antes Arena Live, rfgkoqkvkixdqcitxqef) con verify_jwt = false: la autorización es la clave de DeepL.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, x-deepl-key, authorization, apikey, x-client-info',
  'Access-Control-Max-Age': '86400',
};
const SOURCES = new Set(['EN', 'ES']);
const TARGETS = new Set(['EN-US', 'EN-GB', 'ES', 'ES-419']);
const MAX_TEXTS = 20;
const MAX_CHARS = 6000;
const MAX_CONTEXT = 2000;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

async function deepl(key: string, path: string, body?: unknown) {
  const base = key.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
  const r = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `DeepL-Auth-Key ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data: unknown = null;
  try { data = await r.json(); } catch { /* sin cuerpo */ }
  return { status: r.status, data };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });
  const key = (req.headers.get('x-deepl-key') || '').trim();
  if (!key || key.length > 200 || /\s/.test(key)) return json(401, { error: 'key' });
  let p: Record<string, unknown>;
  try { p = await req.json(); } catch { return json(400, { error: 'body' }); }

  try {
    if (p.op === 'usage') {
      const r = await deepl(key, '/v2/usage');
      return json(r.status, r.data ?? {});
    }
    const text = p.text;
    const source = String(p.source || '').toUpperCase();
    const target = String(p.target || '').toUpperCase();
    if (!Array.isArray(text) || !text.length || text.length > MAX_TEXTS || !text.every((t) => typeof t === 'string')) return json(400, { error: 'text' });
    if (text.reduce((n: number, t: string) => n + t.length, 0) > MAX_CHARS) return json(413, { error: 'size' });
    if (!SOURCES.has(source) || !TARGETS.has(target)) return json(400, { error: 'lang' });
    const body: Record<string, unknown> = { text, source_lang: source, target_lang: target, model_type: 'prefer_quality_optimized' };
    if (typeof p.context === 'string' && p.context.trim()) body.context = p.context.slice(-MAX_CONTEXT);
    let r = await deepl(key, '/v2/translate', body);
    // Por si el plan no admite elegir el modelo: se repite sin ese parámetro.
    if (r.status === 400) { delete body.model_type; r = await deepl(key, '/v2/translate', body); }
    return json(r.status, r.data ?? {});
  } catch (_e) {
    return json(502, { error: 'deepl' });
  }
});
