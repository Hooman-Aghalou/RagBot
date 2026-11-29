import httpx
from fastapi.testclient import TestClient

import main
import web_asr
from tests.test_web_auth import csrf, login, setup
from utils.http_logging_middleware import route_log_policy


def test_local_asr_relay_authenticates_and_forwards_multipart(setup, monkeypatch):
    monkeypatch.setenv("ASR_URL", "http://127.0.0.1:9081")
    requests = []

    def upstream(request):
        requests.append(request)
        assert "cookie" not in request.headers
        assert "x-csrf-token" not in request.headers
        if request.method == "GET":
            return httpx.Response(200, json={"model_loaded": True, "base_model": "internal"})
        assert request.headers["content-type"].startswith("multipart/form-data; boundary=")
        assert b'filename="note.m4a"' in request.content
        assert b"synthetic audio" in request.content
        return httpx.Response(200, json={"text": "متن آزمایشی", "extra": "internal"})

    client_factory = httpx.AsyncClient
    monkeypatch.setattr(web_asr.httpx, "AsyncClient", lambda **kwargs: client_factory(
        transport=httpx.MockTransport(upstream), **kwargs,
    ))

    with TestClient(main.app) as client:
        health = "/api/asr/health"
        endpoint = "/api/asr/only"
        files = {"file": ("note.m4a", b"synthetic audio", "audio/mp4")}
        assert client.get(health).status_code == 401
        assert client.post(endpoint, files=files).status_code == 401
        login(client, "alice")
        assert 'data-asr-origin="/"' in client.get("/app").text
        assert client.post(endpoint, files=files).status_code == 403
        assert requests == []
        status = client.get(health)
        assert status.status_code == 204 and not status.content
        result = client.post(endpoint, files=files, headers=csrf(client))
        assert result.status_code == 200
        assert result.json() == {"text": "متن آزمایشی"}
        assert [str(request.url) for request in requests] == [
            "http://127.0.0.1:9081/api/asr/health",
            "http://127.0.0.1:9081/api/asr/only",
        ]
        assert route_log_policy(endpoint).request_body is False
        assert route_log_policy(endpoint).response_body is False

        monkeypatch.setattr(web_asr, "_MAX_UPLOAD_BYTES", 1)
        assert client.post(endpoint, files=files, headers=csrf(client)).status_code == 413
        monkeypatch.setenv("ASR_URL", "https://provider.example")
        assert client.get(health).status_code == 404
        assert len(requests) == 2
