"""Dictation configuration and the authenticated relay for ASR."""

import os
import re
from ipaddress import IPv6Address, ip_address
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response


_ORIGIN = re.compile(
    r"(https?)://(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(?::([0-9]{1,5}))?/?",
    re.ASCII | re.IGNORECASE,
)
_HOST_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
_MAX_UPLOAD_BYTES = 16 * 1024 * 1024
_READY_STATES = ("ok", "healthy", "ready")
router = APIRouter(prefix="/api/asr", include_in_schema=False)


def _configured_origin() -> str:
    """Return a validated HTTP(S) origin, or an empty string to disable dictation."""
    origin = os.getenv("ASR_URL", "").strip()
    match = _ORIGIN.fullmatch(origin)
    if not match:
        return ""
    scheme, host, port_text = match.groups()
    scheme, host = scheme.lower(), host.lower()
    port = int(port_text) if port_text else (443 if scheme == "https" else 80)
    if not 1 <= port <= 65535:
        return ""

    if host.startswith("["):
        try:
            host = f"[{IPv6Address(host[1:-1])}]"
        except ValueError:
            return ""
    else:
        try:
            host = str(ip_address(host))
        except ValueError:
            labels = host.removesuffix(".").split(".")
            if len(host) > 253 or not all(_HOST_LABEL.fullmatch(label) for label in labels):
                return ""
            # Browsers interpret numeric final labels as IPv4, including legacy forms.
            if re.fullmatch(r"(?:[0-9]+|0x[0-9a-f]*)", labels[-1]):
                return ""

    default_port = 443 if scheme == "https" else 80
    return f"{scheme}://{host}" + (f":{port}" if port != default_port else "")


def _is_loopback(origin: str) -> bool:
    host = urlsplit(origin).hostname
    if host == "localhost":
        return True
    try:
        return host is not None and ip_address(host).is_loopback
    except ValueError:
        return False


def browser_asr_origin() -> str:
    origin = _configured_origin()
    return "/" if _uses_relay(origin) else origin


def _uses_relay(origin: str) -> bool:
    return origin.startswith("http://") or _is_loopback(origin)


async def _asr_request(method: str, path: str, **kwargs) -> httpx.Response:
    origin = _configured_origin()
    if not _uses_relay(origin):
        raise HTTPException(status_code=404, detail="ASR relay is not configured")
    timeout = 2 if method == "GET" else 25
    try:
        async with httpx.AsyncClient(timeout=timeout, trust_env=False) as client:
            return await client.request(method, origin + path, **kwargs)
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="Speech service timed out") from None
    except httpx.RequestError:
        raise HTTPException(status_code=503, detail="Speech service unavailable") from None


def _ready(response: httpx.Response) -> bool:
    if not response.is_success:
        return False
    text = response.text.strip()
    if not text or text.lower() in _READY_STATES:
        return True
    try:
        data = response.json()
    except ValueError:
        return False
    if not isinstance(data, dict) or data.get("ready", True) is not True:
        return False
    status = data.get("status", "ok")
    if status == "degraded":
        return data.get("model_loaded") is True
    return status in _READY_STATES and data.get("model_loaded", True) is True


@router.get("/health")
async def asr_health():
    response = await _asr_request("GET", "/api/health")
    return Response(status_code=204 if _ready(response) else 503)


@router.post("/only")
async def asr_only(request: Request):
    content_type = request.headers.get("content-type", "")
    if content_type.split(";", 1)[0].strip().lower() != "multipart/form-data":
        raise HTTPException(status_code=415, detail="Expected a multipart recording")
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > _MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Recording is too large")
        body.extend(chunk)
    if not body:
        raise HTTPException(status_code=400, detail="Recording is empty")
    response = await _asr_request(
        "POST", "/api/asr/only", content=bytes(body), headers={"Content-Type": content_type},
    )
    if response.status_code == 429:
        raise HTTPException(status_code=429, detail="Speech service is busy")
    if not response.is_success:
        raise HTTPException(status_code=502, detail="Speech service rejected the recording")
    try:
        data = response.json()
    except ValueError:
        data = None
    if not isinstance(data, dict) or not isinstance(data.get("text"), str):
        raise HTTPException(status_code=502, detail="Speech service returned invalid text")
    return {"text": data["text"]}
