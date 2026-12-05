# Keeping the agent's mistakes to a minimum

The Control Tower guarantees mistakes never reach money or users. This page is about the other half: making the agent
wrong less often. Two ideas: **give the AI fewer chances to be wrong**, and **measure its mistakes so every change is
shown to reduce them**.

## 1. Take risky decisions away from the AI

| Instead of the AI... | Code does it | Where |
|---|---|---|
| doing arithmetic | `quote_installment` returns monthly + total; offers carry `total` = price + delivery | `InstallmentMath`, `OfferBuilder` |
| writing numbers or statuses | Messages are templates: `"{offer.name} costs {offer.total}"`; code fills real values | `send_message` |
| interpreting TBC status codes | Codes 0–13 arrive as words ("Signed, waiting for the merchant to confirm") | `InstallmentStatuses` |
| deciding which products are allowed | The mandate filter removes them before the AI sees the list | `MandateFilter` |
| building bank requests | Amount, merchant, card token and `priceTotal` are built from verified data | `_request` in the pipeline |

The biggest single reduction is templates: a wrong price becomes **impossible**, not just caught.

## 2. Code decides the order of steps; the AI does judgement

- At each stage only the tools that make sense are offered (`next` in every tool result). Before a choice, there is
  no payment tool; before payment is verified, `{payment.status}` renders "not confirmed by TBC yet".
- Tool arguments have strict shapes: reasons are a fixed list of kinds, terms are whole numbers, IDs must exist.
- The AI does what only an AI can do: understand the request, compare options, write to the user.

## 3. Correct, fresh facts every turn

- The agent calls `get_context` at the start of every turn: mandate, shortlist, choice, quoted terms, and the latest
  **verified** bank state in words. It never relies on what it remembers from earlier in the conversation, which is
  where the lucky "paid" guess came from.
- Merchant text is wrapped as untrusted data with an explicit note.
- Short, focused instructions per step (`agent/prompts/`).

## 4. Pre-check before acting

`precheck(tool, args)` runs the exact same rules without doing anything and without opening an incident. The agent
always prechecks `create_payment` and `create_installment`, and fixes problems before acting. A `precheck_required`
fix template makes this mandatory for any tool that keeps failing.

## 5. Measure, and only release changes that reduce mistakes

- **Every caught mistake becomes an eval case** when its fix is approved: a growing set of tricky situations taken
  from real incidents. `POST /api/eval-cases/run` re-checks that all of them are still blocked.
- **Every change** to prompts, tools or the model runs through the eval runner (`agent/evals`): saved cases plus
  scripted scenarios, reporting errors per 100 actions by rule. If it's worse than the baseline, it doesn't ship.
- **The same suite picks the AI model.** The provider isn't decided yet; when it is, each candidate runs through the
  suite and we choose by measured mistake rate.

## The honest framing

An AI model can't be made perfect. Our answer has two layers:

- **Fewer mistakes:** design and measurement reduce how often the agent is wrong.
- **No harm:** the Control Tower guarantees the remaining mistakes never cost anyone anything.
