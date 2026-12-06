# Every system in the e-commerce flow, starting at the AI assistant (2026-12-05)

The system types are general e-commerce knowledge. Georgian examples are **INFERRED / to verify per shop**, except where
we have evidence (TBC, BoG, Terabank installments from the grounding sources and Gaioz's real journeys).
The next step is to map real Georgian shops (Gorgia, Metromart, Zoommer, Alta, Veli.store…) onto this chain.

Each hop lists what it is, the kinds of system it can be, what data it holds, and how it talks to the next hop.

---

## 0. Customer entry points (before the shop)
- **What:** where the customer starts.
- **Systems:** Google search, Google Shopping, Facebook/Instagram ads, price comparison sites; and, newly, **external AI
  agents**: ChatGPT, Gemini, Perplexity, Claude.
- **Data:** none of the shop's own; they read what the shop publishes (web pages, product feeds, structured data).
- **Next hop:** link to the storefront, or an agent calls the shop's catalog via a feed, API, UCP or MCP. Most Georgian
  shops expose no agent API (INFERRED).

## 1. AI assistant / conversational layer
- **What:** the chat the customer talks to.
- **Systems:**
  - website chat widget: live chat (human), a rule-based chatbot, or an **LLM agent**. Vendors could be Tidio, LiveChat,
    Intercom, a local vendor, or custom-built;
  - Facebook Messenger, Instagram DM, WhatsApp Business (very common channel in Georgia — INFERRED);
  - call center + IVR (voice), possibly with a voice AI agent.
- **Data:** conversation history; needs read access to the catalog, stock, prices, order status, and FAQ/policies.
- **Next hop:** reads products from the catalog / search (hops 3–4); can hand the customer a product link or put items in
  the cart; hands over to a human operator when stuck.

## 2. Storefront (website + mobile app)
- **What:** the pages the customer sees: home, categories, product pages, banners.
- **Systems:** an e-commerce platform's front end: CS-Cart (Gorgia — from the TBC grounding scope), Magento/Adobe
  Commerce, WooCommerce (WordPress), OpenCart, Shopify, PrestaShop; or a **custom** front end (React/Next.js) on a
  headless backend. Mobile app (iOS/Android) on the same backend.
- **Data:** renders data from the catalog, prices, stock, promotions, reviews; tracking pixels (GA, Meta).
- **Next hop:** calls the platform backend / catalog API; sends the user to the cart.

## 3. Product catalog / product information (PIM)
- **What:** the master list of products: name, description, category, attributes (size, color, power), photos, brand,
  warranty, **Georgian + English (+ Russian) texts**.
- **Systems:** inside the e-commerce platform's database (most common for mid-size shops — INFERRED); or a separate PIM
  (Akeneo, Pimcore, custom); product master data often originates in the **ERP**.
- **Data:** product records, media, categories, SEO texts.
- **Next hop:** feeds the storefront, search, the AI assistant, marketplace/ads feeds (Google Merchant, Facebook catalog).

## 4. Search & recommendations
- **What:** site search, filters, "similar products", personalisation.
- **Systems:** the platform's built-in search, Elasticsearch/OpenSearch, Algolia, Meilisearch, or vector search for AI
  semantic search; recommendation engine (built-in or a vendor).
- **Data:** an index built from the catalog + prices + stock + behaviour data.
- **Next hop:** results go to the storefront or the AI assistant.

## 5. Pricing & promotions
- **What:** price lists, discounts, promo codes, campaign prices, loyalty points, **"0% installment" campaigns**.
- **Systems:** the platform's price/promo module; the ERP price lists; loyalty system.
- **Data:** base price, sale price, rules, validity dates.
- **Next hop:** prices into catalog, search, cart.

## 6. Inventory / stock
- **What:** how many items are where (warehouses, branches/stores).
- **Systems:** the **ERP / warehouse system** (in Georgia commonly ORIS, 1C, FINA, Microsoft Dynamics, SAP for large
  chains — INFERRED); synced to the platform on a schedule or in real time.
- **Data:** stock per SKU per warehouse/store, reservations.
- **Next hop:** availability to storefront, search, AI assistant, cart/checkout; reservation on order.

## 7. Cart
- **What:** chosen products, quantities, promo code, delivery estimate.
- **Systems:** the e-commerce platform's cart (session or customer account).
- **Data:** line items, totals, applied discounts.
- **Next hop:** checkout.

## 8. Customer account & identity
- **What:** login, saved addresses, order history, wishlist.
- **Systems:** the platform's accounts; social login (Google, Facebook); phone + SMS OTP; bank identity (e.g. TBC ID,
  BoG identity) is possible but rare (INFERRED).
- **Data:** name, phone, email, addresses, **personal number** (needed for installments, fiscal/warranty — INFERRED).
- **Next hop:** prefill checkout; CRM.

## 9. Checkout
- **What:** customer details, address, delivery method and slot, payment method choice, terms acceptance.
- **Systems:** the platform's checkout (with plugins per bank / delivery company).
- **Data:** the order draft: items, prices, delivery, payment choice.
- **Next hop:** creates the order in OMS (status "pending payment"), then sends the customer to the payment gateway or
  installment lender.

## 10. Payment gateway (card payments)
- **What:** takes the card payment.
- **Systems:** TBC E-Commerce (Checkout API `/v1/tpay/...` — grounded), BoG Payment Manager (grounded), Liberty Bank,
  Terabank, payment aggregators (e.g. Flitt / ex-Fondy, PayZe — INFERRED); Apple Pay / Google Pay through those gateways.
- **Data:** payment ID, status, amount; card data stays at the bank (PCI).
- **Next hop:** redirect customer back; **callback** to the shop's server (TBC callback URL, BoG `callback_url`);
  refunds go back through the gateway.

## 11. Installment / BNPL lender
- **What:** a loan for the cart instead of a card payment.
- **Systems (grounded / seen):**
  - **TBC Online Installment** — merchant creates application, customer goes to tbcganvadeba.ge (identification, income,
    documents, offer, contract); merchant polls status 0–13 and calls `confirm` at status 5. No callback.
  - **BoG** — Payment Manager with `payment_method: bog_loan | bnpl`; calculator modal on the shop page picks months
    first; callbacks. (Old standalone installment API deprecated.)
  - **Terabank** — partner shops only; customer journey: personal number + SMS, then **biometric** ID check via QR.
    No public merchant API found.
  - Others to check: Credo, Liberty, Space, MFOs (INFERRED).
- **Data:** application, credit decision, terms (months, monthly payment, down payment), contract.
- **Next hop:** status back to the shop (callback or polling); money disbursed to the merchant; customer signs.

## 12. Fraud / risk checks
- **What:** blocking fraud on cards and orders.
- **Systems:** 3-D Secure and bank fraud rules at the gateway; the shop's own manual checks (call-center call —
  INFERRED). For installments, the lender's credit scoring (Credit Info Georgia, Revenue Service checks — BoG grounded).
- **Next hop:** approve/decline back to payment and OMS.

## 13. Order management (OMS)
- **What:** the order record and its lifecycle: new → paid/approved → confirmed → picked → shipped → delivered →
  closed / cancelled / returned.
- **Systems:** the platform's order module; often pushed into the ERP; larger shops may have a separate OMS.
- **Data:** order, statuses, payment reference, installment session ID.
- **Next hop:** triggers notifications, warehouse picking, invoicing/fiscal receipt, delivery.

## 14. Confirmation & notifications
- **What:** "your order is received / approved / on the way".
- **Systems:** email (SMTP, Mailchimp/SendGrid), **SMS gateway** (local SMS providers — INFERRED), call-center
  confirmation call, push in the mobile app, Messenger/WhatsApp messages.
- **Next hop:** customer.

## 15. Invoicing & fiscal / accounting
- **What:** invoice, fiscal receipt, VAT, accounting entries.
- **Systems:** the ERP / accounting (ORIS, FINA, 1C — INFERRED), Revenue Service (rs.ge) integration, cash registers.
- **Next hop:** accounting; warranty card.

## 16. Warehouse & fulfilment
- **What:** pick, pack, hand over to delivery; or reserve for store pickup.
- **Systems:** ERP warehouse module or a WMS; store branches for click-and-collect.
- **Next hop:** delivery.

## 17. Delivery / logistics
- **What:** getting the item to the customer.
- **Systems:** own fleet; courier companies; Glovo / Wolt for fast items (INFERRED per shop); tracking pages/SMS.
- **Data:** delivery slot, address, tracking status, proof of delivery.
- **Next hop:** delivered status back to OMS; installment disbursement may wait on confirmation (TBC confirm step).

## 18. Post-purchase: support, returns, refunds, warranty
- **What:** questions about the order, returns (Georgian consumer law applies — to ground), refunds, warranty repairs,
  complaints.
- **Systems:** call center, the chat/AI assistant again, helpdesk/ticketing (Zendesk, Freshdesk, custom), service
  center for warranty; refund via the gateway (card) or **loan cancellation/adjustment with the lender** (TBC: only
  cancel before disbursement; BoG: refund endpoint).
- **Next hop:** OMS, gateway/lender, ERP.

## 19. CRM, marketing & analytics (around everything)
- **What:** customer profiles, loyalty, campaigns, retargeting, reporting.
- **Systems:** CRM (Bitrix24 is common in Georgia — INFERRED; HubSpot, Salesforce), email/SMS marketing, Google
  Analytics, Meta pixel, BI dashboards.

---

## The chain in one line
External agent / search → **AI assistant** → storefront → catalog (PIM/ERP) + search + prices + stock → cart →
account → checkout → **payment gateway** or **installment lender** (+ fraud/credit checks) → OMS → notifications →
invoice/fiscal → warehouse → delivery → support/returns/refunds → CRM.

## Where AI agents can be (to verify per shop)
| Hop | Agent possible | Whose agent |
|---|---|---|
| 0 Entry | ChatGPT/Gemini shopping | customer's |
| 1 Assistant | website/Messenger AI chat | shop's |
| 3–6 Catalog, search, price, stock | AI search, recommendations, description writing | shop's |
| 9 Checkout | agent fills checkout for the customer | customer's or shop's |
| 10–12 Payment, installment, risk | credit scoring, fraud AI; installment helper | bank's |
| 14 Notifications | AI calls/messages | shop's |
| 17 Delivery | route optimisation | courier's |
| 18 Support | AI support agent, refund triage | shop's |
