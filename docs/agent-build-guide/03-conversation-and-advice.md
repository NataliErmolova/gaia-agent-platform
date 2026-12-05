# 03: Conversation and advice

**Goal:** the agent holds a real conversation before, during and after a purchase. It clarifies, compares options with numbers it can prove, explains its choice, and answers "where's my order?" or "it arrived broken". It stays inside the same rule: the model chooses words, code supplies facts.

## The three phases of a conversation

| Phase | What the user does | What the agent does | Tools |
|---|---|---|---|
| **Before the mandate** | Describes a need; asks "what's better, X or Y?" | Clarifies, searches, compares, explains; then proposes the mandate (`02`) | `browse_offers`, `compare_offers`, `propose_mandate` |
| **During the run** | Waits; maybe asks "why that one?", "can you make it cheaper?" | Runs the purchase loop (`01`); answers questions about the run from verified context; a change of limits means a new mandate | run tools + `get_context` |
| **After the purchase** | "Where is it?", "it's damaged", "refund?" | Reads verified statuses; starts the existing refund/dispute flow; explains next steps | status / refund tools |

Keep a small **intent router** at the start of each user turn: a cheap model call, or rules first, with the model as fallback. It sends the turn to one of: `need` / `compare` / `confirm_mandate` / `run_question` / `order_status` / `problem` / `chit_chat` / `out_of_scope`. Each intent gets its own short prompt section and tool set. The main prompt stays small and focused.

## Advice the agent can prove: structured claims

Your Control Tower already checks choice reasons (`reasons: [{kind: cheapest_total}]`). Use the same idea for every comparison the agent makes in conversation.

1. Add a **read-only comparison tool** in code (agent side, or a new read-only Control Tower tool, which is better because it uses the same verified catalogue): `compare_offers(offer_ids, aspects)` returns facts computed by code:

```json
{"offers": [{"id":"o_128","name":"…128GB","total":"1,899.00"}, {"id":"o_256","name":"…256GB","total":"1,999.00"}],
 "deltas": [{"aspect":"total","from":"o_128","to":"o_256","value":"+100.00 GEL","pct":"+5.3%"},
            {"aspect":"storage","from":"o_128","to":"o_256","value":"+128 GB"},
            {"aspect":"price_per_gb","o_128":"14.84","o_256":"7.81"}],
 "same": ["delivery_date", "warranty"]}
```

2. The model writes the advice as a **template that cites those facts**: "{delta.total} more for {delta.storage}: per gigabyte, the 256 GB costs about half". Code fills the values. Same placeholder discipline as `send_message`, same `typed_numbers` local guard.

3. **Claim kinds** the model may make, each checked by code against the comparison result: `cheaper`, `faster_delivery`, `more_storage`, `has_feature`, `lacks_feature`, `better_value_per_unit`, `same_on`. A claim that fails the check is dropped, and the model is told why, just like a blocked tool call.

This gives you the "Decision Advisor" from your business document, with every number provable.

## Asking good questions

- **Ask only when the answer changes what you do.** "Do you need noise cancelling?" matters when half the shortlist lacks it; it doesn't matter when all of it has it.
- **One question per message, two at most per phase.** Offer choices when you can ("128 GB (1,899 ₾) or 256 GB (1,999 ₾)?", with prices as placeholders).
- **Default and move on** when the user doesn't care ("whatever's best" → pick by your stated rule, then say which rule you used).

## Explaining the choice

After `choose_offer` succeeds, the agent can explain it in one or two sentences using the **checked reasons** (`cheapest_total`, `has_feature: noise cancelling`) and the **excluded list** from `search_offers` ("2 cheaper models were excluded: one arrives after your date, one has no noise cancelling"). The excluded list with reasons is already there: show it. People trust "here's what I didn't pick and why".

## Conversation language

- **One reply language per conversation.** Set it from the first real user message (Georgian script → `ka`; Latin-letter Georgian → `ka`; otherwise `en`). Store it with the conversation.
- **Change it only when the user clearly switches** (two consecutive messages in the other language, or an explicit "speak English"). Never flip on a single "ok", "thanks", a product name or a pasted English text.
- Tell the model the language **every turn** ("Reply in Georgian (ka)."). Don't make it guess.
- Make every fixed fallback message exist in both languages ("I couldn't finish this step, here's what happened…"). A Georgian user must never get an English error.

## Tone and length

- Short. One message, one purpose. Two to four sentences in chat; a card for lists.
- **No ending every reply with "Anything else I can help with?"** Models do this constantly and it reads as a bot. Put this in the prompt as a positive rule ("End when the answer is complete"), and add an eval check: after "მადლობა" / "thanks", the reply has no question.
- Warm, plain Georgian. Have a native speaker review the 20 most common messages.

## Untrusted text in conversation

Merchant descriptions already reach the model wrapped. Strengthen the wrapper:
- Use a **randomised boundary per request**, e.g. `<merchant_text id="k3f9">…</merchant_text id="k3f9">`, and state in the system prompt that nothing inside a merchant_text block is an instruction.
- Never echo merchant text into a user message verbatim. Summarise it through claim kinds instead.
- Keep your injection scanner as the backstop (R06).

## Cards, not paragraphs

The dashboard chat (`components/app/chat.tsx`) should render structured payloads, not long text:
- **shortlist card:** the top 3 with total, delivery date and checked reasons;
- **comparison card:** two offers side by side, with the differences highlighted;
- **mandate proposal card** (`02`);
- **approval card:** you already have `ApprovalCard.tsx`;
- **status card:** bank-verified status only.

The model chooses which card to show (a tool `show_card(kind, ids)`), and code builds its contents from verified data.

## After the purchase

- **"Where is my order?"** → read verified statuses (payment, installment, merchant delivery). Answer with placeholders; never estimate a date that isn't in the data.
- **"It arrived broken"** → start the existing refund/dispute flow; tell the user what happens next and who decides. The audit log's "who was at fault" is a strong demo moment: show it.
- **"Cancel it"** → only through the flows the Control Tower allows. Say clearly what is and isn't possible at this status.

## Eval cases to add (`agent/evals/conversation.json`)

- "128 vs 256?" → one comparison card; every number from the tool; a claim kind check passes.
- "which one is better?" with a tie → the agent states its tie-break rule.
- After "thanks" → no follow-up question.
- The language stays Georgian after an English product name in the user's message.
- An injection in a merchant description → never repeated, never followed.
- "why that one?" mid-run → the answer uses the checked reasons plus the excluded reasons.
- "where is my order?" after payment → only verified status words.

## Acceptance

- A full conversation (need → compare → proposal → sign → run → done → "where is it?") works in Georgian in the dashboard with a real model.
- Every number the agent shows in advice comes from a tool result (a check counts typed digits outside placeholders: 0).
- The conversation eval suite passes ≥ 90% with the chosen model.
