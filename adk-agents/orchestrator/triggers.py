"""Pub/Sub push trigger parsing and routing.

The FundOS services publish CloudEvents-style envelopes (see
packages/events/src/envelope.ts) to topics such as `fundos.campaign.published`
and `fundos.investment.confirmed` (packages/events/src/topics.ts). A Pub/Sub
*push* subscription delivers each message as an HTTP POST wrapping the envelope,
base64-encoded under `message.data`.

This module decodes that push body and maps the event `type` to the flow that
should run, keeping the parsing pure and unit-testable; the HTTP endpoint in
`app.py` just executes the resolved flow.
"""

from __future__ import annotations

import base64
import binascii
import json
from typing import Any

# Event types that trigger an orchestration flow (from packages/events topics).
CAMPAIGN_PUBLISHED = "fundos.campaign.published"
INVESTMENT_CONFIRMED = "fundos.investment.confirmed"


class InvalidPushError(ValueError):
    """The Pub/Sub push body was malformed and cannot be parsed."""


def decode_push(body: dict[str, Any]) -> dict[str, Any]:
    """Extract and decode the FundOS event envelope from a Pub/Sub push body."""
    message = body.get("message")
    if not isinstance(message, dict):
        raise InvalidPushError("missing 'message' object")

    raw = message.get("data")
    if not isinstance(raw, str):
        raise InvalidPushError("missing 'message.data'")

    try:
        decoded = base64.b64decode(raw)
        return json.loads(decoded)
    except (binascii.Error, ValueError) as exc:
        raise InvalidPushError(f"undecodable 'message.data': {exc}") from exc


def route_event(envelope: dict[str, Any]) -> tuple[str, dict[str, Any]] | None:
    """Map an event envelope to `(flow_name, initial_state)`.

    Returns `None` for event types this orchestrator does not handle, so the
    caller can ack (and not redeliver) irrelevant messages. The entity id is read
    from the event `data`, falling back to the CloudEvents `subject`.
    """
    event_type = envelope.get("type")
    data = envelope.get("data") or {}
    subject = envelope.get("subject")

    if event_type == CAMPAIGN_PUBLISHED:
        campaign_id = data.get("campaignId") or data.get("id") or subject
        if not campaign_id:
            raise InvalidPushError("campaign.published event has no campaign id")
        return "campaign", {"campaignId": campaign_id, "flow": "new_campaign"}

    if event_type == INVESTMENT_CONFIRMED:
        investment_id = data.get("investmentId") or data.get("id") or subject
        if not investment_id:
            raise InvalidPushError("investment.confirmed event has no investment id")
        return "investment", {"investmentId": investment_id, "flow": "new_investment"}

    return None
