// Validate the REAL UCP traffic the platform sent during the e2e runs (data/ucp-capture.jsonl: the control plane's own
// calls and the assistant's calls through the proxy) plus the platform profile, with ucp-schema against UCP 2026-08-25.
// Same validator settings as zoommer-mock/scripts/validate-ucp.mjs. Writes VALIDATION-UCP-LIVE.md.
import { execFileSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import { join } from 'path';
const ROOT = process.env.SPECS_ROOT || new URL('../../', import.meta.url).pathname, LOCAL = join(ROOT, 'research/specs/ucp-2026-08-25/source/schemas'), REMOTE = 'https://ucp.dev/2026-08-25/schemas';
const UCP = process.env.UCP_SCHEMA_BIN ?? `${os.homedir()}/.cargo/bin/ucp-schema`, S = p => join(LOCAL, p);
const tmp = fs.mkdtempSync(join(os.tmpdir(), 'ucp-live-')); let n = 0;
const rows = [];
function validate(payload, { schema, op = 'read', dir, def }) {
  const f = join(tmp, `p${++n}.json`); fs.writeFileSync(f, JSON.stringify(payload));
  const a = ['validate', f, '--schema-local-base', LOCAL, '--schema-remote-base', REMOTE, '--op', op, '--json'];
  if (schema) a.push('--schema', schema); if (dir) a.push(`--${dir}`); if (def) a.push('--def', def);
  let out; try { out = execFileSync(UCP, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { out = e.stdout || JSON.stringify({ valid: false, errors: [{ message: String(e.stderr || e.message).slice(0, 300) }] }); }
  try { return JSON.parse(out); } catch { return { valid: false, errors: [{ message: out.slice(0, 300) }] }; }
}
const errText = r => (r.errors ?? []).map(e => `${e.path || '/'}: ${e.message}`).join('; ').slice(0, 300);
const KNOWN = r => (r.errors ?? []).every(e => /checkout_mandate|\/ap2/.test(e.path || '') && /does not match/.test(e.message));
function check(group, what, payload, opts) {
  const r = validate(payload, opts); const known = !r.valid && KNOWN(r);
  const detail = r.valid ? '' : known ? 'UCP↔AP2: AP2 v0.2 dSD-JWT chain (~~, trailing ~) does not match UCP checkout_mandate pattern' : errText(r);
  const key = `${group}|${what}|${r.valid ? 'PASS' : known ? 'KNOWN' : 'FAIL'}|${detail}`;
  const row = rows.find(x => x.key === key); if (row) row.count++; else rows.push({ key, group, what, res: r.valid ? 'PASS' : known ? 'KNOWN' : 'FAIL', detail, count: 1 });
}
// composed checkout schema (checkout + fulfillment + ap2_mandate), as Zoommer declares
const caps = join(tmp, 'caps.json');
fs.writeFileSync(caps, JSON.stringify({ ucp: { version: '2026-08-25', capabilities: {
  'dev.ucp.shopping.checkout': [{ version: '2026-08-25', schema: `${REMOTE}/shopping/checkout.json` }],
  'dev.ucp.shopping.fulfillment': [{ version: '2026-08-25', schema: `${REMOTE}/shopping/fulfillment.json`, extends: 'dev.ucp.shopping.checkout' }],
  'dev.ucp.common.payment.ap2_mandate': [{ version: '2026-08-25', schema: `${REMOTE}/common/payment_ap2_mandate.json`, extends: 'dev.ucp.shopping.checkout' }] }, payment_handlers: {} } }));
const COMPOSED = join(tmp, 'checkout-composed.json');
fs.writeFileSync(COMPOSED, execFileSync(UCP, ['compose', caps, '--schema-local-base', LOCAL, '--schema-remote-base', REMOTE], { encoding: 'utf8' }));
const PAYLOAD = {
  search_catalog: ['catalog', { schema: S('shopping/catalog_search.json'), def: 'search_request' }],
  lookup_catalog: ['catalog', { schema: S('shopping/catalog_lookup.json'), def: 'lookup_request' }],
  get_product: ['catalog', { schema: S('shopping/catalog_lookup.json'), def: 'get_product_request' }],
  create_cart: ['cart', { schema: S('shopping/cart.json'), op: 'create' }], update_cart: ['cart', { schema: S('shopping/cart.json'), op: 'update' }],
  create_checkout: ['checkout', { schema: COMPOSED, op: 'create' }], update_checkout: ['checkout', { schema: COMPOSED, op: 'update' }],
  complete_checkout: ['checkout', { schema: COMPOSED, op: 'complete' }] };
const RESPONSE = { search_catalog: { schema: S('shopping/catalog_search.json'), def: 'search_response' }, lookup_catalog: { schema: S('shopping/catalog_lookup.json'), def: 'lookup_response' }, get_product: { schema: S('shopping/catalog_lookup.json'), def: 'get_product_response' } };

// 1 platform profile
const prof = await (await fetch(`${process.env.BASE || 'http://100.80.255.1:8880'}/.well-known/ucp`)).json();
check('platform profile', 'GET /.well-known/ucp (profile.json#platform_schema)', prof, { schema: S('profile.json'), def: 'platform_schema' });
// 2 captured traffic
const lines = fs.readFileSync(new URL('../data/ucp-capture.jsonl', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const since = process.argv[2]; const caps2 = since ? lines.filter(l => l.at >= since) : lines;
const tools = {};
for (const c of caps2) {
  for (const req of [].concat(c.request)) {
    if (req?.method !== 'tools/call') continue; const name = req.params.name, args = req.params.arguments || {}; tools[name] = (tools[name] || 0) + 1;
    const g = `${name} (${!c.who.startsWith('assistant') ? 'control plane' : /e2e-agent/.test(c.who) ? 'e2e-agent test via proxy, no LLM' : /simulated hijack/.test(c.who) ? 'simulated hijack via proxy, no LLM' : /platform 401/.test(c.who) ? 'platform 401 reply to a proxy call' : /\(LLM/.test(c.who) || c.who === 'assistant-proxy' ? 'assistant (LLM) via proxy' : 'other client via proxy'})`;
    check(g, 'JSON-RPC request (mcp_tool_call#request)', req, { schema: S('transports/mcp_tool_call.json'), def: 'request', dir: 'request' });
    if (!args.meta?.['ucp-agent']?.profile) rows.push({ key: Math.random(), group: g, what: 'meta.ucp-agent.profile present', res: 'FAIL', detail: '', count: 1 });
    const p = name === 'create_checkout' && args.checkout?.cart_id ? ['checkout', { schema: S('shopping/cart.json'), def: 'checkout', op: 'create' }] : PAYLOAD[name];
    if (p && args[p[0]] !== undefined) check(g, `request ${p[0]} (${p[1].def ?? 'op ' + p[1].op})`, args[p[0]], { ...p[1], dir: 'request' });
    if (!PAYLOAD[name] && (args.id !== undefined || ['get_checkout', 'get_order', 'get_cart', 'cancel_checkout'].includes(name))) { const res0 = typeof args.id === 'string' ? 'PASS' : 'FAIL', k = `${g}|id|${res0}`, ex = rows.find(r => r.key === k); if (ex) ex.count++; else rows.push({ key: k, group: g, what: 'request id is a string (tools with only an id)', res: res0, detail: res0 === 'PASS' ? '' : typeof args.id, count: 1 }); }
    // what the LLM itself wrote, before the platform's normalisation (reported, not counted as pass/fail of the platform)
    const orig = [].concat(c.original || []).find(o => o?.id === req.id && o?.method === 'tools/call');
    if (orig && p && orig.params?.arguments?.[p[0]] !== undefined && JSON.stringify(orig.params.arguments[p[0]]) !== JSON.stringify(args[p[0]])) {
      const r0 = validate(orig.params.arguments[p[0]], { ...p[1], dir: 'request' });
      const k = `${g}|llm|${r0.valid}`; const ex = rows.find(r => r.key === k);
      if (ex) ex.count++; else rows.push({ key: k, group: g, what: `${/e2e-agent/.test(c.who) ? 'test-sent' : 'LLM-sent'} ${p[0]} before platform normalisation`, res: r0.valid ? 'INFO' : 'LLM-FIXED', detail: r0.valid ? 'valid as sent' : errText(r0).slice(0, 160), count: 1 });
    }
    const res = c.response; if (!res || typeof res !== 'object' || c.status !== 200) { if (c.status !== 401) rows.push({ key: Math.random(), group: g, what: 'HTTP 200', res: 'FAIL', detail: `${c.status} ${JSON.stringify(res).slice(0, 120)}`, count: 1 }); continue; }
    check(g, 'JSON-RPC response (mcp_tool_call#response)', res, { schema: S('transports/mcp_tool_call.json'), def: 'response', dir: 'response' });
    const sc = res.result?.structuredContent; if (!sc) continue;
    if (sc.ucp?.status === 'error') check(g, 'response error_response', sc, { schema: S('common/types/error_response.json'), dir: 'response' });
    else if (RESPONSE[name]) check(g, `response (${RESPONSE[name].def})`, sc, { ...RESPONSE[name], dir: 'response' });
    else check(g, 'response (composed from ucp.capabilities)', sc, { dir: 'response', op: 'read' });
  }
}
const llmFixed = rows.filter(r => r.res === 'LLM-FIXED').reduce((a, r) => a + r.count, 0);
const pass = rows.filter(r => r.res === 'PASS').reduce((a, r) => a + r.count, 0), fail = rows.filter(r => r.res === 'FAIL').reduce((a, r) => a + r.count, 0), known = rows.filter(r => r.res === 'KNOWN').reduce((a, r) => a + r.count, 0);
const md = `# UCP validation — live platform traffic\n\nGenerated by \`node scripts/validate-ucp-live.mjs\` — ${new Date().toISOString()}, ucp-schema ${execFileSync(UCP, ['--version'], { encoding: 'utf8' }).trim()}, UCP 2026-08-25.\n\n`
  + `Input: the platform profile, and ${caps2.length} real JSON-RPC exchanges captured from the e2e runs (data/ucp-capture.jsonl) — calls by the control plane and by the LLM assistant through the platform's UCP proxy. Tools seen: ${Object.entries(tools).map(([k, v]) => `${k}×${v}`).join(', ')}.\n\n**Window:** ${since ? `exchanges captured since ${since} (the final e2e runs); older exchanges from earlier, pre-fix builds are excluded` : 'every exchange in the capture file, including earlier, pre-fix builds'}.\n\n**LLM-FIXED ${llmFixed}:** requests where the assistant (LLM) wrote arguments that are not schema-valid and the platform proxy normalised them before sending (numeric item ids → strings, checkout from a cart without line_items → \`line_items: []\`). The validated request is what Zoommer received; the LLM's own version is reported here, not hidden.\n\n`
  + `**${pass} pass, ${fail} fail, ${known} known UCP↔AP2 conflict** (AP2 v0.2 dSD-JWT chains vs UCP checkout_mandate pattern; see GAPS.md).\n\n| Result | Group | Checked | × | Detail |\n|---|---|---|---|---|\n`
  + rows.sort((a, b) => (a.res === 'FAIL' ? -1 : 0) - (b.res === 'FAIL' ? -1 : 0)).map(r => `| ${r.res} | ${r.group} | ${r.what} | ${r.count} | ${String(r.detail).replace(/\|/g, '/')} |`).join('\n') + '\n';
fs.writeFileSync(new URL('../VALIDATION-UCP-LIVE.md', import.meta.url), md);
console.log(md.split('\n').slice(0, 6).join('\n')); rows.filter(r => r.res !== 'PASS').forEach(r => console.log(r.res, r.group, r.what, r.count, r.detail));
process.exit(fail ? 1 : 0);
