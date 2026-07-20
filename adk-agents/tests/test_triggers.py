"""Tests for Pub/Sub push decoding and event routing."""

from __future__ import annotations

import base64
import json

import pytest

from orchestrator.triggers import (
    CAMPAIGN_PUBLISHED,
    INVESTMENT_CONFIRMED,
    InvalidPushError,
    decode_push,
    route_event,
)


def _push(envelope: dict) -> dict:
    data = base64.b64encode(json.dumps(envelope).encode()).decode()
    return {"message": {"data": data, "messageId": "1"}, "subscription": "sub"}


def test_decode_push_roundtrip():
    envelope = {"type": CAMPAIGN_PUBLISHED, "data": {"campaignId": "c1"}}
    assert decode_push(_push(envelope)) == envelope


def test_decode_push_missing_message():
    with pytest.raises(InvalidPushError):
        decode_push({})


def test_decode_push_bad_base64():
    with pytest.raises(InvalidPushError):
        decode_push({"message": {"data": "!!!not-base64!!!"}})


def test_route_campaign_from_data():
    flow, state = route_event({"type": CAMPAIGN_PUBLISHED, "data": {"campaignId": "c1"}})
    assert flow == "campaign"
    assert state == {"campaignId": "c1", "flow": "new_campaign"}


def test_route_investment_from_data():
    flow, state = route_event({"type": INVESTMENT_CONFIRMED, "data": {"investmentId": "i9"}})
    assert flow == "investment"
    assert state == {"investmentId": "i9", "flow": "new_investment"}


def test_route_falls_back_to_subject():
    flow, state = route_event({"type": CAMPAIGN_PUBLISHED, "subject": "camp_42", "data": {}})
    assert state["campaignId"] == "camp_42"


def test_route_unknown_type_returns_none():
    assert route_event({"type": "fundos.something.else", "data": {}}) is None


def test_route_missing_id_raises():
    with pytest.raises(InvalidPushError):
        route_event({"type": CAMPAIGN_PUBLISHED, "data": {}})
