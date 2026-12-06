# Call Zoommer — Gemini Live voice on the payment control plane

A phone-call style page: the caller talks Georgian to Zoommer's assistant (Gemini Live `gemini-4-live`, browser-direct audio),
and every product, cart, checkout, payment, mandate, order and refund action goes to the independent control plane in `../app`
(which talks UCP to the Zoommer mock in `../zoommer-mock`). The caller's phone is on screen: control-plane SMS and cards
(OTP verify, HITL approve, receipt + revoke, restock reservation, security alert, photo upload), synced live over SSE. When the
caller taps something on the phone, a one-line `[სისტემა]` event goes into the live session so the voice acknowledges it.

```
browser ──mic 16 kHz PCM──▶ Gemini Live (single-use token from /call/start; prompt + tools + resume note locked server-side)
   │  toolCall ─▶ POST /tool ─▶ adapters.py ─▶ app /mcp/zoommer (UCP proxy) · app /mcp/pay (control plane, ask-only)
   │  taps on the phone ─▶ POST /inbox/action ─▶ app /api/* (human-only, ui-token held by this server)
   └─ SSE /events ◀── this server ◀── app /api/events (SMS, cards, audit)        caller memory: data/callers.json (by phone)
```

## Run
```bash
python3 -m venv .venv && .venv/bin/pip install aiohttp python-dotenv google-genai numpy
openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj "/CN=100.80.255.1" -addext "subjectAltName=IP:100.80.255.1"
.venv/bin/python server.py        # open https://100.80.255.1:3230/#k=$(cat data/ui-token)
```
`.env`: `GOOGLE_API_KEY` (never commit). Needs app/ on :8880 (reads `../app/data/ui-token`) and zoommer-mock on :4300.
Env: `APP_URL`, `ZOOMMER_URL`, `DEMO_HOST`, `DEMO_PORT`, `LIVE_MODEL`, `CP_PHONE` (control plane's shopper, default +995555123456; other numbers are refused).

Open the URL, accept the self-signed cert, keep phone `+995555123456` (the control plane's one demo shopper), press **Call Zoommer**.

## Files
- `server.py` — HTTPS page, `/call/start` (load + refresh caller memory, mint token), `/call/end`, `/tool`, `/events` (SSE),
  `/inbox/action`, `/cp/state` + `/cp/audit` (read-only proxies), `/demo` (control plane's own demo triggers), token middleware.
- `adapters.py` — voice tool surface (`TOOLS`) and the remap table (`ROUTES`), caller memory, control-plane event fan-out,
  OAuth-on-voice, OTP routing, ownership filter for spoken events.
- `index.html` — call controls, live transcript, phone inbox, inspector (caller memory, tool calls, AP2 mandates, payment
  verification with Explorer links, hash-chained audit log, demo triggers).
- `DECISIONS.md` — why it is built this way. `VOICE-NEEDS.md` — what the control plane could add for voice.

## Tests (headless Chrome, fake mic, real Gemini, real control plane)
```bash
.venv/bin/python test/make_wavs.py      # Georgian utterances via Gemini TTS -> test/ka_*.wav
OUT=test/out/1.json UNTIL=cart_add                     node test/call_e2e.cjs test/ka_buy.wav      +995555123456
OUT=test/out/2.json UNTIL=- TAIL_S=28                  node test/call_e2e.cjs test/ka_resume.wav   +995555123456
OUT=test/out/3.json UNTIL=start_checkout CLICK=verify  node test/call_e2e.cjs test/ka_checkout.wav +995555123456
```
Each prints transcript, tool calls (with backend), inbox, and caller state after hang-up, and saves a screenshot next to OUT.
`fake_ka.wav` / `fake_en.wav` / `q_*.pcm` are the original demo's clips (weather/time questions).
