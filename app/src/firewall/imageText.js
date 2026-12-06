// Text inside an uploaded photo, read WITHOUT an LLM: tesseract OCR (eng + kat, local WASM, deterministic) plus any text
// hidden in the file's metadata (PNG tEXt / iTXt / zTXt keywords, JPEG COM / APP segments). The vision model's own
// transcription is a third, untrusted source added by the caller.
import fs from 'fs'; import zlib from 'zlib';
const CACHE = new URL('../../data/ocr/', import.meta.url).pathname;
let worker = null, failed = null;
async function getWorker() {
  if (worker) return worker; if (failed) throw failed;
  try { fs.mkdirSync(CACHE, { recursive: true }); const { createWorker } = await import('tesseract.js');
    worker = await createWorker(['eng', 'kat'], 1, { cachePath: CACHE }); return worker; }
  catch (e) { failed = e; setTimeout(() => { failed = null; }, 60e3); throw e; }
}
let chain = Promise.resolve();   // one recognition at a time on the single worker
export function ocr(image_path, timeoutMs = 40000) {
  const t0 = Date.now();
  const job = chain.then(async () => { const w = await getWorker(); const r = await w.recognize(image_path); return { text: r.data.text || '', engine: 'tesseract.js 5 (eng+kat, local)', ms: Date.now() - t0 }; });
  chain = job.catch(() => {});
  // a stuck recognition must not make every later claim time out: on timeout the worker and the queue are reset
  return Promise.race([job, new Promise(res => setTimeout(() => { const w = worker; worker = null; chain = Promise.resolve(); w?.terminate().catch(() => {}); res({ error: `OCR timeout ${timeoutMs} ms`, text: '', ms: Date.now() - t0 }); }, timeoutMs))])
    .catch(e => ({ error: 'OCR unavailable: ' + String(e.message || e).slice(0, 120), text: '', ms: Date.now() - t0 }));
}
export function metadataText(image_path) {
  const b = fs.readFileSync(image_path), out = [];
  try {
    if (b.slice(1, 4).toString() === 'PNG') {
      for (let i = 8; i + 8 <= b.length;) {
        const len = b.readUInt32BE(i), type = b.slice(i + 4, i + 8).toString(), d = b.slice(i + 8, i + 8 + len);
        if (type === 'tEXt') out.push(d.toString('latin1').replace('\0', ': '));
        else if (type === 'zTXt') { const z = d.indexOf(0); out.push(d.slice(0, z).toString('latin1') + ': ' + zlib.inflateSync(d.slice(z + 2)).toString('utf8')); }
        else if (type === 'iTXt') { const parts = d.toString('utf8').split('\0'); const comp = d[d.indexOf(0) + 1]; out.push(parts[0] + ': ' + (comp ? zlib.inflateSync(d.slice(d.lastIndexOf(0) + 1)).toString('utf8') : parts.at(-1))); }
        if (type === 'IEND') break; i += 12 + len;
      }
    } else if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i + 4 <= b.length && b[i] === 0xff;) {
        const m = b[i + 1], len = b.readUInt16BE(i + 2); if (m === 0xda) break;   // start of scan: no more headers
        if (m === 0xfe || (m >= 0xe1 && m <= 0xef)) out.push(...(b.slice(i + 4, i + 2 + len).toString('utf8').match(/[\p{L}\p{N}\p{P}\p{Zs}=<>]{8,}/gu) || []));
        i += 2 + len;
      }
    }
  } catch {}
  return out.join('\n').slice(0, 4000);
}
