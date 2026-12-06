// Swagger check: does the mock really mirror Zoommer's API? Compares the running mock's OpenAPI (/docs/json) with the real
// zoommer-swagger.json. For every mirrored /v1 route: path + method must exist in the real Swagger, every query/path
// parameter and every request-body field the mock accepts must exist there too (anything extra must be marked [EXT]),
// and response fields the mock declares must exist in the real response schema. Non-/v1 routes must be tagged as
// extension / demo admin / system. Writes VALIDATION-SWAGGER.md.  Usage: node scripts/validate-swagger.mjs [base]
import fs from 'node:fs';
const BASE = process.argv[2] || 'http://100.80.255.1:4300';
const real = JSON.parse(fs.readFileSync(new URL('../zoommer-swagger.json', import.meta.url), 'utf8'));
const mock = await (await fetch(`${BASE}/docs/json`)).json();
const norm = p => p.replace(/\{[^}]+\}/g, '{}').toLowerCase();
const realIdx = Object.fromEntries(Object.entries(real.paths).map(([p, v]) => [norm(p), { p, v }]));
const ref = (doc, s) => { let n = 0; while (s?.$ref && n++ < 10) s = s.$ref.split('/').slice(1).reduce((o, k) => o?.[k], doc); return s; };
function props(doc, s, depth = 0) {
  s = ref(doc, s); if (!s || depth > 3) return new Set();
  if (s.type === 'array' || s.items) return props(doc, s.items, depth + 1);
  const out = new Set(Object.keys(s.properties || {}));
  for (const k of ['allOf', 'oneOf', 'anyOf']) (s[k] || []).forEach(x => props(doc, x, depth + 1).forEach(v => out.add(v)));
  return out;
}
const bodySchema = (doc, op) => { const c = ref(doc, op.requestBody)?.content || {}; return (c['application/json'] || c['application/*+json'] || c['text/json'] || Object.values(c)[0])?.schema; };
const okResp = (doc, op) => { const r = ref(doc, op.responses?.['200'] || op.responses?.['201']); const c = r?.content || {}; return (c['application/json'] || c['text/json'] || c['text/plain'] || Object.values(c)[0])?.schema; };
const rows = []; const row = (res, route, what, detail = '') => rows.push({ res, route, what, detail: String(detail).slice(0, 220) });
for (const [p, ops] of Object.entries(mock.paths)) for (const [m, op] of Object.entries(ops)) {
  const route = `${m.toUpperCase()} ${p}`, tags = op.tags || [];
  if (!p.startsWith('/v1/')) {
    const ok = tags.some(t => /EXTENSION|ADMIN|System|UCP|OAuth/i.test(t));
    row(ok ? 'PASS' : 'FAIL', route, 'non-Swagger route is labelled extension / demo admin / system', tags.join(',')); continue;
  }
  const r = realIdx[norm(p)];
  const isExt = /\[EXT\]/.test(`${op.summary || ''} ${op.description || ''}`);
  if (!r) { row(isExt ? 'PASS' : 'FAIL', route, 'path exists in the real Swagger', isExt ? 'not in Swagger, marked [EXT]' : 'missing'); continue; }
  const rop = r.v[m];
  if (!rop) { row(isExt ? 'PASS' : 'FAIL', route, 'method exists in the real Swagger', `real has ${Object.keys(r.v).join(',')}`); continue; }
  row('PASS', route, 'path + method in the real Swagger', r.p);
  const rparams = new Set((rop.parameters || []).map(x => ref(real, x)).map(x => `${x.in}:${x.name.toLowerCase()}`));
  const mparams = (op.parameters || []).map(x => `${x.in}:${x.name.toLowerCase()}`);
  const extMarked = new Set((op.parameters || []).filter(x => /\[EXT\]/.test(`${x.description || ''} ${x.schema?.description || ''} ${JSON.stringify(x.schema?.anyOf || '')}`)).map(x => `${x.in}:${x.name.toLowerCase()}`));
  const extraAll = mparams.filter(x => !rparams.has(x) && !(x.startsWith('path:') && [...rparams].some(y => y.startsWith('path:'))) && !x.startsWith('header:'));
  const extraP = extraAll.filter(x => !extMarked.has(x));
  if (extraAll.length > extraP.length) row('PASS', route, 'mock-only parameters are marked [EXT]', extraAll.filter(x => extMarked.has(x)).join(', '));
  row(extraP.length ? (isExt ? 'PASS' : 'FAIL') : 'PASS', route, 'query/path parameters ⊆ real', extraP.length ? `extra: ${extraP.join(', ')}${isExt ? ' ([EXT])' : ''}` : mparams.join(', '));
  const mb = props(mock, bodySchema(mock, op)), rb = props(real, bodySchema(real, rop));
  if (mb.size) {
    const extra = [...mb].filter(k => ![...rb].some(x => x.toLowerCase() === k.toLowerCase()));
    const bs = ref(mock, bodySchema(mock, op)); const extOk = extra.every(k => /\[EXT\]/.test(`${bs?.properties?.[k]?.description || ''} ${bs?.description || ''}`) || isExt);
    row(!extra.length || extOk ? (extra.length ? 'PASS' : 'PASS') : 'FAIL', route, 'request body fields ⊆ real', extra.length ? `extra: ${extra.join(', ')}${extOk ? ' (marked [EXT])' : ''}` : [...mb].join(', '));
  }
  const mr = props(mock, okResp(mock, op)), rr = props(real, okResp(real, rop));
  if (mr.size && rr.size) {
    const extra = [...mr].filter(k => ![...rr].some(x => x.toLowerCase() === k.toLowerCase()));
    row(extra.length ? 'WARN' : 'PASS', route, 'response fields ⊆ real response schema', extra.length ? `extra: ${extra.join(', ')}` : `${mr.size} fields`);
  } else if (mr.size) row('INFO', route, 'response fields', 'real Swagger declares no response schema for this operation');
}
// Live responses: the mock's OpenAPI drops shared response schemas, so call every anonymous GET without required params
// and compare the actual JSON field names (top level + first array element, one level down) with the real schema.
const keysOf = (v, depth = 0) => { const out = new Set(); const o = Array.isArray(v) ? v[0] : v; if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, x] of Object.entries(o)) { out.add(k); if (depth < 1 && x && typeof x === 'object') keysOf(x, depth + 1).forEach(y => out.add(`${k}.${y}`)); } return out; };
const schemaKeys = (doc, s, depth = 0) => { const out = new Set(); s = ref(doc, s); if (s?.type === 'array' || s?.items) s = ref(doc, s.items); if (!s) return out; for (const [k, x] of Object.entries(s.properties || {})) { out.add(k.toLowerCase()); if (depth < 1) schemaKeys(doc, x, depth + 1).forEach(y => out.add(`${k.toLowerCase()}.${y}`)); } return out; };
let live = 0;
for (const [p, ops] of Object.entries(mock.paths)) {
  const op = ops.get; if (!op || !p.startsWith('/v1/') || p.includes('{') || (op.parameters || []).some(x => x.required)) continue;
  const rop = realIdx[norm(p)]?.v?.get; if (!rop) continue;
  const res = await fetch(BASE + p); if (res.status !== 200) continue; let body; try { body = await res.json(); } catch { continue; }
  const rk = schemaKeys(real, okResp(real, rop)); if (!rk.size) { row('INFO', `GET ${p}`, 'live response fields', 'real Swagger declares no response schema'); continue; }
  const mk = [...keysOf(body)]; live++;
  const extra = mk.filter(k => !rk.has(k.toLowerCase()));
  row(extra.length ? 'WARN' : 'PASS', `GET ${p}`, 'live response fields ⊆ real response schema', extra.length ? `extra: ${extra.slice(0, 12).join(', ')}` : `${mk.length} fields checked`);
}
const c = k => rows.filter(r => r.res === k).length;
const v1 = [...new Set(rows.filter(r => / \/v1\//.test(r.route) && r.what === 'path + method in the real Swagger').map(r => r.route))].length;
const declared = rows.filter(r => r.what === 'response fields ⊆ real response schema').length;
const labelled = rows.filter(r => r.what.startsWith('non-Swagger route')).length;
const coverage = `**What this check does and does not cover.** ${v1} mirrored /v1 operations: path, method, query/path parameters and request-body field names are compared with the real Swagger. ${labelled} of the passes only confirm that a mock-only route is labelled as an extension. Response comparison: the mock's OpenAPI document drops shared response schemas, so ${declared} operations get a declared-schema comparison and ${live} anonymous GETs get a live-response comparison. Field matching is by name, one way (mock ⊆ real), two levels deep; types and required fields are not compared, so an empty response would pass. Source: \`zoommer-swagger.json\` (OpenAPI ${real.openapi}, "${real.info?.description || ''}", contact ${real.info?.contact?.name || '?'}), added to this repo on 2026-12-05 (commit 91cc801); the download date and URL were not recorded.\n\n`;
const md = `# Swagger check — mock vs real Zoommer API\n\nGenerated by \`node scripts/validate-swagger.mjs\` — ${new Date().toISOString()}. Real: \`zoommer-swagger.json\` (OpenAPI ${real.openapi}, ${Object.keys(real.paths).length} paths). Mock: ${BASE}/docs/json (${Object.keys(mock.paths).length} documented paths; UCP/OAuth routes are hidden from the docs and covered by VALIDATION-UCP.md).\n\n**${c('PASS')} pass, ${c('FAIL')} fail, ${c('WARN')} warn, ${c('INFO')} info.** WARN = the mock returns a field the real response schema does not declare.\n\n${coverage}| Result | Route | Check | Detail |\n|---|---|---|---|\n` + rows.map(r => `| ${r.res} | ${r.route} | ${r.what} | ${r.detail.replace(/\|/g, '/')} |`).join('\n') + '\n';
fs.writeFileSync(new URL('../VALIDATION-SWAGGER.md', import.meta.url), md);
console.log(md.split('\n').slice(0, 5).join('\n')); rows.filter(r => r.res !== 'PASS').forEach(r => console.log(r.res, r.route, r.what, r.detail));
process.exit(c('FAIL') ? 1 : 0);
