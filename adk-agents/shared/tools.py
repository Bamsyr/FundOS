"""ADK tools that bridge to the existing TypeScript agents over HTTP.

Each function calls one TS agent's `/invoke` endpoint. They are exposed both as
plain awaitables (used directly by the deterministic pipeline steps in
`orchestrator/flows.py`) and as ADK `FunctionTool`s (available if a future
LlmAgent dispatcher wants to call agents dynamically).
"""

from __future__ import annotations

from typing import Any

from google.adk.tools import FunctionTool

from .agent_client import invoke_agent
from .settings import settings


async def invoke_ingestion(input: dict[str, Any]) -> dict[str, Any]:
    """Validate and store incoming campaign data via agent-ingestion."""
    return await invoke_agent(settings.AGENT_INGESTION_URL, input)


async def invoke_scoring(input: dict[str, Any]) -> dict[str, Any]:
    """Compute the campaign confidence score via agent-scoring."""
    return await invoke_agent(settings.AGENT_SCORING_URL, input)


async def invoke_investor_confidence(input: dict[str, Any]) -> dict[str, Any]:
    """Compute or refresh the investor confidence signal via agent-investor-confidence."""
    return await invoke_agent(settings.AGENT_INVESTOR_CONFIDENCE_URL, input)


async def invoke_matching(input: dict[str, Any]) -> dict[str, Any]:
    """Update investor matches for a campaign via agent-matching."""
    return await invoke_agent(settings.AGENT_MATCHING_URL, input)


async def invoke_profile(input: dict[str, Any]) -> dict[str, Any]:
    """Update investor behavior signals via agent-profile."""
    return await invoke_agent(settings.AGENT_PROFILE_URL, input)


async def invoke_recommendation(input: dict[str, Any]) -> dict[str, Any]:
    """Trigger recommendation / brief updates via agent-recommendation."""
    return await invoke_agent(settings.AGENT_RECOMMENDATION_URL, input)


async def invoke_market_research(input: dict[str, Any]) -> dict[str, Any]:
    """Run market research via agent-market-research."""
    return await invoke_agent(settings.AGENT_MARKET_RESEARCH_URL, input)


# FunctionTool wrappers — for an optional dynamic LlmAgent dispatcher (not used by
# the deterministic Workflow flows).
ingestion_tool = FunctionTool(invoke_ingestion)
scoring_tool = FunctionTool(invoke_scoring)
investor_confidence_tool = FunctionTool(invoke_investor_confidence)
matching_tool = FunctionTool(invoke_matching)
profile_tool = FunctionTool(invoke_profile)
recommendation_tool = FunctionTool(invoke_recommendation)
market_research_tool = FunctionTool(invoke_market_research)
