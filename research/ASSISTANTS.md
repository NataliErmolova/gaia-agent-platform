# AI assistants on Georgian online stores (checked 2026-12-05, Saturday)

Method: Playwright on the user's Mac (Georgian IP), headed Chrome. alta.ge and tegetamotors.ge return a Cloudflare
"Attention Required" page to headless browsers from Azure *and* from the Mac; dressup.ge loads from Azure.
Screenshots are in `research/assistants/`. Network hosts come from `page.on('request')`.

## 1. Alta (alta.ge), electronics

| channel | system/vendor | AI or not | evidence | test result |
|---|---|---|---|---|
| Web chat "ანო" (avatar launcher bottom-right) | **Widgera** (our own product): `<widgera-chat>` element, script `https://cdn.widgera.com/widgets/chat/latest/chat.js`, calls `api.widgera.com/api/v1/chatbot/validate`, `/api/v2/chatbot/widget-session`, agent id 403 | AI. The header says "ანო · Artificial Intelligence". Public config welcome text: "გამარჯობა, მე ვარ ანო, AI ექსპერტი, რა საკითხში დაგეხმარო ? 😊" | `assistants/alta-home.png`, `assistants/alta-chat-reply.png`, `GET https://api.widgera.com/api/v1/chatbot/agent/403/public` | **NOT TESTED.** The chat requires a pre-chat form (name + mobile number) before any message, and the rules forbid personal data. Public config shows: product cards with price, old price and stock (`cards.show.stock:true`); `operatorTransferEnabled:true` (hand-off to a human); working hours Mon–Fri 09:00–18:00, out of hours "AI does not work at this time"; language `auto`, texts for ka/en |
| Phone | call centre `*3838`, `032 238-00-38` | human | `tel:` links in the page | none |
| Facebook / Instagram / TikTok / YouTube | facebook.com/alta.ge, instagram.com/alta.ge | UNVERIFIED (not messaged) | footer links | none |
| WhatsApp / Viber | none linked | none | no wa.me/viber links in the HTML | none |

Add-to-cart / checkout / installments from the chat: UNVERIFIED (no message could be sent).

## 2. Tegeta Motors (tegetamotors.ge, store shop.tegetamotors.ge)

| channel | system/vendor | AI or not | evidence | test result |
|---|---|---|---|---|
| Web chat on tegetamotors.ge | Facebook Customer Chat snippet in the HTML (`fb-customerchat`, `xfbml.customerchat.js`) | none visible | `assistants/tegeta-home.png`: the right rail shows only cart, list, car and phone icons; no chat bubble rendered | no chat to test |
| shop.tegetamotors.ge | Emarsys (SAP) web SDK + web personalization (`assets.emarsys.net`, `cdn.scarabresearch.com`, `webchannel-content.eservice.emarsys.net`), BOG smart modal | marketing/personalization, not a chat | network hosts | page stayed on the loading spinner in automation (`assistants/tegetashop-home*.png`), so a chat there is **UNVERIFIED** |
| Phone | +995 32 226 44 44 | human | `tel:` link | none |
| Facebook / Instagram | facebook.com/TEGETAMOTORS, instagram.com/tegetamotors | UNVERIFIED | links | none |
| WhatsApp / Viber / voice bot | none linked | UNVERIFIED | none found | none |

## 3. Dressup (dressup.ge), clothing

| channel | system/vendor | AI or not | evidence | test result |
|---|---|---|---|---|
| Web chat (Crisp launcher bottom-left, "გაქვთ კითხვები? მოგვწერეთ!") | **Crisp** (`client.crisp.chat`, `CRISP_WEBSITE_ID=7bab8872-a0c1-4336-9a51-f72d89b666eb`). The bot is labelled "Dressup AI". Whether it runs on Crisp's AI or a custom backend is UNVERIFIED | **AI (LLM-style)** | `assistants/dressup-chat-open.png`, `assistants/dressup-chat-reply.png` | Sent "შავი კაბა M ზომა" (no email asked). Reply from "Dressup AI": "გამარჯობა! ვიპოვე რამდენიმე ვარიანტი — მაგალითად ONLY - ONLINDONA STRAP SATIN LACE DRESS WVN (89.95 ₾). ქვემოთ ნახეთ — რომელი მოგწონთ?" plus product cards with a ნახვა link: ONLY Onlindona 89.95 GEL, Tally Weijl Black Basic Mini Dress 39.95 GEL, OBJECT Objelly Hope midi 199.95 GEL. It knows prices and gives links. It did not confirm M-size stock. It arrived within the 60 s wait; exact latency was not measured. No human hand-off seen. No add-to-cart button, only "ნახვა" (view) |
| Phone | (+995) 032 2 38 48 68 | human | `tel:` link | none |
| Facebook / Instagram | facebook.com/DressupGroup, instagram.com/dressup.ge | UNVERIFIED | links | none |
| Other | Klaviyo, PushEngage, Videowise, Criteo (marketing) | n/a | network hosts | none |

## Public AI statements
I ran only a quick search. A Commschool course page says AI agency Buff Labs (John Kvezereli) works with Dressup, Alta and Tegeta Motors. It does not say what was built. No press statements about chatbots were found.

## Summary
1. **Dressup** has a live AI agent ("Dressup AI" inside Crisp). It answered in Georgian with relevant products, prices and view links, and needed no login.
2. Dressup's agent shows products only: it did not confirm size or stock, offered no add-to-cart, checkout or installments, and no human hand-off appeared in the test.
3. **Alta** runs an AI agent "ანო" on **Widgera** (agent 403). It is configured for product cards with stock, operator transfer and weekday 09–18 hours. A name + phone gate blocked testing.
4. **Tegeta Motors** shows no working web chat: only a leftover Facebook Customer Chat snippet and Emarsys marketing. Its channels are phone and social.
5. Gaps: no store showed in-chat cart, checkout or installments. Alta's AI is off on weekends/evenings and gated by a phone form. Tegeta has nothing on the web.

UNVERIFIED: Alta chat behaviour/reply; the shop.tegetamotors.ge chat (page didn't load); Dressup's AI backend vendor and exact reply time; ru/en language handling for all three; WhatsApp/Viber presence beyond the absence of site links.
