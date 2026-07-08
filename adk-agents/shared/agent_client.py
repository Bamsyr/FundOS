"""HTTP client bridge to the existing TypeScript agents.

Every TS agent exposes `POST /invoke { message?, input? }` returning
`{ text, toolCalls }` (see apps/agent-*/src/main.ts and
packages/ai/src/adk/runner.ts `AgentResult`). This module wraps that contract so
the ADK orchestrator can call any agent uniformly, regardless of language.
"""

from __future__ import annotations

from typing import Any

import httpx

from .settings import settings

# A single shared client keeps connections pooled across the whole process.
_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=settings.AGENT_HTTP_TIMEOUT)
    return _client


async def invoke_agent(base_url: str, input: Any) -> dict[str, Any]:
    """Call a TS agent's `/invoke` endpoint and return its JSON payload.

    `input` is sent as `{"input": ...}`; agents that expect a natural-language
    prompt read `message` instead, so callers may pass a string which we forward
    as both fields for compatibility.
    """
    payload: dict[str, Any]
    if isinstance(input, str):
        payload = {"message": input, "input": input}
    else:
        payload = {"input": input}

    client = _get_client()
    resp = await client.post(f"{base_url.rstrip('/')}/invoke", json=payload)
    resp.raise_for_status()
    return resp.json()


async def aclose() -> None:
    """Close the shared HTTP client (call on shutdown)."""
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None
