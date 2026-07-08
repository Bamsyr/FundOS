"""Structural tests for the orchestration flows (no LLM / no network)."""

from __future__ import annotations

from orchestrator.flows import new_campaign_flow, new_investment_flow


def _step_names(flow) -> list[str]:
    # A Workflow chains START -> s1 -> s2 -> ...; the target of each edge, in
    # order, is the step sequence.
    return [edge[1].name for edge in flow.edges]


def test_campaign_flow_order():
    assert _step_names(new_campaign_flow) == [
        "ingestion",
        "scoring",
        "investor_confidence",
        "matching",
        "recommendation",
    ]


def test_investment_flow_order():
    assert _step_names(new_investment_flow) == [
        "investor_confidence",
        "profile",
        "recommendation",
    ]
