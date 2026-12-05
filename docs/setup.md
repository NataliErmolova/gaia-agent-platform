# Setup

Everything runs locally. Nothing needs credentials by default: card payments and installments run on simulators, the
store is in memory, and the agent uses a deterministic scripted provider instead of an LLM.

## Prerequisites

| Tool | Version | Used for |
|---|---|---|
| Docker | any recent | Runs the .NET 10 SDK (`scripts/dotnet`), optional Postgres. **No .NET install on the host.** |
| uv | 0.5+ | Python 3.12 environment for the agent |
| Node.js | 20+ | Dashboard |

## 1. Control Tower (C#)

From the repo root:

```bash
scripts/dotnet test               # 37 xUnit tests
scripts/run-control-tower         # API + MCP on http://localhost:5080 (reads control-tower/.env if present)
curl localhost:5080/health        # {"status":"ok","payments":"simulated","installments":"simulated","store":"inmemory"}
```

`scripts/dotnet` runs any `dotnet` command inside the official SDK image with the `control-tower/` folder mounted;
NuGet packages are cached in the Docker volume `gaia-nuget`.

### Configuration

Copy `control-tower/.env.example` to `control-tower/.env` (never commit `.env`). Environment variables override
`appsettings.json`; `__` means a nested key.

| Variable | Default | Meaning |
|---|---|---|
| `Store` | `InMemory` | `InMemory` or `Postgres` |
| `ConnectionStrings__Postgres` | | e.g. `Host=localhost;Port=5432;Database=gaia;Username=gaia;Password=...` |
| `Gateways__Payments` | `Simulated` | `Simulated` or `Flitt` |
| `Gateways__Installments` | `Simulated` | `Simulated` or `Tbc` |
| `Flitt__MerchantId`, `Flitt__SecretKey` | | Flitt test merchant (public test values are in Flitt's docs) |
| `Tbc__ApiKey`, `Tbc__ApiSecret`, `Tbc__MerchantKey`, `Tbc__BaseUrl` | base `https://test-api.tbcbank.ge` | TBC Online Installments sandbox (your app at myapps.tbcbank.ge) |
| `ControlTower__BreakerThreshold` | `2` | Same rule + merchant + capability this many times… |
| `ControlTower__BreakerWindowMinutes` | `60` | …within this window pauses the capability |
| `Poller__Enabled`, `Poller__IntervalSeconds` | `true`, `3` | Bank status poller |
| `Cors__Origins` | `http://localhost:3200,http://devbox-natali:3200` | Dashboard origins |
| `Catalog__Path` | `config/catalog.json` (found automatically) | Seed catalog |

### Postgres (optional)

```bash
docker run -d --name gaia-postgres -e POSTGRES_USER=gaia -e POSTGRES_PASSWORD=change-me -e POSTGRES_DB=gaia \
  -p 5432:5432 postgres:16-alpine
Store=Postgres ConnectionStrings__Postgres="Host=localhost;Port=5432;Database=gaia;Username=gaia;Password=change-me" \
  scripts/run-control-tower
```

Tables are created on startup (see [data-model.md](data-model.md#postgres-layout)). The audit table refuses updates
and deletes.

### Live TBC / Flitt

Set `Gateways__Installments=Tbc` with your TBC credentials, or `Gateways__Payments=Flitt` with the Flitt test merchant.
Flitt callbacks need a public URL (cloudflared or ngrok) pointing at `/callbacks/flitt`; saved-card charges need a
`rectoken` from a first purchase. See [tbc-integration.md](tbc-integration.md) for what works in each sandbox.

### Docker image

`control-tower/Dockerfile` builds a runtime image of the API (port 5080).

## 2. Agent (Python)

```bash
cd agent
uv sync
uv run pytest                                                # 16 tests, fake Control Tower, no server needed

# with the Control Tower running on :5080
uv run gaia-agent demo --method card                         # creates a mandate, runs the agent, plays the user's phone
uv run gaia-agent demo --method installment --mistakes term,paid
uv run gaia-agent demo --method card --auto-buy-limit 100 --reject
uv run gaia-agent run --mandate man_123                      # run on an existing mandate

uv run gaia-evals                                            # saved cases still blocked + error rate vs baseline
uv run gaia-evals --with-mistakes                            # every injected mistake must be caught and corrected
```

Deliberate mistakes (scripted provider, for demos): `cheapest`, `worse_deal`, `injection`, `paid`, `term`, `number`.

| Variable | Default | Meaning |
|---|---|---|
| `CONTROL_TOWER_URL` | `http://localhost:5080` | MCP at `/mcp`, REST at `/api` |
| `LLM_PROVIDER` | `scripted` | `scripted`, `anthropic` or `openai` |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`, `OPENAI_BASE_URL` | | Only needed for that provider |
| `LLM_MODEL` | | Model id for the chosen provider |

No key is stored in the repo; the provider is still to be decided (see [roadmap.md](roadmap.md)).

## 3. Dashboard (Next.js)

```bash
cd dashboard
npm install
npm run dev                      # http://localhost:3200
npm run build && npm start       # production build, port 3200
```

`NEXT_PUBLIC_API_URL` (default `http://localhost:5080`) is the Control Tower URL **as the browser reaches it**, and it
is baked in at build time. If you open the dashboard from another machine (e.g. `http://devbox-natali:3200`), build it
with `NEXT_PUBLIC_API_URL=http://devbox-natali:5080` and make sure that origin is in `Cors__Origins`.

## 4. A full walkthrough

```bash
scripts/run-control-tower                                   # terminal 1
cd dashboard && npm run dev                                 # terminal 2, open http://localhost:3200
cd agent && uv run gaia-agent demo --method card --mistakes cheapest      # terminal 3
cd agent && uv run gaia-agent demo --method installment --mistakes cheapest
```

What you see:

1. Run 1: the false "cheapest" is blocked (R04, R16); the agent corrects itself and the purchase completes.
2. Run 2: the same mistake again → the breaker pauses **Product choice** and the run stops cleanly.
3. **Approvals** shows one card: the evidence, the proposed rule (`precheck_required`), the replay result.
4. Approve it (type an operator name first). The breaker lifts, the incidents become eval cases.
5. `uv run gaia-agent demo --method installment --mistakes term,paid`: a wrong term (R09) and an early "paid"
   (R12) are blocked, the user's signature is simulated, the loan is disbursed, and the final message cites TBC's
   verified status.
6. **Audit log** → verify the chain.

## 5. Documentation bundle

```bash
uv run --with markdown --with playwright==1.55.0 python scripts/build-docs.py   # writes ../gaia-platform-docs.html/.pdf
```

The Playwright version must match the Chromium build installed on the machine (`playwright install chromium` otherwise).

## Ports

| Service | Port |
|---|---|
| Control Tower API + MCP | 5080 |
| Dashboard | 3200 |
| Postgres (optional) | 5432 |
