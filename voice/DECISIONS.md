# Voice: decisions log

Newest last. Each line: what, why.

1. **Audio pipeline unchanged.** Browser-direct Gemini Live (`gemini-4-live`, single-use ephemeral token, mic 16 kHz PCM straight to
   Google, ScriptProcessor capture, scheduled 24 kHz playback, session resumption on goAway). Only the token endpoint and the tool path
   changed. No LiveKit/SIP/TelephonyAdapter. `agent.py` (old LiveKit worker) deleted; the persona now lives in `server.py`.
2. **Tool runner on the server, not in the browser.** Gemini's `toolCall` arrives in the browser, which POSTs `{name, args}` to
   `/tool`; `adapters.py` calls the control plane. The model never sees the app ui-token, Zoommer tokens or the PKCE verifier.
3. **Everything goes through the control plane.** Catalog/cart/checkout/orders = Zoommer UCP MCP via app's platform proxy
   `/mcp/zoommer` (it adds UCP-Agent, the linked user's OAuth token, and audits). Payments, mandates, x402, refunds = app `/mcp/pay`.
   Voice never calls Zoommer's REST shop API for shopping. The only direct Zoommer calls are the login page's own two steps (below).
4. **Thin, remappable adapter.** `TOOLS` (what Gemini sees, stable voice names) + `ROUTES` (voice name → backend label + function).
   A rename on the UCP/control-plane side changes one function, not the prompt. The first version (before app/ restarted with UCP
   at 00:05) used zoommer REST + labelled stubs; all stubs were replaced once the real tools existed.
5. **No security or payment rule in the prompt.** The prompt is persona + honesty only ("say only what a tool returned", "actions
   only through tools"). Limits, firewall, OTP, approval, refund policy: control plane. Voice stubs never decide anything.
6. **Caller memory keyed by phone** in `data/callers.json` (gitignored): `{phone, stage, activeCartId, activeCheckoutId,
   activeMandateIds, lastSummaryKa}` plus cart lines, inbox, owned ids. Summary is a deterministic Georgian template (no LLM).
   Saved after every tool call, every inbox tap and on hang-up.
7. **Resume = live re-read.** On call start: `get_cart` (rebuild with `create_cart` from memory if Zoommer lost it), `lookup_catalog`
   for stock, compare prices with memory, read active mandates from the control plane, then a 3-line Georgian resume note is put in
   the system instruction of the single-use token (server-side, so the page cannot change it).
8. **Phone number restores browsing and cart only.** An unpaid checkout is dropped on resume (`activeCheckoutId=None`). Each call
   must re-verify before checkout, payment, mandates or orders: `step_up()` asks the control plane for a fresh Zoommer login card
   (`POST /api/identity/start`, new PKCE authorize URL) and the caller confirms with the SMS code. Nothing is revoked, so the
   async watcher and approvals tapped after hang-up keep working. (First version revoked the link at call start/hang-up; the
   reviewer showed that breaks restock reservations and late approvals, so it was replaced. See VOICE-NEEDS #5.)
9. **OAuth login on a voice channel.** The control plane creates the authorize URL (PKCE S256 + state) and shows a login card. Voice
   then does what Zoommer's login page does: asks Zoommer to text the code (`/v1/Users/generate-and-send-otp`, purpose `oauth`;
   the SMS arrives through app's mock SMS gateway → inbox), and on the caller's **Verify** tap submits the same form
   (`/oauth/authorize/decision` with the URL's params + phone + code), then follows the redirect to app's `/oauth/callback`, which
   exchanges the code with its own verifier. Voice never sees the verifier or tokens. This scrapes a form: see VOICE-NEEDS #2.
10. **Shared control plane → ownership filter.** app/ is also driven by its web chat and its e2e suite (observed running during our
    tests, including `demo.reset`, and once its 39 ₾ receipt was spoken into our call). The inbox shows every SMS/card for the
    shopper's phone (it *is* their phone), but an event is spoken into the call only if it carries a payment/mandate/claim id this
    caller owns (ids come from this caller's tool results and taps), or it is the one kind a tap just caused
    (Verify → the "linked" system line, photo upload → claim card, hijack button → blocked card) within 15 s. Login cards are acted
    on only within 20 s of this call's own login-needing tool.
11. **OTP routing by context.** SMS events carry no purpose, so a code is routed by its text: mandate id in text → `/api/otp
    {kind:mandate}`; "გადახდ" → `/api/otp {kind:approve}` for the payment awaiting approval; otherwise → Zoommer OAuth form. A newer
    code of the same kind supersedes older ones in the inbox. See VOICE-NEEDS #3.
12. **System events** are sent with `session.sendClientContent({turns:[{role:'user', parts:[{text:'[სისტემა] …'}]}], turnComplete:true})`.
    Observed working with `gemini-4-live` (agent acknowledged the OTP verify in the next sentence). `window.__sayMode='realtime'`
    switches to `sendRealtimeInput({text})` if needed. The call opens with one such event so the agent greets first.
13. **Page auth.** The voice server holds app's ui-token, so the page uses the same model as app's UI: a token in the URL fragment
    (`#k=`, file `data/ui-token`), sent as `x-voice-token` (or `?k=` for EventSource); Origin checked on POST.
14. **HTTPS** self-signed cert for IP SAN 100.80.255.1 (`cert.pem`/`key.pem`, gitignored), served on 100.80.255.1:3230.
15. **Test audio** is generated with Gemini TTS (`test/make_wavs.py`, `gemini-3.8-flash-tts`, voice Kore) as 48 kHz WAV with long
    trailing silence (Chrome loops the fake-mic file). Generated WAVs are not committed (≈10 MB each); regenerate with the script.
16. **Prompt fix after a failed run.** One run said "added to cart" without calling `cart_add`. Added: "Actions happen only through
    tools: never say something was added, ordered, paid or cancelled unless that tool call returned it". Next runs called the tool.
17. **Only the control plane's shopper.** `/call/start` and every endpoint refuse any phone other than `CP_PHONE` (+995555123456):
    the control plane sends its SMS, cards and login to that one number, so another number would get no codes and could ride on
    someone else's link.
18. **Reviewer fixes (independent review after the first commit):** lock only around load/save (never during network calls); inbox
    taps must match the item's own buttons and not be done; failed OAuth link returns an error (was shown as verified); only the
    control plane's own `…/m/AP2-…?t=` cancel links get a Revoke button; watch titles stripped of URLs and capped at 60 chars;
    Explorer links rendered only for `https://explorer.solana.com/`; callers.json written atomically and a corrupt file raises
    instead of being wiped; the token is not printed to the log; the call test asserts and exits non-zero, taps only an SMS that
    arrived during the call, and requires a voiced turn after the system event.
19. **checkout_id guard.** The model once passed the cart id as `checkout_id`; the adapter now uses the call's own checkout id unless
    the given one starts with `chk_`.
20. **Shared-session etiquette (request from the app/ session).** MCP calls carry `x-mcp-caller: voice`, so app's audit log shows
    them as the voice assistant. Voice never calls `/api/demo/reset` or `/api/identity/unlink`. Test runs wait until app's audit
    log has been quiet for 3 minutes, because the one in-memory shopper is shared with the web chat demo.
