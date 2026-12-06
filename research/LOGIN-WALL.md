# Login before checkout: do Georgian shops need it?

Fetched and observed on 2026-12-05.

How the shops were checked:
- Public pages only, in real Chrome on the Mac (Georgian IP), driven by Playwright.
- Each check stopped at the first form asking for personal data. Nothing was submitted, and no account or order was created.
- Screenshots and text dumps are in `research/login-wall/`, named `<shop>-*.png` and `<shop>.w2.txt` / `<shop>.w3.txt`.
- Alta, Tegeta and Dressup come from `DISCOVERY-CART.md`.

Labels: **INFERRED** means a reasoned guess, not observed. **UNVERIFIED** means not checked.

## 1. Survey: login wall or guest checkout?

| Shop | Login before checkout? | What it asks for, and when | Payment options seen | Evidence |
|---|---|---|---|---|
| **Alta** (alta.ge) | **Yes** | The cart works as a guest. "Next page" opens a login modal (phone OTP or email) | Card, bank installments (BoG, TBC, Credo), splitting, BOG PLUS points, invoice. Cash on delivery UNVERIFIED | `discovery-cart/alta-checkout2.png` |
| **Tegeta Motors** (shop.tegetamotors.ge) | **Yes** | The cart works as a guest, but there is no checkout button until you sign in or register (separate SSO) | Card logos (Visa, MC, Amex); BoG installment modal code in the page | `discovery-cart/tegeta-cart.png` |
| **Zoommer** (zoommer.ge) | **Yes** | Clicking "ყიდვა" (buy) on the product page opens an auth modal straight away: login by phone number (SMS code) or email, or Google | Installment price "თვეში 201.4 ₾-დან" (from 201.4 ₾ a month) shown. The rest is behind the login | `login-wall/zoommer-w3-2.png` |
| **Gorgia** (gorgia.ge) | **Yes** | The cart works as a guest. "შეკვეთის განთავსება" (place order) opens an auth modal (email + password, or Google, or register) | Payment methods are on a separate page; not reached | `login-wall/gorgia-5checkout.png` |
| **Megatechnica** (megatechnica.ge) | **Yes** | The cart works as a guest. "იყიდე" (buy) opens an auth modal (email + password, Facebook, or register) | Card, "buy with crypto", BoG installments, TBC online installments, Credo, PLUS points, Tax Free | `login-wall/megatechnica-4cart.png`, `megatechnica.w3.txt` |
| **Extra.ge** (marketplace) | **Yes** | Clicking "ყიდვა" (buy) opens "login or register": phone or email, Gmail or Facebook, with individual or legal-entity tabs | Installment line "12 ₾-დან თვეში" (from 12 ₾ a month); delivery from 8 ₾ | `login-wall/extra-w3-1.png` |
| **iCity / Apple City** (icity.ge) | **No: guest checkout** | Cart, then "შეკვეთის გაფორმება" (place order), then a WooCommerce form: individual or legal entity, first name, last name, phone, email, delivery address. Pickup from 4 branches or free delivery | **Bank of Georgia** card page ("you'll be taken to Bank of Georgia's secure page"), TBC installments, TBC splitting, BoG installments | `login-wall/icity-5checkout.png`, `icity.w2.txt` |
| **Dressup** (dressup.ge) | **No: guest checkout** | Per `DISCOVERY-CART.md` | see DISCOVERY-CART | `discovery-cart/` |
| iStore (istore.com.ge) | UNVERIFIED | The CS-Cart store has "Sign in / Create account". The add-to-cart click failed, so the cart stayed empty | footer "Supported by: Geopay" | `login-wall/istore-*.png` |
| Elit Electronics (ee.ge) | UNVERIFIED | Header shows "რეგისტრაცია / შესვლა" (register / log in). The script could not find a product link | — | `login-wall/ee.ge-1home.png` |
| Veli.store | UNVERIFIED | Cart page: "მიმდინარეობს ტექნიკური სამუშაოები" (site under maintenance) | — | `login-wall/veli-4cart.png` |
| Europroduct | UNVERIFIED | The cart URL returned a 404 page. The site notes the company is in reorganisation | — | `login-wall/europroduct-4cart.png` |
| Technopolis | n/a | technopolis.ge does not resolve. There is no Georgian Technopolis site | — | `out/technopolis.ge.log.txt` |
| mymarket.ge | not checked | Classifieds marketplace; most listings are contact-the-seller, not checkout | — | — |

Not done: Wolt and Glovo (app-first, and an account is required by design), and the Nikora and Spar online shops.

**Score: 6 of 8 checked shops require login before payment (Alta, Tegeta, Zoommer, Gorgia, Megatechnica, Extra). 2 allow guest checkout (iCity, Dressup).**

Pattern: most shops let a guest fill the cart and put the login wall at the moment of buying. Phone OTP is common (Alta, Zoommer, Extra). Password plus Google or Facebook is the other variant.

Side finding: Zoommer's cookie banner shows "თანახმა ვარ, ზუმერმა ჩემი ინფორმაცია გამოიყენოს მარკეტინგული მიზნებისთვის" ("I agree to Zoommer using my information for marketing purposes"), and the toggle is **pre-switched on** (`zoommer-4cart.png`). The PDP law's direct-marketing article requires consent (section 3), so a pre-ticked box is weak consent (**INFERRED**). This shows that marketing data capture is a real motive.

Payment gateway: the only checkout form reached as a guest was iCity's. It names a redirect to Bank of Georgia's hosted page. No pay.flitt.com or TBC gateway URL was seen without entering personal data. Gateways behind the other login walls are UNVERIFIED.

## 2. Why shops put up login walls (sources)

| Claim | Verbatim quote | Source |
|---|---|---|
| Forced accounts cost sales | "18% The site wanted me to create an account" (reasons US shoppers abandoned, excluding those "just browsing") | https://baymard.com/lists/cart-abandonment-rate (fetched 2026-12-05) |
| Baymard's fix | "offer guest checkout, and cut unnecessary form fields." | same page |
| Many sites ask too early | "42% of sites ask users to create an account at the beginning of checkout or before users have placed their order" | https://baymard.com/research-articles/delayed-account-creation (fetched 2026-12-05) |
| Recommended model | "users should always be able to complete a 'guest checkout'" … "sites should save the option to create an account until after checkout is complete." … "provide 3–5 benefits of creating an account at the confirmation page." | same page |
| Abandonment survey | "24% of US internet shoppers have abandoned one or more shopping carts during the past quarter due solely to" forced registration (4,384 US adults, 2022) | https://baymard.com/research-articles/make-guest-checkout-prominent (fetched 2026-12-05) |
| 3DS moves fraud liability to the issuer | "If a cardholder disputes a 3DS payment as fraudulent, the liability typically shifts from you to the card issuer." | https://docs.stripe.com/payments/3d-secure/authentication-flow (fetched 2026-12-05) |
| …but only for fraud disputes | "If a customer disputes a payment for any other reason (for example, product not received), then the standard dispute process applies." Also: "Successful 3DS authentication doesn't guarantee liability shift." | same page |
| Accounts are themselves a fraud surface | "fraud has moved to other parts of the customer journey, particularly accounts." Stolen credentials let attackers "change payment methods, drain loyalty balances and lock customers out." | https://uk.signifyd.com/account-protection/ (fetched 2026-12-05) |
| Fake cash-on-delivery orders | Vendor blogs (India, MENA) cite return-to-origin rates of 25–40%. The usual fix is OTP or phone confirmation, or partial prepayment. **UNVERIFIED** secondary sources: rapidshyp.com, metaport.in | — |
| Value of retention | The "5% retention means 25–95% profit" line is not traceable to Bain. The original HBR "Zero Defections" (1990) covers one bank's branches. **No solid primary figure found** for accounts driving repeat purchases | — |

## 3. Georgian law: does anything require identifying the buyer?

**No rule found that requires a shop to make a buyer log in, register or prove identity for an ordinary card purchase.** The tax and cash-register rules (rs.ge) and personaldata.ge's e-commerce guidance were **not** fetched (UNVERIFIED).

| Rule | What it says | Source |
|---|---|---|
| Consumer Rights Law: information duties | The information duties name the **trader's** identity (Art. 5(1)(b), Art. 10(1)), not the consumer's | https://matsne.gov.ge/en/document/view/5420598 |
| Consumer Rights Law: ordering | Art. 12(2): the consumer "explicitly acknowledges that the placement of the order entails the obligation of the consumer to pay". If the trader skips this, "the consumer shall not be bound to pay." Art. 12(6): confirmation "in a durable medium". This needs a contact point (email or SMS), not an account | same |
| Consumer Rights Law: withdrawal | Art. 13(1): 14-day withdrawal right. The withdrawal form asks only for name, address and dates, so the law itself works with little buyer data | same |
| Personal Data Protection Law (2023): minimisation | Art. 4(1)(c): data processed "only to the extent necessary to achieve the respective legitimate purpose". This argues **against** forcing an account | https://matsne.gov.ge/en/document/view/5827307 |
| PDP Law: contract ground | Art. 5(1)(b): processing "necessary for the performance of a contract". This covers name, phone and address for delivery | same |
| PDP Law: marketing | Art. 12(1): "data may only be processed for direct marketing purposes with the consent of the data subject." So the marketing opt-in must be separate | same |
| AML law: who must identify customers | "Accountable persons" (banks, microfinance organisations, payment service providers, lenders) must identify and verify clients. Ordinary retailers are not listed. Identification is the bank's or the payment provider's job | https://matsne.gov.ge/en/document/view/4690334 (Art. 3/10 seen as search excerpts, not fetched directly) |
| Installments | The lending bank (BoG, TBC, Credo) identifies the borrower and checks affordability under NBG rules. The shop does not | NBG responsible-lending text UNVERIFIED |

Caveat: the matsne quotes came back through a fetch summariser. Spot-check them on matsne before citing them formally.

## 4. Conclusion

| Reason for the login wall | Kind | Solved by a verified payment layer (card + 3DS + bank, signed mandate)? |
|---|---|---|
| "Is this a real person with a real card?" (card fraud) | Payment trust | **Yes.** 3DS shifts fraud-chargeback liability to the issuer (Stripe quote), with exceptions |
| Fake or unpaid cash-on-delivery orders, prank orders | Payment trust | **Yes, if prepaid.** A paid order is not fake. Cash on delivery still needs phone OTP (**INFERRED**) |
| A verified phone number to call for delivery | Operations | Partly. Collect the phone at checkout; an OTP can stay without an account (**INFERRED**) |
| Installment eligibility | Payment / bank | Already the bank's job (the bank does KYC) |
| Marketing consent, CRM profile, retargeting (see Zoommer's pre-ticked toggle) | Relationship | **No.** Shops will want to keep this |
| Loyalty points (BOG PLUS, own points), order history | Relationship | No. These can attach after purchase |
| Warranty and returns lookup | Relationship / operations | No account needed. Order number + phone works, as iCity shows (**INFERRED**) |
| Legal requirement | — | **None found** (section 3). The PDP minimisation rule leans the other way |

**Realistic model ("buy first, account after") (INFERRED):**
1. The shopper or their AI assistant builds the cart as a guest. All surveyed shops already allow this.
2. At checkout, collect only phone, name and delivery address. Payment runs through Flitt with 3DS under the shopper-signed mandate. The verified payment replaces the "prove you're real" job of the login.
3. Confirm the order by SMS or email, as Consumer Law Art. 12(6) requires.
4. On the confirmation page, offer "save your details / get points / track warranty" as a one-tap account. The phone is already verified by an SMS code, so this follows Baymard's "3–5 benefits after checkout". Marketing consent stays a separate, unticked box (PDP Art. 12).
5. Cash on delivery and installments keep their own checks (OTP for cash on delivery, bank KYC for installments).

Pitch line: in Georgia the login wall is mostly a CRM tool, not a legal or payment necessity. Two big shops (iCity, Dressup) already sell without it. A verified payment layer removes the trust reason and leaves shops the relationship, captured after the sale.

**Not observed:**
- Whether iCity or Dressup orders actually complete as a guest (nothing was submitted).
- Gateways behind the login walls.
- Cash-on-delivery availability per shop.
- rs.ge fiscal rules.
- iStore, EE, Veli and Europroduct (blocked, broken or under maintenance).

No independent review agent was run on this report.
