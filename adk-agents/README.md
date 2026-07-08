# FundOS ADK agents (Python)

Google **Agent Development Kit (ADK)** services for FundOS. This is the Python
side of the hybrid "Option C" architecture: the **orchestrator is rewritten in
ADK** while the nine TypeScript agents (`apps/agent-*`) are kept unchanged and
called over HTTP.

## Why this exists

The old TS orchestrator (`apps/orchestrator`) asked a Gemini LLM to *follow* a
fixed step order. The two flows are fully deterministic, so here they are modeled
natively as ADK `Workflow` graphs — ordering is guaranteed by the graph, not the
model, so there is no per-step LLM cost and every run is reproducible and
traceable.

```
POST /orchestrate/campaign   -> ingestion → scoring → investor-confidence → matching → recommendation
POST /orchestrate/investment -> investor-confidence → profile → recommendation
POST /pubsub/push            -> routes a Pub/Sub push event to the flow above
```

Each step POSTs the accumulated state to the matching TS agent's `/invoke` and
stores the result back in session state. The HTTP surface mirrors the old TS
orchestrator exactly (`/orchestrate/campaign`, `/orchestrate/investment`,
`/health`, `/ready`) so a future trigger (Pub/Sub push, api-gateway) can be
pointed here transparently.

## Layout

```
shared/
  settings.py        # env config (agent URLs, GCP, DB)
  agent_client.py    # httpx bridge to a TS agent's /invoke
  tools.py           # one step fn + FunctionTool per TS agent
  session.py         # Postgres-backed or in-memory ADK session service
orchestrator/
  flows.py           # HttpStepAgent + the two Workflow-graph flows
  agent.py           # root_agent for `adk web` / `adk run`
  app.py             # FastAPI: /orchestrate/*, /health, /ready
  __main__.py        # `python -m orchestrator` (uvicorn)
```

## Local development

Requires **Python 3.11–3.13** (google-adk does not yet support 3.14).

```bash
cd adk-agents
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env        # then fill GOOGLE_CLOUD_PROJECT if using Vertex
```

The flows call the TS agents, so those must be running first (from the repo
root, `pnpm dev` or start the individual `apps/agent-*`). Ports default to the
values in `apps/agent-*/src/main.ts` — see `.env.example`.

### Run the HTTP service

```bash
python -m orchestrator            # serves on $PORT (default 8181)

curl -X POST localhost:8181/orchestrate/campaign \
  -H 'content-type: application/json' -d '{"campaignId":"camp_123"}'
```

### Inspect the pipeline visually

```bash
adk web        # dev UI; select the "orchestrator" app (campaign flow)
```

To debug the investment flow in the dev UI, point `root_agent` in
`orchestrator/agent.py` at `new_investment_flow`.

## Status / next steps

- [x] Phase 1 — socle (settings, client, tools, session, server)
- [x] Phase 2 — `new_campaign_flow`
- [x] Phase 3 — `new_investment_flow`
- [x] Phase 4 — FastAPI router (`/orchestrate/*`, `/health`, `/ready`)
- [x] Phase 5 — `DatabaseSessionService` (FundOS Postgres) + OTel traces
- [x] Phase 6 — tests (respx) + isolated CI (`.github/workflows/adk-agents-ci.yml`)
- [x] Phase 8 — Pub/Sub push trigger (`POST /pubsub/push`) routing `fundos.campaign.published` / `fundos.investment.confirmed`
- [ ] Phase 7 — retire `apps/orchestrator` (TS) once parity is confirmed
- [ ] Deployment — Cloud Run (existing Terraform) vs Vertex AI Agent Engine (deferred)

Deployment target (Cloud Run via existing Terraform vs Vertex AI Agent Engine)
is deliberately deferred; the pilot runs locally first.
