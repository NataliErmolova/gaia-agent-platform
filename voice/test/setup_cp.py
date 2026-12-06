"""Test precondition for the call tab (UC4): the shopper is signed in to Zoommer through the control plane, as the assistant
chat in the same modal would have done. Runs Zoommer's OAuth login exactly like the voice login does (control-plane login
card -> Zoommer texts a code -> the login form). Usage: APP_URL=... ZOOMMER_URL=... .venv/bin/python test/setup_cp.py"""
import asyncio
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import adapters as A  # noqa: E402


async def main():
    s = await A.api("GET", "/state")
    if s.get("linked"):
        print("already linked"); return
    n0 = len(s.get("sms") or [])
    await A.api("POST", "/identity/start", {})
    s = await A.api("GET", "/state")
    url = next((c.get("url") for c in reversed(s.get("chat") or []) if c.get("card") == "login" and c.get("url")), None)
    if not url:
        sys.exit("no login card in /api/state chat")
    async with A.http().post(f"{A.ZOOMMER}/v1/Users/generate-and-send-otp", json={"address": A.CP_PHONE, "purpose": "oauth"}) as r:
        await r.read()
    code = None
    for _ in range(20):
        await asyncio.sleep(0.5)
        sms = (await A.api("GET", "/state")).get("sms") or []
        m = next((re.search(r"\b(\d{6})\b", x.get("text", "")) for x in reversed(sms[n0:]) if re.search(r"\b\d{6}\b", x.get("text", ""))), None)
        if m:
            code = m.group(1); break
    if not code:
        sys.exit("no OTP SMS arrived")
    A.SESSIONS[A.CP_PHONE] = {"call_id": "setup", "login_url": url}
    print(await A.oauth_decision(A.CP_PHONE, code))
    print("linked:", (await A.api("GET", "/state")).get("linked"))
    await A.http().close()


asyncio.run(main())
