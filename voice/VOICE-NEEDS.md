# What the voice channel needs from the control plane (app/)

Written by the voice session. The brief asked for this at `../VOICE-NEEDS.md`; the voice session was told never to write outside
`voice/`, so it lives here — please copy or link it. Nothing here blocks the demo: each item has a working (labelled) workaround.

## 1. Per-caller attribution on events (multi-shopper)
**Why:** app/ is single-shopper (`S.phone`). Voice, web chat and the e2e suite share it, so voice cannot tell whose card/SMS an
event is. Today voice guesses with ids it saw plus a 10–20 s time window (DECISIONS #10).
**Need:** on every `/api/events` chat/card event and SMS, a `phone` (or `session_id`) and an `origin` (`voice` | `web` | `test`);
and an optional `x-session-id` header on `/mcp/*` that is copied onto the events it causes.
```
data: {"kind":"chat","role":"card","card":"approve","payment_id":"pay_…","phone":"+995555123456","session_id":"call_ab12","origin":"voice", …}
```

## 2. OTP login for a non-browser channel
**Why:** voice links the Zoommer account by submitting Zoommer's HTML authorize form for the caller (DECISIONS #9). It works and
keeps PKCE in the control plane, but it scrapes a page.
**Need (either):**
- app: `POST /api/identity/otp {code}` → control plane submits the code to Zoommer's AS itself (it already holds state + verifier),
  returns `{linked:true}` or `{error:"wrong code"}`; or
- Zoommer AS: a JSON variant of `/oauth/authorize/decision` (`Accept: application/json` → `{redirect_uri_with_code}`).

## 3. Purpose on OTP SMS events
**Why:** SMS events carry only text, so voice routes a code by its Georgian wording (DECISIONS #11).
**Need:** `{"purpose":"login|mandate|approve","ref":"AP2-105|pay_…"}` on the `sms` event (never the code itself outside `text`).

## 4. `kind` collision in SMS events (bug)
`state.js` emits `{ kind: 'sms', ...m }`, and `m.kind` (`otp`, `receipt`, `security`…) overwrites `'sms'`, so consumers cannot filter
on `kind === 'sms'`. Voice detects SMS by the `sms_` id prefix. Suggest `{ kind: 'sms', sms_kind: m.kind, ...rest }`.

## 5. Per-call step-up instead of a global login
**Why:** "a phone number restores browsing and cart only" — voice makes every call re-verify by requesting a fresh login card
(`POST /api/identity/start`) and having the caller confirm the SMS code (DECISIONS #8). The link itself is global, so a call that
skips this (or web chat) still rides on the last link.
**Need:** a step-up primitive the control plane enforces: `POST /api/stepup {session_id}` → SMS code → `{verified_until}`, and
`create_checkout` / `request_payment` / `propose_*` refusing a session without a fresh step-up.

## 6. Guest cart after login
Observed: after the OAuth link, `create_checkout {cart_id}` with the guest cart created before login returns `not_found`
(the cart is not visible to the linked user). Voice rebuilds the cart as the linked user and retries. A UCP-style
"adopt guest cart on link" (or accepting the guest cart id in `create_checkout`) would remove that step.

## 7. request_payment crashes on a non-checkout id
Observed: `request_payment {checkout_id: "cart_…"}` returns `{"error":"Cannot read properties of undefined (reading 'map')"}`.
Expected a clean `{status:"error", message:"unknown checkout"}`. Voice now guards the id, but the control plane should too.
