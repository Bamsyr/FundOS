"""OpenTelemetry wiring for the ADK orchestrator.

ADK emits spans through the standard OpenTelemetry API, so configuring a global
tracer provider here captures the full orchestration trace (each flow, each
`HttpStepAgent`) plus FastAPI request spans and outbound httpx calls to the TS
agents. Traces are exported to `OTEL_EXPORTER_OTLP_ENDPOINT` (already used across
the FundOS stack). When that env var is unset, telemetry is a no-op so local
runs and tests need no collector.
"""

from __future__ import annotations

from .settings import settings


def setup_telemetry(app: object | None = None) -> None:
    """Install a global OTLP tracer provider and instrument FastAPI + httpx.

    Safe to call when no endpoint is configured (does nothing) and safe if the
    optional OTel packages are missing (logs and skips).
    """
    if not settings.OTEL_EXPORTER_OTLP_ENDPOINT:
        return

    try:
        from opentelemetry import trace
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        from opentelemetry.instrumentation.httpx import HTTPXClientInstrumentor
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor
    except ImportError:  # pragma: no cover - optional dependency
        import logging

        logging.getLogger(__name__).warning(
            "OTEL_EXPORTER_OTLP_ENDPOINT set but opentelemetry packages are not installed; "
            "skipping telemetry."
        )
        return

    resource = Resource.create({"service.name": settings.SERVICE_NAME})
    provider = TracerProvider(resource=resource)
    provider.add_span_processor(
        BatchSpanProcessor(OTLPSpanExporter(endpoint=settings.OTEL_EXPORTER_OTLP_ENDPOINT))
    )
    trace.set_tracer_provider(provider)

    HTTPXClientInstrumentor().instrument()

    if app is not None:
        from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor

        FastAPIInstrumentor.instrument_app(app)
