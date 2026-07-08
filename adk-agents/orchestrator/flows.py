"""Deterministic orchestration workflows built with the ADK `Workflow` graph.

The original TS orchestrator (apps/orchestrator/src/agent/agent.ts) asked a
Gemini LlmAgent to *follow* a fixed step order. Because the two flows are fully
deterministic, we model them natively as `Workflow` graphs whose nodes are custom
`HttpStepAgent`s chained `START -> s1 -> s2 -> ...` — the ordering is guaranteed
by the graph, not by the model, so there is no per-step LLM cost and every run is
reproducible and traceable.

`Workflow` replaces `SequentialAgent`, which google-adk 2.x deprecates. An
`HttpStepAgent` is an ordinary `BaseAgent`, which the graph accepts as a node
unchanged; state threading is identical (each node sees the accumulated state).

Each step reads the accumulated session state (the trigger id plus prior step
outputs) and POSTs it to the matching TypeScript agent's `/invoke`, writing the
result back into state under its own key.
"""

from __future__ import annotations

from collections.abc import AsyncGenerator, Awaitable, Callable
from typing import Any

from google.adk.agents import BaseAgent
from google.adk.agents.invocation_context import InvocationContext
from google.adk.events import Event, EventActions
from google.adk.workflow import Workflow
from pydantic import PrivateAttr

from shared.tools import (
    invoke_ingestion,
    invoke_investor_confidence,
    invoke_matching,
    invoke_profile,
    invoke_recommendation,
    invoke_scoring,
)

StepFn = Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]


class HttpStepAgent(BaseAgent):
    """A single deterministic pipeline step: call one TS agent, store its result.

    The whole current session state is forwarded to the agent so downstream
    services receive the trigger id plus every prior step's output. The result is
    written back to state under `output_key`, making it available to later steps
    and to the final response.
    """

    _step_fn: StepFn = PrivateAttr()
    _output_key: str = PrivateAttr()

    def __init__(self, *, name: str, step_fn: StepFn, output_key: str, description: str = ""):
        super().__init__(name=name, description=description)
        self._step_fn = step_fn
        self._output_key = output_key

    async def _run_async_impl(self, ctx: InvocationContext) -> AsyncGenerator[Event, None]:
        payload = dict(ctx.session.state)
        result = await self._step_fn(payload)
        yield Event(
            author=self.name,
            actions=EventActions(state_delta={self._output_key: result}),
        )


def _sequential(name: str, description: str, steps: list[HttpStepAgent]) -> Workflow:
    """Chain steps into a linear graph: START -> steps[0] -> steps[1] -> ..."""
    edges: list[tuple[Any, Any]] = [("START", steps[0])]
    edges.extend((steps[i], steps[i + 1]) for i in range(len(steps) - 1))
    return Workflow(name=name, description=description, edges=edges)


# --- Flow 1: a new campaign is published ---
new_campaign_flow = _sequential(
    "new_campaign_flow",
    "ingestion -> scoring -> investor-confidence -> matching -> recommendation",
    [
        HttpStepAgent(name="ingestion", step_fn=invoke_ingestion, output_key="ingestion"),
        HttpStepAgent(name="scoring", step_fn=invoke_scoring, output_key="scoring"),
        HttpStepAgent(
            name="investor_confidence",
            step_fn=invoke_investor_confidence,
            output_key="investor_confidence",
        ),
        HttpStepAgent(name="matching", step_fn=invoke_matching, output_key="matching"),
        HttpStepAgent(
            name="recommendation", step_fn=invoke_recommendation, output_key="recommendation"
        ),
    ],
)


# --- Flow 2: an investment is confirmed ---
new_investment_flow = _sequential(
    "new_investment_flow",
    "investor-confidence -> profile -> recommendation",
    [
        HttpStepAgent(
            name="investor_confidence",
            step_fn=invoke_investor_confidence,
            output_key="investor_confidence",
        ),
        HttpStepAgent(name="profile", step_fn=invoke_profile, output_key="profile"),
        HttpStepAgent(
            name="recommendation", step_fn=invoke_recommendation, output_key="recommendation"
        ),
    ],
)
