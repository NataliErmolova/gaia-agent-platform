# 01: A real tool-calling purchase loop

**Goal:** the model drives the purchase run by calling the Control Tower's MCP tools itself, one decision at a time. Code acts as a **guard and governor** around it, not as the script. The current `loop.py` behaviour stays available as `guided` mode.

## Why this design

A model that freely calls tools is more capable: it handles a price change, a sold-out item, a declined card or a budget hit without a hand-written branch for each. It is also more error-prone. The Control Tower already makes errors harmless, so let the model err, get blocked, read the real values and correct itself. That loop is your product's story, and a real model makes it real instead of staged.

Three pieces of code keep it reliable:
1. **The guard:** what the model may call right now, and pre-checking risky calls.
2. **The governor:** how long the run may go on, and spotting when it is stuck.
3. **The fallback:** when the model can't finish, hand over to `guided` steps from the current stage.

## Mode switch

- `--mode agent` (new, default for demos with a real model)
- `--mode guided` (today's `Agent.run` in `loop.py`, unchanged)
- `LLM_PROVIDER=scripted` keeps working with `guided` only.

Add `agent/src/gaia_agent/agentic.py` with `class AgenticRunner`. Reuse `ToolTransport`, `Violation`, `ToolResult`, `RunReport` and the hooks (`on_user_approval`, `on_signing`, `on_poll`, `on_step`) so the runner service and the dashboard work unchanged.

## The turn loop

One **run** = many **hops**. Each hop is one model call plus the tool calls it asks for.

```
start_run(mandate_id)                      # code does this, as today
loop:
    ctx = get_context()                    # fresh, verified snapshot every hop (keep this rule)
    tools = mcp_tools ∩ ctx.allowed_tools  # the model only SEES what is offered now
    reply = model(system, history_view, ctx_block, tools)
    if reply has tool calls:
        for call in reply.tool_calls:      # run them in order; stop the hop on the first block
            result = guard.execute(call)   # precheck → act → shape the result
            history.append(tool_result(call, result))
            if result.blocked: break
    else:
        # A text-only reply mid-run is a stall: nudge once, then fall back
    if run reached a final stage: break
    governor.check(...)                    # budget, repeats, no progress
```

Rules:
- **Fresh context every hop.** Put `get_context()` in its own clearly marked block at the end of the newest user turn (see "What the model sees"). Never rely on what the model remembers about money, stage or stock.
- **Only offered tools.** Build the `tools` list from `ctx["allowed_tools"]` (plus `get_context`, which the runner calls itself, so hide it from the model). An unoffered tool can't be called because the model never sees it. Keep your R01 as the backstop.
- **Code-owned arguments.** Strip `run_id` from every tool schema you show the model and add it in the guard, as `Agent.call` does today. Do the same for `idempotency_key`: build it in code (`{order_id}-card-{attempt}`), never let the model invent it.
- **Waiting is not the model's job.** For `ask_user` and `send_signing_link`, the guard runs the call, then the runner (not the model) waits for the user's tap or signature and for bank statuses, using the existing `wait_for_user`, polling and `wait_until_resumed` logic. When the wait ends, the next hop starts with the new context ("user approved", "installment status 8 confirmed"). Polling `get_payment_status` / `get_installment_status` in a loop is code, not model hops. The model only decides what to do with the final status.

## The guard (`guard.execute`)

```python
RISKY = {"choose_offer", "create_payment", "create_installment", "ask_user", "send_message", "share_buyer_data"}

async def execute(call):
    args = strip_model_owned(call.args) | code_owned_args(call.name)   # run_id, idempotency_key
    if call.name in RISKY:
        pre = await tools.call("precheck", {"run_id": run_id, "tool": call.name, "args": args})
        if not pre.allowed and not world_only(pre.violations):        # same rule as loop.checked()
            return blocked_result(pre, attempted=False)               # nothing happened, no incident
    if call.name == "send_message" or call.name == "ask_user":
        if typed_numbers(args["template" if call.name == "send_message" else "question"]):
            return local_block("Use placeholders for every number")    # keep loop.typed_numbers
    res = await tools.call(call.name, args)
    return shaped(res)
```

What the model gets back for a blocked call (keep it short and actionable):

```json
{"allowed": false, "blocked_by": [{"rule": "R04", "why": "Reason 'cheapest_total' is false",
  "real_data": "Cheapest eligible total is 179.00 GEL (Rioni Q30, offer_7)"}],
 "do_next": "Fix the call using real_data, or choose a different action."}
```

For an allowed call, return `result`, the new `stage` and `next` (the tools now offered). Never return raw HTTP errors to the model: map them to one line ("The Control Tower did not answer; try get_context again").

**Self-correction budget:** the same tool may be blocked at most 2 times in a row (your `max_retries`). On the 3rd block of the same tool, the governor takes over (below).

## The governor

Keep it pure code, no model calls:

| Limit | Default | When hit |
|---|---|---|
| Hops per run | 24 | Fall back to `guided` from the current stage |
| Tool calls per hop | 4 | Run the first 4; tell the model "one step at a time" |
| Same call repeated (same tool + same args hash) | 2 | Don't run it again; return "you already did this, the result was …" |
| Blocks on the same tool in a row | 3 | Fall back to `guided` for that step only |
| Hops with no stage change and no new tool | 4 | Fall back to `guided` |
| Wall-clock per run (excluding waiting for the user or the bank) | 120 s | Fall back to `guided` |

**Falling back** means: call `guided` step functions (`choose`, `pay_by_card`, `pay_by_installment`, `after_decline`) starting from the current `ctx["stage"]`, then hand control back to the model for the final message. Log every fallback as a `Step(note="fallback:<reason>")`, so evals count it. A run that needed a fallback is **not** a full success in evals.

## What the model sees each hop

Keep the beginning of the prompt identical across hops (it gets cached, so it's cheap and fast), and put everything that changes at the end:

1. **System prompt** (stable, see `04`).
2. **Tool definitions** (stable per stage; changes only when `next` changes).
3. **History:** previous hops' tool calls and results, **shaped**:
   - the newest hop's results in full;
   - older results shortened to their status line plus ids (e.g. `search_offers → 5 eligible, 5 excluded; offer ids: offer_1…offer_5`);
   - merchant text never repeated after the hop that first showed it.
4. **Current context block** (newest user turn), verified by the Control Tower:

```
<run_state stage="chosen" allowed_tools="ask_user,create_payment,create_installment,send_message">
mandate: {...compact...}
chosen_offer: {...}
verified_bank: {...}
budget_left: ...
</run_state>
What is the next step? Call exactly one tool, or reply DONE if the run is finished.
```

Use `compact_context()` as the base, but render it as tagged text, not a JSON dump of everything. The model reads tags reliably and you save tokens.

## Native tool calling

Use the provider's native tool calling, not "reply with JSON". With the Anthropic SDK:

```python
resp = client.messages.create(
    model=model, max_tokens=1024, system=SYSTEM,
    tools=[to_anthropic_tool(t) for t in offered],   # name, description, input_schema from MCP list_tools
    messages=history_view + [{"role": "user", "content": run_state_block}],
)
for block in resp.content:
    if block.type == "tool_use": ...                 # execute through the guard
```

`to_anthropic_tool` takes the MCP tool's `inputSchema`, removes `run_id` and `idempotency_key`, and keeps the descriptions (rewrite them per `04`). For OpenAI-compatible models, map to `tools=[{"type":"function", ...}]`. Keep one internal `ToolSpec` type and two small adapters (`providers/anthropic_provider.py`, `providers/openai_provider.py` already exist; extend them with a `tool_turn()` method next to the current judgement methods).

Settings: low temperature (0–0.3) for the purchase loop. Set `max_tokens` small (the model should call tools, not write essays). Prompt caching on the system prompt plus tools (Anthropic: `cache_control` on the last system block). That roughly halves latency on later hops.

## Messages to the user inside the loop

The model still writes **templates** through `send_message` / `ask_user`, exactly as now, with the same placeholders, the same R12/R13 checks and the same `typed_numbers` local guard. Add one thing to the system prompt: the purpose of the current message is clear from the stage (approval, signing, done, declined…). The model picks the moment and the wording; code fills every fact.

## Streaming to the dashboard

Emit one event per guard step (`tool`, `args summary`, `allowed`, `violations`, `stage`, `fallback?`), plus the model's short reason for each hop (ask for a one-line `reason` field in the tool input of `choose_offer`, or use a brief text block before the tool call). The live screen should show, side by side: **what the agent decided → what the Control Tower said → what happened**. That's the clearest proof the model is really deciding.

## Tests (pytest, using the existing fake Control Tower `tests/fake_ct.py`)

1. Clean run with a fake provider that returns a fixed tool sequence: completes, the same steps as `guided`.
2. The model calls an unoffered tool: it never reaches the transport (the tool wasn't in its list; if forced, the guard refuses).
3. A blocked `choose_offer` (R04) → the next hop's input contains `real_data` → a corrected call succeeds.
4. The same call repeated 3× → the governor stops it, the fallback runs, the report notes the fallback.
5. `create_payment` arguments never contain a model-supplied `idempotency_key` or `run_id`.
6. A decline → the model is offered installments (when the mandate allows) and asks the user. No blind retry (R21 never fires in agent mode with a well-behaved provider).
7. Hop budget exceeded → fallback, run still completes, outcome marked `completed_with_fallback`.

## Acceptance

- `gaia-agent demo --mode agent --provider anthropic --method card|installment` completes the clean scenario.
- All world-change scenarios (`declined`, `price_change`, `sold_out`, `split`, `bank_terms`) end with the same outcomes as `guided`, decided by the model. A fallback is allowed but counted.
- The dashboard shows the model's decisions and the Control Tower's verdicts live.
- `--mode guided` output is unchanged (run the existing tests).
