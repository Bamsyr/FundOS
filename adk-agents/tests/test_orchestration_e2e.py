"""End-to-end parity tests: the ADK orchestrator must match the observable
behaviour of the retired TS orchestrator (apps/orchestrator/src/main.ts) — same
HTTP contract and same flow step order — while adding the Pub/Sub trigger.

Agent HTTP calls are intercepted at the function boundary (the raw HTTP bridge
is covered separately in test_agent_client.py), so these tests need no network
and no GCP credentials.
"""

from __future__ import annotations

import base64
import json

import pytest
from fastapi.testclient import TestClient

from shared.settings import settings

_PORT_NAME = {
    settings.AGENT_INGESTION_URL: "ingestion",
    settings.AGENT_SCORING_URL: "scoring",
    settings.AGENT_MATCHING_URL: "matching",
    settings.AGENT_PROFILE_URL: "profile",
    settings.AGENT_RECOMMENDATION_URL: "recommendation",
    settings.AGENT_INVESTOR_CONFIDENCE_URL: "investor-confidence",
}


@pytest.fixture()
def client_and_calls(monkeypatch):
    calls: list[str] = []

    async def fake_invoke(base_url, input):
        calls.append(_PORT_NAME.get(base_url, base_url))
        return {"text": f"{_PORT_NAME.get(base_url)} ok"}

    monkeypatch.setattr("shared.tools.invoke_agent", fake_invoke)
    from orchestrator.app import app

    return TestClient(app), calls


def test_health_matches_ts_contract(client_and_calls):
    client, _ = client_and_calls
    body = client.get("/health").json()
    assert body["status"] == "ok"
    assert body["agent"] == "fundos-orchestrator"
    assert set(body) == {"status", "agent", "version", "uptime", "timestamp"}


def test_ready_matches_ts_contract(client_and_calls):
    client, _ = client_and_calls
    assert client.get("/ready").json() == {"status": "ready"}


def test_campaign_flow_contract_and_order(client_and_calls):
    client, calls = client_and_calls
    resp = client.post("/orchestrate/campaign", json={"campaignId": "camp_1"}).json()

    assert resp["status"] == "orchestration_completed"
    assert resp["campaignId"] == "camp_1"
    assert list(resp["result"]) == [
        "ingestion",
        "scoring",
        "investor_confidence",
        "matching",
        "recommendation",
    ]
    assert calls == ["ingestion", "scoring", "investor-confidence", "matching", "recommendation"]


def test_investment_flow_contract_and_order(client_and_calls):
    client, calls = client_and_calls
    resp = client.post("/orchestrate/investment", json={"investmentId": "inv_9"}).json()

    assert resp["status"] == "orchestration_completed"
    assert resp["investmentId"] == "inv_9"
    assert list(resp["result"]) == ["investor_confidence", "profile", "recommendation"]
    assert calls == ["investor-confidence", "profile", "recommendation"]


def test_pubsub_push_runs_campaign_flow(client_and_calls):
    client, calls = client_and_calls
    envelope = {"type": "fundos.campaign.published", "data": {"campaignId": "camp_2"}}
    body = {"message": {"data": base64.b64encode(json.dumps(envelope).encode()).decode()}}

    resp = client.post("/pubsub/push", json=body)
    assert resp.status_code == 204
    assert calls == ["ingestion", "scoring", "investor-confidence", "matching", "recommendation"]


def test_pubsub_push_unknown_event_is_acked_without_running(client_and_calls):
    client, calls = client_and_calls
    envelope = {"type": "fundos.something.else", "data": {}}
    body = {"message": {"data": base64.b64encode(json.dumps(envelope).encode()).decode()}}

    resp = client.post("/pubsub/push", json=body)
    assert resp.status_code == 204
    assert calls == []
