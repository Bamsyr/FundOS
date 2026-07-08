"""Runtime configuration for the FundOS ADK agents.

Values are read from the environment (the monorepo `.env` is loaded by the
existing Node runtime; when running the Python service directly, either export
these or place them in `adk-agents/.env`). Only the URLs of the TypeScript
agents and a few GCP/Vertex knobs are needed here — the ADK orchestrator is a
thin bridge over the existing services.
"""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    # --- HTTP bridge to the existing TypeScript agents ---
    # Defaults match the ports each agent binds in apps/agent-*/src/main.ts.
    AGENT_INGESTION_URL: str = "http://localhost:8082"
    AGENT_SCORING_URL: str = "http://localhost:8083"
    AGENT_MARKET_RESEARCH_URL: str = "http://localhost:8084"
    AGENT_MATCHING_URL: str = "http://localhost:8085"
    AGENT_PROFILE_URL: str = "http://localhost:8086"
    AGENT_RECOMMENDATION_URL: str = "http://localhost:8087"
    AGENT_INVESTOR_CONFIDENCE_URL: str = "http://localhost:8088"

    # Per-request timeout (seconds) when calling a TS agent's /invoke.
    AGENT_HTTP_TIMEOUT: float = 30.0

    # --- This service ---
    # New port so the Python orchestrator can run alongside the TS one (8081)
    # during the strangler cutover.
    PORT: int = 8181

    # --- GCP / Vertex (Gemini via ADK) ---
    GOOGLE_GENAI_USE_VERTEXAI: str = "TRUE"
    GOOGLE_CLOUD_PROJECT: str = ""
    GOOGLE_CLOUD_LOCATION: str = "europe-west1"
    GEMINI_MODEL: str = "gemini-2.0-flash-001"

    # --- Sessions (phase 5) ---
    # When set, an ADK DatabaseSessionService is used; otherwise in-memory.
    DATABASE_URL: str = ""

    # --- Observability (phase 5) ---
    # OTLP/HTTP endpoint; when unset, telemetry is a no-op.
    OTEL_EXPORTER_OTLP_ENDPOINT: str = ""
    SERVICE_NAME: str = "fundos-orchestrator"


settings = Settings()
