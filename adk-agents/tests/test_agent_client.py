"""Tests for the HTTP bridge to the TypeScript agents."""

from __future__ import annotations

import json

import httpx
import respx

from shared import agent_client
from shared.agent_client import invoke_agent


def _sent_body(route: respx.Route) -> dict:
    return json.loads(route.calls.last.request.content)


@respx.mock
async def test_dict_input_wrapped_as_input():
    route = respx.post("http://svc/invoke").mock(
        return_value=httpx.Response(200, json={"text": "ok", "toolCalls": []})
    )
    res = await invoke_agent("http://svc", {"campaignId": "c1"})

    assert res == {"text": "ok", "toolCalls": []}
    assert _sent_body(route) == {"input": {"campaignId": "c1"}}


@respx.mock
async def test_string_input_sent_as_message_and_input():
    route = respx.post("http://svc/invoke").mock(
        return_value=httpx.Response(200, json={"text": "hi"})
    )
    await invoke_agent("http://svc", "hello")

    assert _sent_body(route) == {"message": "hello", "input": "hello"}


@respx.mock
async def test_trailing_slash_is_normalized():
    route = respx.post("http://svc/invoke").mock(return_value=httpx.Response(200, json={}))
    await invoke_agent("http://svc/", {"a": 1})

    assert route.called


@respx.mock
async def test_http_error_raises():
    respx.post("http://svc/invoke").mock(return_value=httpx.Response(500))
    try:
        await invoke_agent("http://svc", {})
        raised = False
    except httpx.HTTPStatusError:
        raised = True
    finally:
        await agent_client.aclose()
    assert raised
