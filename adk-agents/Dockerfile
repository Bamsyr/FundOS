# FundOS ADK orchestrator — Python service bridging to the TypeScript agents.
# Python 3.12 (google-adk supports 3.11–3.13; avoid 3.14 for now).
FROM python:3.12-slim AS base

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# Install dependencies first for better layer caching.
COPY pyproject.toml ./
RUN pip install --upgrade pip && pip install .

# Application code.
COPY shared ./shared
COPY orchestrator ./orchestrator

# Matches shared/settings.py default; Cloud Run overrides via $PORT.
EXPOSE 8181

CMD ["python", "-m", "orchestrator"]
