"""Tests for the Prisma -> SQLAlchemy URL adaptation used by the session store."""

from __future__ import annotations

from shared.session import _to_sqlalchemy_url


def test_adds_psycopg_driver_and_drops_query():
    url = "postgresql://fundos:fundos@localhost:5432/fundos?schema=public"
    assert _to_sqlalchemy_url(url) == "postgresql+psycopg://fundos:fundos@localhost:5432/fundos"


def test_postgres_scheme_alias():
    url = "postgres://u:p@host:5432/db"
    assert _to_sqlalchemy_url(url) == "postgresql+psycopg://u:p@host:5432/db"


def test_preserves_credentials_and_port():
    url = "postgresql://user:s3cr3t@db.internal:6543/prod?sslmode=require"
    assert _to_sqlalchemy_url(url) == "postgresql+psycopg://user:s3cr3t@db.internal:6543/prod"
