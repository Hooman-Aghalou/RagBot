"""Signed browser sessions against real FastAPI routes and isolated user records."""
from contextlib import asynccontextmanager
from stat import S_IMODE

import pytest
from fastapi.testclient import TestClient
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

import main
import web_auth
from web_auth import CSRF_COOKIE, SESSION_COOKIE, job_access_token, web_route


class FakeDatabase:
    def __init__(self):
        self.chats = {10: {"id": 10, "user_id": 1}, 20: {"id": 20, "user_id": 2}}
        self.users = {
            1: {"id": 1, "username": "alice", "full_name": "Alice", "role": "user", "is_active": True},
            2: {"id": 2, "username": "bob", "full_name": "Bob", "role": "user", "is_active": True},
        }

    def get_web_user_by_id(self, user_id):
        return self.users.get(user_id)

    def get_session_by_id(self, session_id):
        return self.chats.get(session_id)

    def rename_session(self, session_id, user_id, title):
        row = self.chats.get(session_id)
        if row and row["user_id"] == user_id and row.get("status") != "deleted":
            row["title"] = title
            return {"id": session_id, "title": title}

    def query_owned_by_user(self, query_id, user_id):
        return query_id == (100 if user_id == 1 else 200)

    def get_mass_answer_job(self, job_id):
        if job_id == "test-job":
            return {"id": job_id, "status": "running", "input_filename": "sample.csv",
                    "total_rows": 1, "valid_rows": 1}
        return None


class FakeRunner:
    async def run(self, function, *args, **kwargs):
        kwargs.pop("wait_for_completion_on_cancel", None)
        return function(*args, **kwargs)


class FakeAuthentication:
    def authenticate(self, username, password):
        if password != "secret" or username not in ("alice", "bob"):
            return None
        user_id = 1 if username == "alice" else 2
        return {"id": user_id, "username": username, "full_name": username.title(),
                "role": "user", "password_hash": "SENSITIVE", "email": "private@example.test",
                "is_active": True}


class FakeChats:
    def get_user_sessions(self, user_id):
        return {str(user_id): {"id": str(user_id), "title": "private"}}


class FakeJobManager:
    def get_progress(self, job_id):
        return None


@pytest.fixture
def setup(monkeypatch, tmp_path):
    db = FakeDatabase()
    for key in ("WEB_PUBLIC_ORIGIN", "WEB_ENVIRONMENT", "WEB_COOKIE_MODE", "WEB_SESSION_SECRET"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("WEB_SESSION_SECONDS", "900")
    monkeypatch.setattr(web_auth, "SESSION_KEY_PATH", tmp_path / "storage" / "web-session.key")
    web_auth.session_secret.cache_clear()
    web_auth.validate_config()
    monkeypatch.setattr(main, "db_manager", db)
    monkeypatch.setattr(main, "blocking_runner", FakeRunner())
    monkeypatch.setattr(main, "authentication_service", FakeAuthentication())
    monkeypatch.setattr(main, "chat_manager", FakeChats())
    monkeypatch.setattr(main, "mass_answer_job_manager", FakeJobManager())

    @asynccontextmanager
    async def isolated_lifespan(app):
        yield
    monkeypatch.setattr(main.app.router, "lifespan_context", isolated_lifespan)
    yield db
    web_auth.session_secret.cache_clear()


def login(client, username, **kwargs):
    response = client.post("/api/login", json={"username": username, "password": "secret"}, **kwargs)
    assert response.status_code == 200
    return response


def csrf(client):
    return {"X-CSRF-Token": client.cookies[CSRF_COOKIE]}


def test_unauthenticated_web_routes_and_separate_contracts(setup):
    with TestClient(main.app, raise_server_exceptions=False) as client:
        for path in ("/app", "/analytics", "/knowledge-base/"):
            assert client.get(path, follow_redirects=False).status_code == 303
        for path in ("/api/auth/me", "/api/sessions", "/api/documents",
                     "/api/analytics", "/api/initialize", "/api/ocr/status",
                     "/api/mass-answer/jobs/example", "/knowledge-base/api/documents",
                     "/api/metrics/admission"):
            assert client.get(path).status_code == 401, path
        assert client.get("/api/health").status_code != 401
        assert web_route("/api/mobile/v1/history") is False
        assert web_route("/api/internal/evaluation/v1/runtime-snapshot") is False
        assert client.post("/api/mobile/v1/talk", json={}).status_code != 401
        assert client.post("/api/internal/evaluation/v1/turn", json={}).status_code != 401


def test_two_users_redaction_ownership_and_csrf(setup):
    with TestClient(main.app, raise_server_exceptions=False) as alice, TestClient(main.app, raise_server_exceptions=False) as bob:
        response = login(alice, "alice", headers={"Origin": "https://other.example"})
        assert response.json() == {"success": True, "landing_path": "/app", "user": {
            "id": 1, "username": "alice", "display_name": "Alice", "role": "user",
            "permissions": ["chat", "documents", "downloads", "feedback", "ocr", "sessions"],
            "landing_path": "/app"}}
        assert "SENSITIVE" not in response.text and "private@example.test" not in response.text
        assert "httponly" in response.headers["set-cookie"].lower()
        alice_token = alice.cookies[SESSION_COOKIE]
        assert alice_token != login(bob, "bob").cookies.get(SESSION_COOKIE, "different")
        assert "SENSITIVE" not in alice_token and "Alice" not in alice_token
        assert web_auth.verify_session(alice_token)["uid"] == 1
        assert alice.get("/api/auth/me").json()["user"]["id"] == 1
        assert bob.get("/api/auth/me").json()["user"]["id"] == 2
        assert alice.get("/api/sessions").json()["sessions"][0]["id"] == "1"
        assert bob.get("/api/sessions").json()["sessions"][0]["id"] == "2"
        for path in ("/api/sessions/20", "/api/sessions/20/messages", "/api/sessions/20/download"):
            assert alice.get(path).status_code == 404
        for method, path, body in (
            ("post", "/api/sessions/20/message", {"role": "user", "content": "hello"}),
            ("delete", "/api/sessions/20", None),
            ("patch", "/api/sessions/20/pin", None),
            ("post", "/api/sessions/20/satisfaction", {"satisfied": True}),
            ("patch", "/api/queries/200/feedback", {"is_helpful": 1}),
            ("patch", "/api/queries/200/comment", {"comment": "test"}),
        ):
            assert alice.request(method.upper(), path, json=body, headers=csrf(alice)).status_code == 404, path
        assert alice.post("/api/query", json={"query": "hello", "session_id": 20}, headers=csrf(alice)).status_code == 404
        assert alice.post("/api/sessions", json={}).status_code == 403
        assert alice.post("/api/sessions", json={}, headers={"X-CSRF-Token": "wrong"}).status_code == 403
        assert alice.post("/api/sessions", json={}, headers=csrf(alice)).status_code != 403
        setup.users[1]["role"] = "admin"
        setup.users[2]["role"] = "admin"
        job_access = job_access_token("test-job", 1)
        assert alice.get("/api/mass-answer/jobs/test-job", headers={"X-Job-Access": job_access}).status_code == 200
        assert bob.get("/api/mass-answer/jobs/test-job", headers={"X-Job-Access": job_access}).status_code == 404
        assert alice.get("/api/mass-answer/jobs/test-job").status_code == 404
        assert bob.delete("/api/mass-answer/jobs/test-job", headers={**csrf(bob), "X-Job-Access": job_access}).status_code == 404


def test_session_title_requires_csrf_and_owner_and_accepts_a_trimmed_name(setup):
    with TestClient(main.app) as client:
        login(client, "alice")
        own = "/api/sessions/10/title"
        body = {"title": "  پیگیری کارت  "}
        origin = {"Origin": "https://other.example"}
        assert client.patch(own, json=body, headers=origin).status_code == 403
        foreign = client.patch("/api/sessions/20/title", json=body, headers=csrf(client))
        assert foreign.status_code == 404
        assert "title" not in setup.chats[20]
        for invalid in (" ", "a" * 256, "one\x00two", "one\ntwo"):
            assert client.patch(own, json={"title": invalid}, headers=csrf(client)).status_code == 422
        response = client.patch(own, json=body, headers={**origin, **csrf(client)})
        assert response.json() == {"id": 10, "title": "پیگیری کارت"}
        assert setup.chats[10]["title"] == "پیگیری کارت"
        setup.chats[10]["status"] = "deleted"
        assert client.patch(own, json=body, headers=csrf(client)).status_code == 404


def test_only_browser_asr_origin_is_rendered_in_signed_in_composer(setup, monkeypatch):
    monkeypatch.setenv("ASR_URL", "https://speech.example.test:9443/")
    with TestClient(main.app) as client:
        assert 'data-asr-origin' not in client.get("/").text
        assert client.get("/app", follow_redirects=False).status_code == 303
        login(client, "alice")
        page = client.get("/app")
        assert page.status_code == 200
        assert 'data-asr-origin="https://speech.example.test:9443"' in page.text
        assert 'id="dictationMic" class="btn-dictation" disabled' in page.text
        assert "no-store" in page.headers["cache-control"]
        for invalid_url in ("", "https://speech.example.test/invalid-path"):
            monkeypatch.setenv("ASR_URL", invalid_url)
            assert 'data-asr-origin=""' in client.get("/app").text


def test_expiry_inactive_user_logout_and_copied_cookie_limit(setup, monkeypatch):
    with TestClient(main.app, raise_server_exceptions=False) as client:
        login(client, "alice")
        copied_token = client.cookies[SESSION_COOKIE]
        assert client.get("/app").status_code == 200
        setup.users[1]["is_active"] = False
        assert client.get("/api/auth/me").status_code == 401
        setup.users[1]["is_active"] = True
        assert client.post("/api/auth/logout", headers=csrf(client)).status_code == 200
        assert SESSION_COOKIE not in client.cookies
        assert client.get("/api/auth/me").status_code == 401
        # Stateless logout clears this browser; a copied cookie is valid until expiry.
        client.cookies.set(SESSION_COOKIE, copied_token)
        assert client.get("/api/auth/me").status_code == 200
        expiry = web_auth.verify_session(copied_token)["exp"]
        monkeypatch.setattr(web_auth.time, "time", lambda: expiry + 1)
        assert client.get("/api/auth/me").status_code == 401
        assert client.get("/app", follow_redirects=False).status_code == 303


def test_tamper_and_persistent_signing_key(setup):
    with TestClient(main.app, raise_server_exceptions=False) as client:
        login(client, "alice")
        token = client.cookies[SESSION_COOKIE]
        client.cookies.set(SESSION_COOKIE, token[:-1] + ("A" if token[-1] != "A" else "B"))
        assert client.get("/api/auth/me").status_code == 401
        client.cookies.set(SESSION_COOKIE, token)
        key_path = web_auth.SESSION_KEY_PATH
        assert S_IMODE(key_path.stat().st_mode) == 0o600
        # Simulate a worker restarting and loading the existing file.
        web_auth.session_secret.cache_clear()
        assert client.get("/api/auth/me").status_code == 200
        key_path.write_bytes(b"z" * 32)
        web_auth.session_secret.cache_clear()
        assert client.get("/api/auth/me").status_code == 401


@pytest.mark.parametrize("scheme", ["http", "https"])
def test_cookie_security_follows_the_request_scheme(setup, scheme):
    with TestClient(main.app, base_url=f"{scheme}://chat.example.test") as client:
        response = login(client, "alice")
        cookies = response.headers.get_list("set-cookie")
        assert len(cookies) == 2
        assert all(("; Secure" in cookie) == (scheme == "https") for cookie in cookies)
        assert all("; SameSite=strict" in cookie for cookie in cookies)
        response = client.post("/api/auth/logout", headers=csrf(client))
        assert response.status_code == 200
        assert SESSION_COOKIE not in client.cookies


def test_tls_termination_sets_secure_cookies_for_trusted_proxy(setup):
    app = ProxyHeadersMiddleware(main.app, trusted_hosts=["127.0.0.1"])
    for address, secure in (("127.0.0.1", True), ("192.0.2.10", False)):
        with TestClient(app, client=(address, 50000)) as client:
            response = login(client, "alice", headers={"X-Forwarded-Proto": "https"})
            assert all(("; Secure" in cookie) == secure for cookie in response.headers.get_list("set-cookie"))


def test_login_rejects_body_without_json_content_type(setup):
    with TestClient(main.app) as client:
        response = client.post("/api/login", content=b'{"username":"alice","password":"secret"}')
        assert response.status_code in {415, 422}
        assert SESSION_COOKIE not in client.cookies


@pytest.mark.parametrize("value, expected", [
    ("299", RuntimeError), ("7201", RuntimeError),
    ("300", 300), ("3600", 3600), ("7200", 7200), (None, 900),
])
def test_session_seconds_range(monkeypatch, value, expected):
    if value is None:
        monkeypatch.delenv("WEB_SESSION_SECONDS", raising=False)
    else:
        monkeypatch.setenv("WEB_SESSION_SECONDS", value)
    if expected is RuntimeError:
        with pytest.raises(RuntimeError, match="between 300 and 7200"):
            web_auth.session_seconds()
    else:
        assert web_auth.session_seconds() == expected


def test_two_hour_session_expires_after_two_hours(setup, monkeypatch):
    monkeypatch.setenv("WEB_SESSION_SECONDS", "7200")
    issued = 1_800_000_000
    monkeypatch.setattr(web_auth.time, "time", lambda: issued)
    token, _ = web_auth.create_session(1)
    monkeypatch.setattr(web_auth.time, "time", lambda: issued + 7000)
    assert web_auth.verify_session(token) is not None
    monkeypatch.setattr(web_auth.time, "time", lambda: issued + 7300)
    assert web_auth.verify_session(token) is None
