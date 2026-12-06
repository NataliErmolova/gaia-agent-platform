"""Independent AP2 v0.2 validation of the REAL mandates and receipts from the e2e runs.

Runs in its own process with the official AP2 SDK (not through the sidecar that made them):
  * every complete_checkout the platform sent to Zoommer (data/ucp-capture.jsonl): the ap2.checkout_mandate and the
    payment mandate in payment.instruments[0].credential.token
  * the merchant-signed checkout it refers to (the firewall's get_checkout re-read): Zoommer's detached JWS
    ap2.merchant_authorization is verified with Zoommer's published keys and rebuilt into the AP2 checkout_jwt
  * signature + chain verification with the SDK, payload models (pydantic), checkout_hash / transaction_id binding,
    amount = checkout total, payee = Zoommer, KB-SD-JWT audience + nonce
  * every AP2 PaymentReceipt in the control-plane state, verified with the control plane's published JWKS
Writes VALIDATION-AP2.md.  Usage: ap2-sidecar/.venv/bin/python scripts/validate-ap2.py
"""
from __future__ import annotations

import base64
import json
import os
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from ap2.sdk.checkout_mandate_chain import CheckoutMandateChain  # noqa: E402
from ap2.sdk.constraints import MandateContext  # noqa: E402
from ap2.sdk.generated.checkout_mandate import CheckoutMandate  # noqa: E402
from ap2.sdk.generated.payment_mandate import PaymentMandate  # noqa: E402
from ap2.sdk.generated.payment_receipt import PaymentReceipt  # noqa: E402
from ap2.sdk.jwt_helper import verify_jwt  # noqa: E402
from ap2.sdk.mandate import MandateClient  # noqa: E402
from ap2.sdk.payment_mandate_chain import PaymentMandateChain  # noqa: E402
from ap2.sdk.utils import compute_sha256_b64url  # noqa: E402
from jwcrypto import jws as _jws  # noqa: E402
from jwcrypto.jwk import JWK  # noqa: E402

APP = Path(__file__).resolve().parents[1]
C, Z = os.environ.get('BASE', 'http://100.80.255.1:8880'), os.environ.get('ZOOMMER', 'http://100.80.255.1:4300')
TOKEN = (APP / 'data/ui-token').read_text().strip()
get = lambda u, h=None: json.loads(urllib.request.urlopen(urllib.request.Request(u, headers=h or {})).read())  # noqa: E731
b64u = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=').decode()  # noqa: E731
jcs = lambda o: json.dumps(o, sort_keys=True, separators=(',', ':'), ensure_ascii=False)  # noqa: E731  (RFC 8785 for int/str data)

rows: list[tuple[str, str, bool, str]] = []
def ok(group, what, cond, detail=''):
    rows.append((group, what, bool(cond), str(detail)[:220]))

zkeys = {k['kid']: JWK(**k) for k in get(Z + '/.well-known/ucp')['keys']}
cpkeys = {k['kid']: JWK(**k) for k in get(C + '/.well-known/jwks.json')['keys']}
# Public keys only, from the control plane's published endpoint (not the signing sidecar, which this script never imports)
sk = get(C + '/.well-known/ap2-keys.json')
assert all('d' not in k for k in sk.values()), 'published AP2 keys must be public'
tp = JWK(**sk['tp'])  # trusted-surface public key (root issuer of open mandates and human-present closed mandates)
client = MandateClient()

st = get(C + '/api/state', {'x-ui-token': TOKEN})
pay_by_checkout = {}
for p in st['payments']:
    if (p.get('ap2') or {}).get('nonce'):
        pay_by_checkout[p['checkout_id']] = p
ctx_by_checkout = {p['checkout_id']: (p.get('ap2') or {}).get('context') for p in st['payments'] if (p.get('ap2') or {}).get('context')}
nonce_by_checkout = {p['checkout_id']: (p.get('ap2') or {}).get('nonce') for p in st['payments'] if (p.get('ap2') or {}).get('nonce')}
seen_nonces: dict[str, str] = {}
cap = [json.loads(l) for l in (APP / 'data/ucp-capture.jsonl').read_text().splitlines() if l.strip()]
checkouts = {}  # last merchant-signed checkout per id, as seen by the platform before completing
n_complete = 0
# default: only traffic since the last demo reset (the control-plane ledger used for the spend context covers that run)
since = sys.argv[1] if len(sys.argv) > 1 else max((e['at'] for e in get(C + '/api/audit?n=5000', {'x-ui-token': TOKEN}) if e['type'] == 'demo.reset'), default='')
# Spend history rebuilt from the audit EVENT LOG (payment.paid / payment.refunded / x402.paid, each with its mandate and
# time), not from the ledger field the signer used and not from today's payment statuses.
events = sorted((e for e in get(C + '/api/audit?n=20000', {'x-ui-token': TOKEN}) if e['at'] >= since), key=lambda e: e['at'])
def rebuilt_context(mandate_id, before):
    amt = uses = 0; counted = set()
    for e in events:
        if e['at'] >= before:
            break
        d = e['data']
        if e['type'] == 'payment.paid' and d.get('mandate') == mandate_id and d['payment_id'] not in counted:
            amt += d['amount']; uses += 1; counted.add(d['payment_id'])
        elif e['type'] == 'payment.refunded' and d.get('mandate') == mandate_id:
            amt -= d['amount']
        elif e['type'] == 'x402.paid' and d.get('mandate') == mandate_id:
            amt += int(d['amount'])
    return MandateContext(total_amount=amt, total_uses=uses)
signed_at = {e['data']['payment_id']: e['at'] for e in events if e['type'] == 'ap2.closed_mandate.verified'}
for c in cap:
    if c['at'] < since:
        continue
    req = c['request']; name = req.get('params', {}).get('name'); args = req.get('params', {}).get('arguments', {})
    res = c.get('response') if isinstance(c.get('response'), dict) else {}
    sc = (res.get('result') or {}).get('structuredContent') or {}
    if name in ('get_checkout', 'create_checkout', 'update_checkout') and sc.get('id') and sc.get('ap2'):
        checkouts[sc['id']] = sc
    if name != 'complete_checkout':
        continue
    n_complete += 1
    cid = args['id']; g = f'complete_checkout {cid}'
    chk = checkouts.get(cid)
    if not chk:
        ok(g, 'merchant-signed checkout captured', False, 'no get_checkout before complete'); continue
    payload = {k: v for k, v in chk.items() if k != 'ap2'}
    h, _, s = chk['ap2']['merchant_authorization'].split('.')
    compact = f'{h}.{b64u(jcs(payload).encode())}.{s}'
    kid = json.loads(base64.urlsafe_b64decode(h + '==')).get('kid')
    try:
        t = _jws.JWS(); t.deserialize(compact); t.verify(zkeys[kid]); sig_ok = True
    except Exception as e:  # noqa: BLE001
        sig_ok = f'{e}'
    ok(g, f'Zoommer merchant_authorization (detached ES256 over JCS, kid {kid}) verifies', sig_ok is True, '' if sig_ok is True else sig_ok)
    expect = compute_sha256_b64url(compact)
    ctok = args['checkout']['ap2']['checkout_mandate']
    inst = args['checkout']['payment']['instruments'][0]; ptok = inst['credential']['token']
    total = next(t['amount'] for t in chk['totals'] if t['type'] == 'total')
    try:
        if '~~' in ctok:
            mode = 'human_not_present'
            nonce = nonce_by_checkout.get(cid)
            cp = client.verify(token=ctok, key_or_provider=lambda _t: tp, expected_aud='https://zoommer.ge', expected_nonce=nonce)
            pp = client.verify(token=ptok, key_or_provider=lambda _t: tp, expected_aud='gaia-control-plane', expected_nonce=nonce)
            ok(g, 'KB-SD-JWT nonce = the nonce the verifier recorded for this payment, never reused', nonce and nonce not in seen_nonces, nonce)
            seen_nonces[nonce or ''] = cid
            cv = CheckoutMandateChain.parse(cp).verify(expected_checkout_hash=expect, checkout_jwt=compact)
            pch = PaymentMandateChain.parse(pp)
            # Spend context: the one the control plane signed with vs. one rebuilt from the event log at signing time.
            pay = pay_by_checkout.get(cid) or {}
            rec = ctx_by_checkout.get(cid)
            reb = rebuilt_context(pay.get('mandate_id'), signed_at.get(pay.get('id'), c['at']))
            oc_root = ctok.split('~~')[0] + '~'
            for label, ctx in ([('control plane ledger', MandateContext(**rec))] if rec else []) + [('rebuilt from audit events', reb)]:
                pv = pch.verify(expected_transaction_id=expect, expected_open_checkout_hash=compute_sha256_b64url(oc_root), mandate_context=ctx)
                ok(g, f'[{mode}] constraints incl. budget/recurrence, spend context = {label} (prior {ctx.total_amount}, uses {ctx.total_uses})', not pv, '; '.join(pv))
            ok(g, 'signed spend context = context rebuilt from paid/refunded/x402 events before signing', bool(rec) and rec['total_amount'] == reb.total_amount and rec['total_uses'] == reb.total_uses, f'recorded {rec} vs rebuilt ({reb.total_amount}, {reb.total_uses})')
            closed = pch.closed_mandate
            ok(g, 'agent KB-SD-JWT chain: open mandate (trusted surface) → closed mandate (agent key, cnf), checkout_hash binding', not cv, '; '.join(cv))
        else:
            mode = 'human_present'
            cm = client.verify(token=ctok, key_or_provider=tp, payload_type=CheckoutMandate)
            pm = client.verify(token=ptok, key_or_provider=tp, payload_type=PaymentMandate)
            ok(g, 'human-present closed CheckoutMandate binds to the merchant-signed checkout (checkout_hash)', cm.mandate_payload.checkout_hash == expect)
            ok(g, 'human-present closed PaymentMandate transaction_id = checkout_hash', pm.mandate_payload.transaction_id == expect)
            closed = pm.mandate_payload
        ok(g, f'[{mode}] payment amount = checkout total ({total})', closed.payment_amount.amount == total, closed.payment_amount.amount)
        ok(g, f'[{mode}] payee = Zoommer', closed.payee.id == 'zoommer', closed.payee.id)
        ok(g, f'[{mode}] instrument in UCP credential = mandate instrument', closed.payment_instrument.id == inst['id'], inst['id'])
    except Exception as e:  # noqa: BLE001
        ok(g, 'AP2 mandates verify', False, repr(e))

for p in st['payments']:
    r = (p.get('receipt') or {}).get('jwt')
    if not r:
        continue
    try:
        hdr = json.loads(base64.urlsafe_b64decode(r.split('.')[0] + '=='))
        pl = verify_jwt(r, cpkeys[hdr['kid']] if hdr.get('kid') in cpkeys else next(iter(cpkeys.values())))
        rc = PaymentReceipt.model_validate(pl)
        ok(f'receipt {p["id"]}', f'AP2 PaymentReceipt signature (control-plane JWKS) + model ({rc.root.status})', True, p.get('psp_reference') or p.get('explorer'))
    except Exception as e:  # noqa: BLE001
        ok(f'receipt {p["id"]}', 'AP2 PaymentReceipt', False, repr(e))
for m in st['mandates']:
    if m.get('ap2', {}).get('open_payment_payload'):
        ok(f'mandate {m["id"]}', f'open mandates vct {m["ap2"]["open_payment_payload"].get("vct")} / {m["ap2"].get("open_checkout_payload", {}).get("vct")}',
           m['ap2']['open_payment_payload'].get('vct') == 'mandate.payment.open.1', ','.join(c['type'] for c in m['ap2']['open_payment_payload']['constraints']))

npass = sum(1 for r in rows if r[2]); nfail = len(rows) - npass
md = [f'# AP2 v0.2 validation — real mandates and receipts\n\nGenerated by `scripts/validate-ap2.py` — {datetime.now(timezone.utc).isoformat()}. '
      f'Independent process using the official AP2 SDK (commit e1ea56d), not the sidecar. Input: {n_complete} real `complete_checkout` calls '
      f'captured from the e2e runs, the control plane\'s receipts and mandates.\n\n**{npass} pass, {nfail} fail.**\n',
      'Budget / recurrence constraints are evaluated twice per agent-signed complete: with the spend context the control '
      'plane signed with, and with one rebuilt from the audit event log (`payment.paid`, `payment.refunded`, `x402.paid` for '
      'that mandate before the signing time). The two must be equal. Limits: both records and the KB-SD-JWT nonce come from '
      'the system under test (separate records, same system); Zoommer does not issue the nonce (GAPS.md). Negative cases '
      '(over the auto-limit, over budget, wrong item, second use) are in `scripts/test-ap2.js`.\n',
      '| Result | Item | Check | Detail |', '|---|---|---|---|']
md += [f'| {"PASS" if r[2] else "FAIL"} | {r[0]} | {r[1]} | {r[3].replace("|", "/")} |' for r in rows]
(APP / 'VALIDATION-AP2.md').write_text('\n'.join(md) + '\n')
print('\n'.join(md[:3])); [print('FAIL', r) for r in rows if not r[2]]
sys.exit(1 if nfail else 0)
