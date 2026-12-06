"""A stand-in control plane for testing the call tab while the real one (one shared demo shopper) is busy.
It speaks the same wire shapes voice uses: /mcp/zoommer (UCP: search/get/lookup/cart/checkout), /mcp/pay (request_payment,
get_payment_status), /api/state, /api/events (SSE), /api/otp, /api/approve, /api/identity/start. Behaviour copied from the
real one for UC4: over 200 GEL -> requires_escalation + an SMS with code and zoommer.ge/ok/NNNN; the phone confirm (/api/otp
kind approve) -> chat card 'receipt' with the same payment_id; reject -> chat_update approve 'rejected'.
Fake data: two catalogue items with the mock's real ids/prices. usage: .venv/bin/python test/fake_cp.py [port]"""
import asyncio
import json
import random
import secrets
import sys
import time

from aiohttp import web

PHONE = "+995555123456"
CAT = {"52563": ("Google Pixel 10A 5G 8/128GB Obsidian", 144900), "49989": ("Google Pixel 10 5G 12/128GB Obsidian", 199900)}
S = {"payments": [], "sms": [], "chat": [], "carts": {}, "checkouts": {}, "codes": {}}
SUBS = set()


def now():
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())


def emit(e):
    for q in list(SUBS):
        q.put_nowait(e)


def sms(text, kind="otp"):
    m = {"id": "sms_" + secrets.token_hex(4), "at": now(), "to": PHONE, "from": "Zoommer", "text": text, "kind": kind}
    S["sms"].append(m)
    emit({**m})  # real CP: {kind:'sms', ...m} -> m.kind wins


def chat(e, update=False):
    if not update:
        e = {"id": "c_" + secrets.token_hex(4), "at": now(), **e}
        S["chat"].append(e)
    emit({"kind": "chat_update" if update else "chat", **e})
    return e


def product(pid):
    t, p = CAT[pid]
    return {"id": pid, "title": t, "price_range": {"min": {"amount": p}}, "description": {"plain": t},
            "variants": [{"id": pid, "title": t, "price": {"amount": p, "currency": "GEL"}, "availability": {"available": True}}]}


def cart_of(cid):
    c = S["carts"][cid]
    return {"id": cid, "line_items": [{"item": {"id": i, "title": CAT[i][0], "price": CAT[i][1]}, "quantity": q} for i, q in c]}


def ucp(name, a):
    if name == "search_catalog":
        q = (a.get("catalog") or {}).get("query", "").lower()
        hits = [product(i) for i, (t, _) in CAT.items() if any(w in t.lower() for w in q.split())] or [product(i) for i in CAT]
        return {"products": hits}
    if name == "get_product":
        pid = str((a.get("catalog") or {}).get("id"))
        return {"product": product(pid)} if pid in CAT else {"messages": [{"type": "error", "code": "not_found"}]}
    if name == "lookup_catalog":
        return {"products": [product(i) for i in (a.get("catalog") or {}).get("ids", []) if i in CAT]}
    if name in ("create_cart", "update_cart"):
        cid = a.get("id") or "cart_" + secrets.token_hex(6)
        S["carts"][cid] = [(str(l["item"]["id"]), l.get("quantity", 1)) for l in a["cart"]["line_items"] if str(l["item"]["id"]) in CAT]
        return cart_of(cid)
    if name == "get_cart":
        return cart_of(a["id"]) if a.get("id") in S["carts"] else {"messages": [{"type": "error", "code": "not_found"}]}
    if name == "create_checkout":
        cid = a["checkout"]["cart_id"]
        if cid not in S["carts"]:
            return {"messages": [{"type": "error", "code": "not_found"}]}
        k = "chk_" + secrets.token_hex(6)
        c = cart_of(cid)
        total = sum(l["item"]["price"] * l["quantity"] for l in c["line_items"])
        S["checkouts"][k] = {**c, "id": k, "status": "ready_for_complete", "totals": [{"type": "total", "amount": total}]}
        return S["checkouts"][k]
    return {"messages": [{"type": "error", "code": "unknown_tool"}]}


def pay(name, a):
    if name == "request_payment":
        chk = S["checkouts"].get(a.get("checkout_id"))
        if not chk:
            return {"status": "error", "message": "unknown checkout"}
        total = chk["totals"][0]["amount"]
        p = {"id": "pay_" + secrets.token_hex(4), "status": "requires_escalation", "amount": total, "checkout_id": chk["id"], "rail": a.get("rail", "flitt"),
             "items": [{"id": l["item"]["id"], "title": l["item"]["title"]} for l in chk["line_items"]]}
        if total <= 20000:
            p["status"], p["order_id"] = "paid", str(random.randint(100000, 999999))
            S["payments"].append(p)
            chat({"role": "card", "card": "receipt", "payment_id": p["id"], "amount": total, "order_id": p["order_id"], "rail": p["rail"]})
            return {"payment_id": p["id"], "status": "paid", "order_id": p["order_id"]}
        link = f"zoommer.ge/ok/{random.randint(1000, 9999)}"
        p["confirm"] = {"link": link, "expires_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 300))}
        p["card"] = chat({"role": "card", "card": "approve", "payment_id": p["id"], "state": "sms", "amount": total, "items": p["items"], "link": link})["id"]
        code = f"{random.randint(0, 999999):06d}"
        S["codes"][p["id"]] = code
        S["payments"].append(p)
        sms(f"Zoommer: დაადასტურეთ {total / 100:,.0f}₾ ({', '.join(i['title'] for i in p['items'])[:60]}). კოდი: {code} · {link}")
        return {"payment_id": p["id"], "status": "requires_escalation", "confirm": p["confirm"],
                "messages": [{"type": "error", "code": "requires_buyer_review", "content": f"A confirmation SMS with a code and a link ({link}) was sent to the user's phone; they confirm there."}]}
    if name == "get_payment_status":
        p = next((x for x in S["payments"] if x["id"] == a.get("payment_id")), None)
        return {k: p[k] for k in ("id", "status", "amount")} if p else {"error": "unknown payment"}
    if name == "list_mandates":
        return []
    return {"error": f"fake control plane: {name} not implemented"}


async def mcp(req):
    b = await req.json()
    name, a = b["params"]["name"], b["params"].get("arguments") or {}
    out = (ucp if req.path.endswith("zoommer") else pay)(name, a)
    return web.json_response({"jsonrpc": "2.0", "id": b.get("id"), "result": {"structuredContent": out, "content": [{"type": "text", "text": json.dumps(out)}]}})


async def state(_):
    return web.json_response({"phone": PHONE, "linked": True, "card": {"masked": "444455XXXXXX6666"}, "payments": S["payments"], "sms": S["sms"],
                              "chat": S["chat"], "mandates": [], "fake": True})


async def otp(req):
    b = await req.json()
    p = next((x for x in S["payments"] if x["id"] == b.get("id")), None)
    if not p or p["status"] != "requires_escalation":
        return web.json_response({"error": "not waiting for a code"})
    if str(b.get("code")) != S["codes"].get(p["id"]):
        return web.json_response({"error": "wrong code"})
    await asyncio.sleep(1.5)  # settlement
    p["status"], p["order_id"] = "paid", str(random.randint(100000, 999999))
    ap = next(c for c in S["chat"] if c["id"] == p["card"])
    ap["state"] = "paid"
    chat(ap, update=True)
    chat({"role": "card", "card": "receipt", "payment_id": p["id"], "amount": p["amount"], "order_id": p["order_id"], "rail": p["rail"]})
    sms(f"Zoommer: გადახდილია {p['amount'] / 100:,.0f}₾ · შეკვეთა #{p['order_id']}", "receipt")
    return web.json_response({"status": "paid", "payment_id": p["id"], "order_id": p["order_id"]})


async def approve(req):
    b = await req.json()
    p = next((x for x in S["payments"] if x["id"] == b.get("payment_id")), None)
    if not p or p["status"] != "requires_escalation":
        return web.json_response({"error": "not waiting for approval"})
    if b.get("approve") is False:
        p["status"] = "rejected_by_user"
        ap = next(c for c in S["chat"] if c["id"] == p["card"])
        ap["state"] = "rejected"
        chat(ap, update=True)
    return web.json_response({"ok": True})


async def events(req):
    r = web.StreamResponse(headers={"content-type": "text/event-stream"})
    await r.prepare(req)
    q = asyncio.Queue()
    SUBS.add(q)
    try:
        await r.write(b": hi\n\n")
        while True:
            try:
                e = await asyncio.wait_for(q.get(), 15)
                await r.write(f"data: {json.dumps(e, ensure_ascii=False)}\n\n".encode())
            except asyncio.TimeoutError:
                await r.write(b": k\n\n")
    finally:
        SUBS.discard(q)
    return r


async def ok(_):
    return web.json_response({"ok": True})


app = web.Application()
app.add_routes([web.post("/mcp/zoommer", mcp), web.post("/mcp/pay", mcp), web.get("/api/state", state), web.get("/api/events", events),
                web.post("/api/otp", otp), web.post("/api/approve", approve), web.post("/api/identity/start", ok), web.get("/api/audit", lambda _: web.json_response([]))])
if __name__ == "__main__":
    web.run_app(app, host="100.80.255.1", port=int(sys.argv[1]) if len(sys.argv) > 1 else 3247)
