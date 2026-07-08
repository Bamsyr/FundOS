try:
    # ADK discovers `agent.root_agent` for `adk web` / `adk run`.
    from . import agent  # noqa: F401
except ImportError:
    # google-adk not installed (e.g. running only the pure HTTP/trigger tests).
    pass
