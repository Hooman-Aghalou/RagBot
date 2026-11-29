"""Select the configured model or discover the only model a vLLM endpoint serves."""

import os

from utils.service_errors import ServiceProtocolError, ServiceUnavailableError


def configured_model_id() -> str | None:
    return os.getenv("VLLM_MODEL_ID", "").strip() or None


def select_model_id(ids: list[str | None]) -> str:
    if any(not isinstance(model_id, str) or not model_id for model_id in ids):
        raise ServiceProtocolError("Language model service returned invalid model IDs")
    unique_ids = set(ids)
    if not unique_ids:
        raise ServiceUnavailableError("Language model service has no available model")
    if len(unique_ids) != 1:
        raise ServiceProtocolError("Multiple served models found. Set VLLM_MODEL_ID")
    return unique_ids.pop()


async def discover_model_id(client) -> str:
    models = await client.models.list()
    data = getattr(models, "data", None)
    if not isinstance(data, list):
        raise ServiceProtocolError("Language model service returned an invalid model list")
    return select_model_id([getattr(model, "id", None) for model in data])
