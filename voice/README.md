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

## 📞 Call tab inside the customer's assistant (`/embed`)
`GET /embed` is the compact call window for the **📞 დარეკვა** tab of the assistant modal: Call / Hang-up, a level/waveform,
live Georgian subtitles of both sides, one status line, and a payment chip (waiting / paid). No phone inbox, no inspector, no
technical words; SMS stay in the control plane's shared phone window.

- **URL:** `https://<host>:<DEMO_PORT>/embed#k=<ui-token>` (optional `?phone=` default `+995555123456`, `?voice=` default Charon).
  The token may be the control plane's ui-token (`../app/data/ui-token`, what the modal holds as `cpk`) or this server's own.
  Frame it with `<iframe src="…/embed#k=…" allow="microphone">`. **Every ancestor iframe needs `allow="microphone"` too**
  (the shop's iframe of the assistant page as well), or Chrome denies the mic in the nested frame.
- **Framing:** `/embed` sends `Content-Security-Policy: frame-ancestors 'self'` + http/https of `DEMO_HOST`, `nairos-devbox`,
  `localhost` on ports 8895, 4310, 8880, 4300 (add more with `EMBED_HOSTS=`, `EMBED_PORTS=`). No X-Frame-Options.
- **postMessage to the parent** (`'*'`, no tokens/ids/transcript):
  `{zoommerCall:'state', state:'idle'|'connecting'|'connected'|'reconnecting'|'ended'|'error', text:<Georgian status line>}` and
  `{zoommerCall:'payment', status:'pending'|'paid'|'rejected'|'failed', amount_gel, title}`.
- **Token scope:** the control plane's token opens only `/call/start`, `/call/end`, `/tool`, `/transcript`, `/events` (lean: call
  events only, no SMS) and `/caller-state`; everything else needs this server's own token.
- **Judges' window:** `GET /caller-state` with header `x-ui-token: <ui-token>` (or `x-voice-token`, or `?k=`) →
  `{phone:'+995…3456', stage, stage_ka, in_call, call_id, calls, in_app_call, pending_payment:{id,title,status,link,expires_at,since,amount_gel}|null,
  cart:[{product_id,title,price_gel,quantity}], active_cart_id, active_checkout_id, last_payment_id, last_summary_ka,
  last_tool_calls:[{at,name,backend,ok,status,ms}] (last 10), rule}`. CORS is allowed for the frame-ancestor origins; a server-side
  proxy (the control plane's `VOICE_STATE_URL`) must accept the self-signed cert.

### Microphone through plain-http parents (demo browser setup)
`getUserMedia` in an iframe needs a secure context for the **whole** ancestor chain; the shop (:4310/:4300) and the control
plane (:8895/:8880) are plain http. We do not build an https front. In the demo Chrome, open
`chrome://flags/#unsafely-treat-insecure-origin-as-secure`, enable it with
`http://100.80.255.1:4310,http://100.80.255.1:8895,http://100.80.255.1:4300,http://100.80.255.1:8880,http://nairos-devbox:4310,http://nairos-devbox:8895,http://nairos-devbox:4300,http://nairos-devbox:8880`
and relaunch. Also open `https://100.80.255.1:3230/embed` (or :3240) once directly and accept the self-signed certificate: a cert
warning cannot be clicked through inside an iframe. Without the flag the tab says „მიკროფონი მიუწვდომელია“ and posts `state:'error'`.

### UC4 in a call
Caller asks to buy (e.g. Google Pixel 10A, 1,449₾) → `request_payment` → over 200₾ the control plane texts a confirmation link +
code → the voice says „დიდი თანხაა — SMS-ით დასტურის ბმული გამოგიგზავნეთ“ (never asks the code; `verify_code` refuses payment
codes) → hang up → call back: the first line is „გაგვიწყდა ზარი — 1,449₾-იანი Google Pixel 10A ჯერ კიდევ SMS დასტურს ელოდება“
after re-reading the payment at the control plane and the live price/stock (UCP `get_product`) → the moment the phone confirm
lands (`card:'receipt'` with that `payment_id` on `/api/events`) a `[სისტემა]` line goes into the live call and the voice says it
is paid. Confirmed while nobody was on the line → told first thing on the next call.

### Tests (call tab)
```bash
.venv/bin/python test/make_wavs.py ka_pixel ka_callback
# control plane: the real one (needs the shopper linked + a card; test/setup_cp.py links like the chat would) or the stand-in:
.venv/bin/python test/fake_cp.py 3247 &
EMBED_PORTS=3245,3246 DEMO_PORT=3240 APP_URL=http://100.80.255.1:3247 ZOOMMER_URL=http://100.80.255.1:3247 .venv/bin/python server.py &
APP=http://100.80.255.1:3247 PHASE=buy      node test/embed_e2e.cjs test/ka_pixel.wav      # call → buy → pending SMS → hang up
APP=http://100.80.255.1:3247 PHASE=callback node test/embed_e2e.cjs test/ka_callback.wav   # call back → resume line → phone confirm → "paid"
PHASE=nosecure node test/embed_e2e.cjs                                                     # without the flag: mic unavailable
```
`embed_e2e.cjs` serves an http "shop" page (:3245) framing an http "assistant" page (:3246) framing `/embed`, i.e. the real
nesting, with `--unsafely-treat-insecure-origin-as-secure` for both http origins. Screenshots + JSON go to `test/out/embed-*`.
