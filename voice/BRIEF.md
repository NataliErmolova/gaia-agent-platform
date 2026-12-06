# Voice brief: "Call Zoommer" — Gemini Live voice on top of our control plane

Folder: ~/coding/personal/gaia-hackathon-2026/voice (its own git repo). Deadline 6 Dec 15:00.
Baseline: the browser-direct Gemini Live demo copied from devbox (index.html, server.py; model gemini-4-live,
ephemeral token from /ephemeral, mic 16 kHz PCM straight to Google). README.md describes how it worked on devbox.
LiveKit/SIP/phone parts were removed on purpose; agent.py is the old LiveKit worker — ignore or delete it.
Key: GOOGLE_API_KEY in .env (Gaioz's Gemini key; never commit or print it). Make a fresh venv here.
Browser mic needs HTTPS: make a self-signed cert for 100.80.255.1 (keep *.pem out of git). Serve on 100.80.255.1:3230.

## Do NOT
- Rewrite the audio pipeline. No TelephonyAdapter, no SIP, no LiveKit.
- Edit anything outside voice/. Another session is building app/ and zoommer-mock/ right now — read them, never change them.
- Put any security or payment rule in the prompt. All checks live in the control plane.

## The 4 changes
1. **Wire Gemini's tool calls to the control plane.** The tools: Zoommer catalog and cart (UCP/MCP), OTP identity link,
   AP2 closed and open mandates and checkout, watch trigger, refund/dispute. The tool runner lives in server.py or the
   browser and calls the control plane over HTTP/MCP:
   - app/ on :8880: MCP at /mcp/shops and /mcp/pay; the human API needs header x-ui-token from app/data/ui-token
   - zoommer-mock on :4300
   Read app/src/server.js, FINAL-BRIEF.md and HANDOFF.md for the current tools. The other session is renaming them to
   UCP names, so build a thin adapter layer that is easy to remap. If you need something the control plane doesn't
   offer yet, don't add it there: write it in ../VOICE-NEEDS.md (what, why, the exact request/response you need) and
   use a clearly labelled stub until it exists.
2. **Caller memory and resume, keyed by phone** (backend, about 30 lines).
   - State per phone: `{ phone, stage, activeCartId, activeCheckoutId, activeMandateIds, lastSummaryKa }`.
   - On call start: load it, refresh live price and stock from Zoommer, and give the session a 3-line Georgian resume note.
   - On hang-up and after key tool calls: save the stage and a 1–2 sentence Georgian summary.
   - A phone number restores browsing and cart only. Checkout and mandates still need SMS OTP / Approve.
3. **Phone SMS inbox on the call screen, synced live** over SSE from the control plane (or your own stream if the control
   plane has none yet). It shows:
   - OTP (1-click verify)
   - payment receipt with Revoke
   - HITL Approve card
   - restock reservation
   - security alert
   - defect photo upload
   When the person verifies, approves or uploads, or a restock fires mid-call, send a 1-line system event into the live
   Gemini session so the voice acknowledges it.
4. **Call controls:**
   - caller phone input (default +995555123456)
   - Call Zoommer / Hang Up
   - live transcript
   - an inspector panel on the right: AP2 mandate, firewall/audit log, Flitt/Solana verification with Explorer links,
     demo triggers. Read these from app's /api/state and /api/events.

## Done = seen working
Use the test/ scripts (fake_ka.wav etc.) and headless Chrome to show:
- a Georgian voice turn calls a real tool
- hang-up then call back resumes with the same cart
- an OTP verify mid-call is acknowledged by voice

Commit in voice/ only. Report what works and what you did not observe. Don't push or publish.
Work on your own; log choices in DECISIONS.md here; don't wait for Gaioz.
