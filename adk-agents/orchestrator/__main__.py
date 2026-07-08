"""Entrypoint: `python -m orchestrator` starts the ADK orchestrator HTTP service."""

from __future__ import annotations

import uvicorn

from shared.settings import settings


def main() -> None:
    uvicorn.run(
        "orchestrator.app:app",
        host="0.0.0.0",
        port=settings.PORT,
        log_level="info",
    )


if __name__ == "__main__":
    main()
