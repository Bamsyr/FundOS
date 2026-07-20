"""FastAPI surface for the ADK orchestrator.

Exposes the *exact* external contract of the TypeScript orchestrator
(apps/orchestrator/src/main.ts) so a future caller (Pub/Sub push, api-gateway)
can be pointed here transparently during the strangler cutover:

    POST /orchestrate/campaign   { "campaignId": "..." }
    POST /orchestrate/investment { "investmentId": "..." }
    GET  /health
    GET  /ready

Each endpoint drives an ADK `Runner` over the matching deterministic
`Workflow` flow and returns the accumulated step outputs.
"""

from __future__ import annotations

import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request, Response
from google.adk.runners import Runner
from google.genai import types
from pydantic import BaseModel

from orchestrator.flows import new_campaign_flow, new_investment_flow
from orchestrator.triggers import InvalidPushError, decode_push, route_event
from shared.agent_client import aclose
from shared.session import APP_NAME, create_session_service
from shared.telemetry import setup_telemetry

_USER_ID = "system"
_START = time.time()

_session_service = create_session_service()
_campaign_runner = Runner(
    agent=new_campaign_flow, app_name=APP_NAME, session_service=_session_service
)
_investment_runner = Runner(
    agent=new_investment_flow, app_name=APP_NAME, session_service=_session_service
)

# Flow name (as returned by triggers.route_event) -> its runner.
_RUNNERS = {"campaign": _campaign_runner, "investment": _investment_runner}

# Keys seeded into the initial session state; everything else is a step output.
_TRIGGER_KEYS = {"campaignId", "investmentId", "flow"}


async def _run_flow(runner: Runner, initial_state: dict[str, Any]) -> dict[str, Any]:
    """Run a flow to completion and return the step outputs collected in state."""
    session = await _session_service.create_session(
        app_name=APP_NAME, user_id=_USER_ID, state=initial_state
    )
    message = types.Content(role="user", parts=[types.Part(text="run")])
    async for _event in runner.run_async(
        user_id=_USER_ID, session_id=session.id, new_message=message
    ):
        # Steps write to state via EventActions; we only need the final state.
        pass

    updated = await _session_service.get_session(
        app_name=APP_NAME, user_id=_USER_ID, session_id=session.id
    )
    state = dict(updated.state) if updated else {}
    return {k: v for k, v in state.items() if k not in _TRIGGER_KEYS}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await aclose()


app = FastAPI(title="fundos-orchestrator (ADK)", lifespan=lifespan)
setup_telemetry(app)


class CampaignBody(BaseModel):
    campaignId: str


class InvestmentBody(BaseModel):
    investmentId: str


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "agent": APP_NAME,
        "version": "0.0.1",
        "uptime": round(time.time() - _START, 3),
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


@app.get("/ready")
async def ready() -> dict[str, str]:
    return {"status": "ready"}


@app.post("/orchestrate/campaign")
async def orchestrate_campaign(body: CampaignBody) -> dict[str, Any]:
    result = await _run_flow(
        _campaign_runner,
        {"campaignId": body.campaignId, "flow": "new_campaign"},
    )
    return {
        "status": "orchestration_completed",
        "campaignId": body.campaignId,
        "result": result,
    }


@app.post("/orchestrate/investment")
async def orchestrate_investment(body: InvestmentBody) -> dict[str, Any]:
    result = await _run_flow(
        _investment_runner,
        {"investmentId": body.investmentId, "flow": "new_investment"},
    )
    return {
        "status": "orchestration_completed",
        "investmentId": body.investmentId,
        "result": result,
    }


@app.post("/pubsub/push")
async def pubsub_push(request: Request) -> Response:
    """Pub/Sub push entrypoint: run the flow matching the delivered event.

    Status codes drive Pub/Sub's ack/retry: 204 acks (handled or intentionally
    ignored), 400 acks a malformed message (retrying can't help), 500 nacks so a
    transient flow failure is redelivered.
    """
    body = await request.json()
    try:
        envelope = decode_push(body)
        routed = route_event(envelope)
    except InvalidPushError:
        # Bad/unparseable payload — ack to stop redelivery loops.
        return Response(status_code=400)

    if routed is None:
        # Event type we don't orchestrate — ack and move on.
        return Response(status_code=204)

    flow_name, initial_state = routed
    await _run_flow(_RUNNERS[flow_name], initial_state)
    return Response(status_code=204)
