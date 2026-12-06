// Client for the AP2 sidecar (official AP2 v0.2 Python SDK). Starts it as a child process.
import { spawn } from 'child_process';
import { audit } from './state.js';
const PORT = +process.env.AP2_PORT || 8881, BASE = `http://127.0.0.1:${PORT}`;
let child = null;
export function start() {
  const dir = new URL('../ap2-sidecar/', import.meta.url).pathname;
  child = spawn(`${dir}.venv/bin/python`, [`${dir}server.py`], { env: { ...process.env, AP2_PORT: String(PORT) }, stdio: ['ignore', 'inherit', 'inherit'] });
  child.on('exit', c => { console.error('ap2 sidecar exited', c); setTimeout(start, 1000); });
  process.on('exit', () => child?.kill());
}
async function post(path, body, tries = 20) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error || `ap2 ${r.status}`), { ap2: true }); return j;
    } catch (e) { if (e.ap2 || i >= tries) throw e; await new Promise(r => setTimeout(r, 300)); }
  }
}
export const keys = () => post('/keys', {});
export const openMandates = b => post('/open', b);
export const closedAgent = b => post('/closed/agent', b);
export const closedHuman = b => post('/closed/human', b);
export const verify = b => post('/verify', b);
export const receipt = b => post('/receipt', b);
export const ZOOMMER = { id: 'zoommer', name: 'Zoommer', website: 'https://zoommer.ge' };
export const AUD = { checkout: 'https://zoommer.ge', payment: 'gaia-control-plane' };
export { audit };
