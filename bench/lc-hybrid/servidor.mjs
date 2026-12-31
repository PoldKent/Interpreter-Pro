// Servidor local de pruebas: la aplicación con COOP/COEP (aislamiento de origen) y las direcciones de la CDN de
// onnxruntime-web y de Hugging Face cambiadas por copias locales (ORT = carpeta dist de onnxruntime-web 1.22.0,
// MODELS = carpeta con los modelos Kroko de https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// isolated = false: sin las cabeceras COOP/COEP, como GitHub Pages (las añade el service worker de la aplicación).
export async function serve(ROOT, MODELS, ORT, port = 8123, { isolated = true } = {}) {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml', '.wav': 'audio/wav' };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let file;
    if (url.pathname.startsWith('/__ort/')) file = path.join(ORT, url.pathname.slice(7));
    else if (url.pathname.startsWith('/__hf/')) file = path.join(MODELS, url.pathname.slice(6).replace('/resolve/main', ''));
    else file = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    const ext = path.extname(file);
    const head = { 'Content-Type': TYPES[ext] || 'application/octet-stream', ...(isolated ? { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } : {}), 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-store' };
    if (ext === '.js' || ext === '.mjs') {
      const body = fs.readFileSync(file, 'utf8')
        .replaceAll('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/', `http://127.0.0.1:${port}/__ort/`)
        .replace(/https:\/\/huggingface\.co\/csukuangfj\//g, `http://127.0.0.1:${port}/__hf/`)
        .replace(/https:\/\/huggingface\.co\/TelegramMessenger\/TinyASR\/resolve\/\w+\/models\//g, `http://127.0.0.1:${port}/__hf/tinyasr/`);
      res.writeHead(200, head); res.end(body); return;
    }
    head['Content-Length'] = fs.statSync(file).size;
    res.writeHead(200, head);
    // Si el archivo falla a medias, se corta la respuesta (sin esto el error tumbaría el servidor); si el navegador
    // corta, se cierra el archivo.
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  return server;
}
