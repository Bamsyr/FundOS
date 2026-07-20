"""Session service factory for the ADK runner.

Uses an ADK `DatabaseSessionService` backed by the existing FundOS Postgres when
`DATABASE_URL` is set (giving traceability of every orchestration run), and falls
back to `InMemorySessionService` for local development. This replaces the empty
stub that lived in packages/ai/src/adk/session.ts.
"""

from __future__ import annotations

from urllib.parse import urlsplit, urlunsplit

from google.adk.sessions import BaseSessionService, InMemorySessionService

from .settings import settings

APP_NAME = "fundos-orchestrator"


def _to_sqlalchemy_url(db_url: str) -> str:
    """Adapt a Prisma-style URL to what SQLAlchemy/psycopg expects.

    FundOS stores `postgresql://user:pass@host:5432/db?schema=public`. SQLAlchemy
    needs an explicit sync driver (`postgresql+psycopg://`) and does not
    understand Prisma's `schema` query param, so we drop the query string. The
    default `public` schema is used, which matches the FundOS Prisma default.
    """
    parts = urlsplit(db_url)
    scheme = parts.scheme
    if scheme in ("postgres", "postgresql"):
        scheme = "postgresql+psycopg"
    # Drop the query (e.g. ?schema=public) and any fragment.
    return urlunsplit((scheme, parts.netloc, parts.path, "", ""))


def create_session_service() -> BaseSessionService:
    if settings.DATABASE_URL:
        # Imported lazily so local/in-memory runs don't require a DB driver.
        from google.adk.sessions import DatabaseSessionService

        return DatabaseSessionService(db_url=_to_sqlalchemy_url(settings.DATABASE_URL))

    return InMemorySessionService()
