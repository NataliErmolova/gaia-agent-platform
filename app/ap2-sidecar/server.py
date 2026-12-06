"""AP2 v0.2 signer/verifier sidecar for the control plane.

Uses ONLY the official AP2 Python SDK (research/specs/AP2/code/sdk/python, commit e1ea56d) for mandate creation,
presentation, chain verification, constraint checks and receipts, so the mandates are real AP2 v0.2 SD-JWTs.
Listens on 127.0.0.1 only; the Node control plane is its only client. The LLM never reaches it.

Keys (P-256, ES256), kept in app/data/ap2-keys.json (gitignored):
  tp    - trusted-surface / "Trusted Agent Provider" key (AP2 agent_authorization.md:289-312): signs open mandates after
          the human confirms with SMS OTP in our UI, and signs closed mandates in the human-present (HITL) flow.
  agent - the shopping-agent key bound by `cnf` in open mandates; signs closed mandates (KB-SD-JWT hops) in the
          human-not-present flow. Held here, never given to the LLM (AP2 AUTH:310).
  cp    - control plane as payment verifier: signs AP2 receipts (shared with Node, data/cp-key.json).
"""

from __future__ import annotations

import json
import os
import sys
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from ap2.sdk.checkout_mandate_chain import CheckoutMandateChain
from ap2.sdk.constraints import MandateContext
from ap2.sdk.generated.checkout_mandate import CheckoutMandate
from ap2.sdk.generated.checkout_receipt import CheckoutReceipt
from ap2.sdk.generated.open_checkout_mandate import OpenCheckoutMandate
from ap2.sdk.generated.open_payment_mandate import OpenPaymentMandate
from ap2.sdk.generated.payment_mandate import PaymentMandate
from ap2.sdk.generated.payment_receipt import PaymentReceipt
from ap2.sdk.jwt_helper import create_jwt, verify_jwt
from ap2.sdk.mandate import MandateClient
from ap2.sdk.payment_mandate_chain import PaymentMandateChain
from ap2.sdk.receipt_wrapper import ReceiptClient
from ap2.sdk.utils import compute_sha256_b64url
from cryptography.hazmat.primitives.asymmetric import ec
from jwcrypto.jwk import JWK

# Workaround for an AP2 SDK bug (commit e1ea56d): sdjwt.common.delegate_claims_from_model uses model_dump() without
# mode='json', so any mandate with payment.agent_recurrence (Frequency Enum) fails with "Object of type Frequency is not
# JSON serializable". Same output for every other payload; logged in DECISIONS.md / GAPS.md.
from ap2.sdk.sdjwt import common as _sdcommon  # noqa: E402
from pydantic import BaseModel as _BM  # noqa: E402


def _delegate_claims_from_model(payload):
    if not isinstance(payload, _BM):
        raise TypeError('payload must be an instance of pydantic.BaseModel')
    return payload.model_dump(by_alias=True, exclude_none=True, mode='json')


_sdcommon.delegate_claims_from_model = _delegate_claims_from_model
import ap2.sdk.sdjwt.sd_jwt as _sdj, ap2.sdk.sdjwt.kb_sd_jwt as _kb  # noqa: E401,E402
for _m in (_sdj, _kb):
    if hasattr(_m, 'common'):
        _m.common.delegate_claims_from_model = _delegate_claims_from_model

DATA = Path(__file__).resolve().parent.parent / 'data'
KEYS = DATA / 'ap2-keys.json'
CP_KEY = DATA / 'cp-key.json'
client = MandateClient()
receipts = ReceiptClient()


def _new_key(kid: str) -> dict:
    jwk = JWK.from_pyca(ec.generate_private_key(ec.SECP256R1()))
    d = json.loads(jwk.export())
    d['kid'] = kid
    return d


def _load() -> dict[str, JWK]:
    DATA.mkdir(exist_ok=True)
    raw = json.loads(KEYS.read_text()) if KEYS.exists() else {}
    changed = False
    for name in ('tp', 'agent'):
        if name not in raw:
            raw[name] = _new_key(f'{name}-2026-12')
            changed = True
    if changed:
        KEYS.write_text(json.dumps(raw))
        os.chmod(KEYS, 0o600)
    keys = {n: JWK.from_json(json.dumps(v)) for n, v in raw.items()}
    if CP_KEY.exists():  # created by the Node control plane (src/keys.js)
        keys['cp'] = JWK.from_json(CP_KEY.read_text())
    return keys


K = _load()


def pub(name: str) -> JWK:
    return JWK.from_json(K[name].export_public())


def pub_dict(name: str) -> dict:
    return json.loads(K[name].export_public())


def open_mandates(b: dict) -> dict:
    """Human confirmed (OTP) -> tp key signs the open checkout + open payment mandates, cnf = agent key."""
    cnf = {'jwk': pub_dict('agent')}
    oc = OpenCheckoutMandate.model_validate({**b['checkout'], 'cnf': cnf})
    oc_tok = client.create(payloads=[oc], issuer_key=K['tp'])
    oc_hash = compute_sha256_b64url(oc_tok)
    pay = dict(b['payment'])
    cons = list(pay.get('constraints', []))
    if b.get('bind_reference'):
        cons.append({'type': 'payment.reference', 'conditional_transaction_id': oc_hash})
    pay['constraints'] = cons
    op = OpenPaymentMandate.model_validate({**pay, 'cnf': cnf})
    op_tok = client.create(payloads=[op], issuer_key=K['tp'])
    return {
        'open_checkout': oc_tok, 'open_payment': op_tok, 'open_checkout_hash': oc_hash,
        'open_payment_hash': compute_sha256_b64url(op_tok),
        'open_checkout_payload': oc.model_dump(mode='json', exclude_none=True),
        'open_payment_payload': op.model_dump(mode='json', exclude_none=True),
        'issuer_kid': 'tp-2026-12', 'cnf_kid': 'agent-2026-12',
    }


def _closed_payloads(b: dict) -> tuple[CheckoutMandate, PaymentMandate, str]:
    checkout_jwt = b['checkout_jwt']
    checkout_hash = compute_sha256_b64url(checkout_jwt)
    cm = CheckoutMandate.model_validate({'checkout_jwt': checkout_jwt, 'checkout_hash': checkout_hash,
                                         'iat': b.get('iat'), 'exp': b.get('exp')})
    pm = PaymentMandate.model_validate({**b['payment_mandate'], 'transaction_id': checkout_hash})
    return cm, pm, checkout_hash


def closed_agent(b: dict) -> dict:
    """Human not present: the agent key signs closed mandates as KB-SD-JWT hops on the user's open mandates."""
    cm, pm, h = _closed_payloads(b)
    cchain = client.present(holder_key=K['agent'], mandate_token=b['open_checkout'], payloads=[cm],
                            aud=b['checkout_aud'], nonce=b['nonce'])
    pchain = client.present(holder_key=K['agent'], mandate_token=b['open_payment'], payloads=[pm],
                            aud=b['payment_aud'], nonce=b['nonce'])
    return {'checkout_mandate': cchain, 'payment_mandate': pchain, 'checkout_hash': h, 'mode': 'human_not_present',
            'closed_checkout_payload': cm.model_dump(mode='json', exclude_none=True),
            'closed_payment_payload': pm.model_dump(mode='json', exclude_none=True)}


def closed_human(b: dict) -> dict:
    """Human present (HITL approve + OTP on our trusted surface): tp key signs closed mandates directly."""
    cm, pm, h = _closed_payloads(b)
    ctok = client.create(payloads=[cm], issuer_key=K['tp'])
    ptok = client.create(payloads=[pm], issuer_key=K['tp'])
    return {'checkout_mandate': ctok, 'payment_mandate': ptok, 'checkout_hash': h, 'mode': 'human_present',
            'closed_checkout_payload': cm.model_dump(mode='json', exclude_none=True),
            'closed_payment_payload': pm.model_dump(mode='json', exclude_none=True)}


def verify(b: dict) -> dict:
    """Deterministic verification (AP2 SPEC:96): signatures, chain binding, constraints, hash binding."""
    v: list[str] = []
    checkout_jwt = b['checkout_jwt']
    expect_hash = compute_sha256_b64url(checkout_jwt)
    ctok, ptok = b['checkout_mandate'], b['payment_mandate']
    out: dict = {'checkout_hash': expect_hash}
    ctx = MandateContext(**b.get('context', {}))
    if '~~' in ctok:  # human not present: open (tp) -> closed (agent, cnf)
        provider = lambda _t: pub('tp')  # noqa: E731
        cp = client.verify(token=ctok, key_or_provider=provider, expected_aud=b['checkout_aud'], expected_nonce=b['nonce'])
        pp = client.verify(token=ptok, key_or_provider=provider, expected_aud=b['payment_aud'], expected_nonce=b['nonce'])
        cchain = CheckoutMandateChain.parse(cp)
        pchain = PaymentMandateChain.parse(pp)
        v += cchain.verify(expected_checkout_hash=expect_hash, checkout_jwt=checkout_jwt)
        v += pchain.verify(expected_transaction_id=expect_hash, expected_open_checkout_hash=b.get('open_checkout_hash'),
                           mandate_context=ctx)
        out['mode'] = 'human_not_present'
        out['closed_payment'] = pchain.closed_mandate.model_dump(mode='json', exclude_none=True)
    else:  # human present: closed mandates signed by the trusted surface key
        cm = client.verify(token=ctok, key_or_provider=pub('tp'), payload_type=CheckoutMandate)
        pm = client.verify(token=ptok, key_or_provider=pub('tp'), payload_type=PaymentMandate)
        if cm.mandate_payload.checkout_hash != expect_hash:
            v.append('checkout_hash does not match the merchant-signed checkout_jwt')
        if pm.mandate_payload.transaction_id != expect_hash:
            v.append('payment transaction_id does not match checkout_hash')
        out['mode'] = 'human_present'
        out['closed_payment'] = pm.mandate_payload.model_dump(mode='json', exclude_none=True)
    out['violations'] = v
    out['ok'] = not v
    out['closed_mandate_jwt'] = client.get_closed_mandate_jwt(ptok)
    out['reference'] = compute_sha256_b64url(out['closed_mandate_jwt'])
    return out


def receipt(b: dict) -> dict:
    """AP2 PaymentReceipt / CheckoutReceipt, ES256-signed by the control plane key (cp)."""
    ref = b['reference']
    if b['kind'] == 'payment':
        if b.get('status', 'Success') == 'Success':
            r = PaymentReceipt.model_validate({'status': 'Success', 'iss': b['iss'], 'iat': b['iat'], 'reference': ref,
                                               'payment_id': b['payment_id'],
                                               'psp_confirmation_id': b['psp_confirmation_id'],
                                               'network_confirmation_id': b['network_confirmation_id']})
        else:
            r = PaymentReceipt.model_validate({'status': 'Error', 'iss': b['iss'], 'iat': b['iat'], 'reference': ref,
                                               'payment_id': b['payment_id'], 'error': b['error'],
                                               'error_description': b.get('error_description')})
    else:
        if b.get('status', 'Success') == 'Success':
            r = CheckoutReceipt.model_validate({'status': 'Success', 'iss': b['iss'], 'iat': b['iat'], 'reference': ref,
                                                'order_id': b['order_id']})
        else:
            r = CheckoutReceipt.model_validate({'status': 'Error', 'iss': b['iss'], 'iat': b['iat'], 'reference': ref,
                                                'error': b['error'], 'error_description': b.get('error_description')})
    payload = r.model_dump(mode='json', exclude_none=True)
    token = create_jwt({'alg': 'ES256', 'kid': 'cp-2026-12', 'typ': 'JWT'}, payload, K['cp'])
    # self-check with the SDK's own verifier
    chk = receipts.verify_receipt(token, pub('cp'), has_reference_in_store_cb=lambda r: r == ref, is_payment_receipt=b['kind'] == 'payment')
    return {'receipt': token, 'payload': payload, 'sdk_verify': chk}


def keys(_b: dict) -> dict:
    return {n: pub_dict(n) for n in K}


ROUTES = {'/keys': keys, '/open': open_mandates, '/closed/agent': closed_agent, '/closed/human': closed_human,
          '/verify': verify, '/receipt': receipt}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):  # quiet
        pass

    def do_POST(self):  # noqa: N802
        f = ROUTES.get(self.path)
        if not f:
            return self._send(404, {'error': 'not found'})
        try:
            n = int(self.headers.get('content-length') or 0)
            body = json.loads(self.rfile.read(n) or b'{}')
            self._send(200, f(body))
        except Exception as e:  # report, never crash
            traceback.print_exc()
            self._send(400, {'error': f'{type(e).__name__}: {e}'})

    def _send(self, code: int, obj: dict):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('content-type', 'application/json')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == '__main__':
    port = int(os.environ.get('AP2_PORT', '8881'))
    print(f'ap2 sidecar on 127.0.0.1:{port}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
