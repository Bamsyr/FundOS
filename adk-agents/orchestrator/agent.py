"""ADK agent discovery entrypoint.

`adk web` / `adk run` look for a `root_agent` in a package. We expose the
campaign flow as the root so the pipeline can be inspected step-by-step in the
ADK dev UI. The investment flow is exercised via the HTTP API (see app.py); to
debug it in the dev UI instead, point `root_agent` at `new_investment_flow`.
"""

from __future__ import annotations

from orchestrator.flows import new_campaign_flow

root_agent = new_campaign_flow
