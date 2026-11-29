"""Start and inspect the staging demo listeners without adopting their processes."""

from __future__ import annotations

import argparse
from contextlib import contextmanager
import ctypes
from dataclasses import dataclass
import fcntl
import http.client
import json
import os
from pathlib import Path
import re
import select
import shlex
import shutil
import signal
import socket
import subprocess
import sys
import time
from urllib.parse import urlsplit

from _staging_guard import ENV_FILE, LOOPBACK, RETRIEVAL_KEYS, ROOT, load_env, require_staging


PUBLIC_IP = "185.50.38.120"
PUBLIC_ORIGIN = f"http://{PUBLIC_IP}:7000"
LOCAL_ORIGIN = "http://localhost:8765"
RELAY_ORIGIN = "http://localhost:9082"
RUNTIME = ROOT / "tmp" / "demo"
START_TIMEOUT = 90
TMUX_SESSION = "chatbot"
DEPENDENCIES = (
    ("PostgreSQL", "POSTGRES_HOST", "POSTGRES_PORT", 5432),
    ("Qdrant", "QDRANT_HOST", "QDRANT_PORT", 6333),
    ("MinIO", "MINIO_ENDPOINT", None, 9000),
    ("vLLM", "VLLM_URL", None, 80),
    ("TEI embedding", "TEI_EMBED_URL", None, 7997),
    ("TEI reranking", "TEI_RERANK_URL", None, 7998),
)

NGINX_CONFIG = """worker_processes 1;
pid nginx.pid;
error_log /dev/null;
events {}
http {
    access_log off;
    client_body_temp_path client_body;
    proxy_temp_path proxy;
    fastcgi_temp_path fastcgi;
    uwsgi_temp_path uwsgi;
    scgi_temp_path scgi;
    server {
        listen 127.0.0.1:9082;
        server_name localhost;
        client_max_body_size 16m;
        proxy_http_version 1.1;
        proxy_request_buffering off;
        proxy_buffering off;
        proxy_hide_header Access-Control-Allow-Origin;
        add_header Access-Control-Allow-Origin "http://localhost:8765" always;

        location = /api/asr/health {
            limit_except GET { deny all; }
            proxy_pass http://127.0.0.1:9081;
        }
        location = /api/asr/only {
            limit_except POST { deny all; }
            proxy_pass http://127.0.0.1:9081;
        }
        location / { return 404; }
    }
}
"""


class DemoError(Exception):
    pass


@dataclass(frozen=True)
class Service:
    name: str
    port: int
    host: str

    @property
    def record(self):
        return RUNTIME / f"{self.name}.json"


PUBLIC = Service("normal chatbot", 7000, PUBLIC_IP)
LOCAL = Service("microphone demo", 8765, "127.0.0.1")
RELAY = Service("ASR relay", 9082, "127.0.0.1")
SERVICES = (RELAY, PUBLIC, LOCAL)


def request(host, port, path, method="GET", headers=None):
    client = http.client.HTTPConnection(host, port, timeout=5)
    try:
        client.request(method, path, body=b"" if method == "POST" else None, headers=headers or {})
        response = client.getresponse()
        try:
            body = response.read(65536).decode("utf-8").strip()
            if not body:
                data = {}
            elif body.lower() in {"ok", "healthy", "ready"}:
                data = {"status": body.lower()}
            else:
                data = json.loads(body)
        except (ValueError, UnicodeError):
            data = None
        return response.status, response.headers, data if isinstance(data, dict) else None
    except (OSError, http.client.HTTPException):
        return 0, {}, {}
    finally:
        client.close()


def asr_ready(status, data):
    return (200 <= status < 300 and data is not None
            and data.get("status", "ok") in ("ok", "healthy", "ready")
            and data.get("model_loaded", True) is True
            and data.get("ready", True) is True)


def health(service, *, verify_route=False):
    if service == RELAY:
        headers = {"Origin": LOCAL_ORIGIN}
        status, cors, data = request(service.host, service.port, "/api/asr/health", headers=headers)
        if not asr_ready(status, data) or cors.get("Access-Control-Allow-Origin") != LOCAL_ORIGIN:
            return "ASR health or localhost CORS check failed"
        if verify_route:
            status, cors, _ = request(service.host, service.port, "/api/asr/only", "POST", headers)
            if status not in (400, 422) or cors.get("Access-Control-Allow-Origin") != LOCAL_ORIGIN:
                return "ASR transcription route or localhost CORS check failed"
        return None

    status, _, data = request(service.host, service.port, "/api/health/ready")
    data = data or {}
    if status == 200 and data.get("ready") is True:
        if service == LOCAL:
            redirect, headers, _ = request(service.host, service.port, "/app")
            if redirect != 303 or headers.get("Location") != LOCAL_ORIGIN + "/app":
                return "localhost login redirect check failed"
        return None
    failed = data.get("failed_components", [])
    if isinstance(failed, list):
        known = {"application", "postgres", "qdrant", "tei_embedding", "tei_reranker",
                 "vllm", "intent_classifier", "minio"}
        names = [name for name in failed if isinstance(name, str) and name in known]
        if names:
            return "readiness failed for " + ", ".join(names)
    return "chatbot readiness check failed"


def listeners(service):
    result = subprocess.run(
        ["ss", "-Hltnp", f"sport = :{service.port}"], capture_output=True, text=True, check=False,
    )
    if result.returncode:
        raise DemoError("cannot inspect listening ports with ss")
    return [line.split(maxsplit=5) for line in result.stdout.splitlines()]


def app_environment(service):
    if service == PUBLIC:
        return {"WEB_PUBLIC_ORIGIN": PUBLIC_ORIGIN}
    return {
        "WEB_ENVIRONMENT": "development",
        "WEB_COOKIE_MODE": "local-http",
        "WEB_PUBLIC_ORIGIN": LOCAL_ORIGIN,
        "ASR_URL": RELAY_ORIGIN,
        "KNOWLEDGE_COVERAGE_ENABLED": "false",
    }


def matching_listener(service, rows):
    if not rows:
        return False
    if service != PUBLIC and any(row[3] != f"127.0.0.1:{service.port}" for row in rows):
        return False
    if service == RELAY:
        # An existing loopback relay is verified by its health, CORS and transcription contract.
        return True

    pids = set()
    for row in rows:
        owners = re.findall(r"\bpid=(\d+)", row[5] if len(row) > 5 else "")
        if not owners:
            return False
        pids.update(owners)
    app_pids = set()
    worker_parents = set()
    for pid in pids:
        proc = Path("/proc") / pid
        try:
            args = (proc / "cmdline").read_bytes().split(b"\0")
            args = [os.fsdecode(arg) for arg in args if arg]
            environment = dict(
                item.split("=", 1)
                for item in os.fsdecode((proc / "environ").read_bytes()).split("\0")
                if "=" in item
            )
            if (proc / "cwd").resolve(strict=True) != ROOT:
                return False
            parent = (proc / "stat").read_text().rsplit(")", 1)[1].split()[1]
        except OSError:
            return False
        if "main:app" in args or any(Path(arg).name == "main.py" for arg in args[1:]):
            app_pids.add(pid)
        elif any("multiprocessing.spawn" in arg and "spawn_main" in arg for arg in args):
            worker_parents.add(parent)
        else:
            return False
        for key, value in app_environment(service).items():
            default = os.environ.get(key) if service == PUBLIC else None
            if environment.get(key, default) != value:
                return False
    return bool(app_pids) and worker_parents <= app_pids


def process_start(pid):
    try:
        # The process name can contain spaces and parentheses.
        fields = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
        return None if fields[0] == "Z" else fields[19]
    except FileNotFoundError:
        return None


def boot_id():
    return Path("/proc/sys/kernel/random/boot_id").read_text().strip()


def pidfd_call(name, argtypes, *args):
    # Some builds of the project Python omit the wrappers even on supported Linux hosts.
    libc = ctypes.CDLL(None, use_errno=True)
    try:
        call = getattr(libc, name)
    except AttributeError:
        raise DemoError(f"this host needs Linux {name} support") from None
    call.argtypes = argtypes
    call.restype = ctypes.c_int
    result = call(*args)
    if result < 0:
        error = ctypes.get_errno()
        raise OSError(error, os.strerror(error))
    return result


@contextmanager
def owned_process(service):
    try:
        record = json.loads(service.record.read_text())
    except FileNotFoundError:
        yield None
        return
    except (ValueError, UnicodeError):
        raise DemoError(f"invalid process record for {service.name}") from None

    if (not isinstance(record, dict) or type(record.get("pid")) is not int
            or record["pid"] <= 1 or not isinstance(record.get("start"), str)):
        raise DemoError(f"invalid process record for {service.name}")
    pid = record["pid"]
    fd = None
    try:
        if record.get("boot") == boot_id():
            try:
                fd = pidfd_call("pidfd_open", [ctypes.c_int, ctypes.c_uint], pid, 0)
            except ProcessLookupError:
                pass
            if fd is not None and process_start(pid) != record["start"]:
                os.close(fd)
                fd = None
        yield fd
    finally:
        if fd is not None:
            os.close(fd)


def launch(service, bind):
    if service == RELAY:
        prefix = RUNTIME / "nginx"
        prefix.mkdir(mode=0o700, exist_ok=True)
        (prefix / "nginx.conf").write_text(NGINX_CONFIG)
        nginx = shutil.which("nginx") or "/usr/sbin/nginx"
        command = [nginx, "-p", f"{prefix}/", "-c", "nginx.conf"]
        subprocess.run(command + ["-t"], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        command += ["-g", "daemon off;"]
        child = subprocess.Popen(
            command, cwd=ROOT, env={"PATH": os.defpath}, start_new_session=True,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        pid = child.pid
    else:
        host = bind if service == PUBLIC else service.host
        pid = launch_in_tmux(service, host)

    pending = service.record.with_suffix(".pending")
    try:
        started = process_start(pid)
        if started is None:
            raise DemoError(f"{service.name} exited during launch")
        pending.write_text(json.dumps({"pid": pid, "start": started, "boot": boot_id(),
                                       "tmux": service != RELAY}))
        pending.replace(service.record)
    except BaseException:
        if service == RELAY:
            child.terminate()
        pending.unlink(missing_ok=True)
        raise
    return pid


def launch_in_tmux(service, host):
    # Start from the checked-out .env, independent of the tmux server's environment.
    environment = {
        "PATH": os.environ.get("PATH", os.defpath),
        "HOME": str(Path.home()),
        "LOG_LEVEL": "INFO",
        "LOG_REQUEST_BODY": "false",
        "LOG_RESPONSE_BODY": "false",
        **app_environment(service),
    }
    command = ["env", "-i", *(f"{key}={value}" for key, value in environment.items()),
               sys.executable, "-m", "uvicorn", "main:app", "--host", host,
               "--port", str(service.port), "--workers", "1", "--no-access-log"]
    session_exists = subprocess.run(
        ["tmux", "has-session", "-t", f"={TMUX_SESSION}"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    ).returncode == 0
    target = (["new-window", "-t", f"={TMUX_SESSION}:"]
              if session_exists else ["new-session", "-s", TMUX_SESSION])
    name = "ragbot-normal" if service == PUBLIC else "ragbot-mic"
    result = subprocess.run(
        ["tmux", *target, "-d", "-n", name, "-c", str(ROOT),
         "-P", "-F", "#{pane_pid}", "exec " + shlex.join(command)],
        capture_output=True, text=True,
    )
    if result.returncode or not result.stdout.strip().isdecimal():
        raise DemoError(f"could not launch {service.name} in the {TMUX_SESSION} tmux session")
    return int(result.stdout.strip())


def stop(service):
    with owned_process(service) as fd:
        if fd is not None:
            try:
                signum = signal.SIGQUIT if service == RELAY else signal.SIGTERM
                pidfd_call(
                    "pidfd_send_signal",
                    [ctypes.c_int, ctypes.c_int, ctypes.c_void_p, ctypes.c_uint],
                    fd, signum, None, 0,
                )
            except ProcessLookupError:
                pass
            poll = select.poll()
            poll.register(fd, select.POLLIN)
            if not poll.poll(55000):
                raise DemoError(f"{service.name} is still shutting down; retry stop")
            print(f"Stopped {service.name}")
    service.record.unlink(missing_ok=True)
    service.record.with_suffix(".pending").unlink(missing_ok=True)
    if service == RELAY and (RUNTIME / "nginx").exists():
        shutil.rmtree(RUNTIME / "nginx")


def prune_stale_records():
    for service in SERVICES:
        with owned_process(service) as fd:
            if fd is None:
                service.record.unlink(missing_ok=True)
                service.record.with_suffix(".pending").unlink(missing_ok=True)


def needs_tmux_restart(service):
    if service == RELAY or not service.record.exists():
        return False
    # Upgrade the earlier detached launch for script-owned chatbot processes only.
    return json.loads(service.record.read_text()).get("tmux") is not True


def staging_configuration():
    from dotenv import dotenv_values

    load_env()
    require_staging(RETRIEVAL_KEYS)
    file_config = dotenv_values(ENV_FILE)
    endpoint = os.environ.get("MINIO_ENDPOINT", "")
    minio = urlsplit("//" + endpoint)
    if endpoint != file_config.get("MINIO_ENDPOINT") or minio.hostname not in LOOPBACK:
        raise DemoError("staging guard refused MINIO_ENDPOINT")
    if os.environ.get("WEB_PUBLIC_ORIGIN") != PUBLIC_ORIGIN:
        raise DemoError(f"set WEB_PUBLIC_ORIGIN to {PUBLIC_ORIGIN} for the normal staging app")
    if (os.environ.get("WEB_ENVIRONMENT", "").lower() != "development"
            or os.environ.get("WEB_COOKIE_MODE", "").lower() != "public-http"):
        raise DemoError("normal staging app requires WEB_ENVIRONMENT=development and WEB_COOKIE_MODE=public-http")
    bind = os.environ.get("API_HOST", PUBLIC_IP)
    if bind not in {PUBLIC_IP, "0.0.0.0"} or os.environ.get("API_PORT", "7000") != "7000":
        raise DemoError("API_HOST or API_PORT does not match the staging demo listener")
    return bind


def preflight():
    unavailable = []
    for name, host_key, port_key, default_port in DEPENDENCIES:
        value = os.environ[host_key]
        try:
            if port_key:
                host, port = value, int(os.environ.get(port_key, default_port))
            else:
                endpoint = urlsplit(value if "://" in value else "//" + value)
                host = endpoint.hostname
                port = endpoint.port or (443 if endpoint.scheme == "https" else default_port)
            with socket.create_connection((host, port), timeout=2):
                pass
        except (OSError, ValueError, OverflowError):
            unavailable.append(name)

    status, _, data = request("127.0.0.1", 9081, "/api/asr/health")
    if not asr_ready(status, data):
        unavailable.append("ASR on port 9081")
    if unavailable:
        raise DemoError("staging prerequisites unavailable: " + ", ".join(unavailable)
                        + ". See docs/operations/STAGING_DEMO.md.")


def wait_until_ready(service, pid=None, timeout=START_TIMEOUT):
    deadline = time.monotonic() + timeout
    while True:
        if pid is not None and process_start(pid) is None:
            raise DemoError(f"{service.name} exited during startup; check staging configuration and dependencies")
        problem = health(service, verify_route=True)
        if problem is None:
            rows = listeners(service)
            if pid is not None and not any(
                re.search(rf"\bpid={pid}\b", row[5]) for row in rows if len(row) > 5
            ):
                raise DemoError(f"unexpected listener on port {service.port} during startup")
            if not matching_listener(service, rows):
                raise DemoError(f"unexpected listener on port {service.port} during startup")
            return
        if time.monotonic() >= deadline:
            raise DemoError(f"{service.name}: {problem}")
        time.sleep(1)


def start(bind):
    if not shutil.which("tmux"):
        raise DemoError("install tmux to run the staging chatbot")
    preflight()
    prune_stale_records()
    # Find occupied ports before launching anything.
    to_start = []
    to_move = []
    for service in SERVICES:
        rows = listeners(service)
        if rows:
            if not matching_listener(service, rows):
                raise DemoError(f"port {service.port} conflict: existing listener does not match {service.name}")
            if needs_tmux_restart(service):
                to_move.append(service)
                to_start.append(service)
                continue
            if service == RELAY:
                problem = health(service, verify_route=True)
                if problem:
                    raise DemoError(f"port {service.port} is occupied: {problem}")
            else:
                wait_until_ready(service, timeout=15)
            print(f"Reusing {service.name} on port {service.port}", flush=True)
            continue
        with owned_process(service) as fd:
            if fd is not None:
                if needs_tmux_restart(service):
                    to_move.append(service)
                    to_start.append(service)
                    continue
                wait_until_ready(service)
                print(f"Reusing {service.name} on port {service.port}", flush=True)
                continue
        to_start.append(service)

    started = []
    try:
        for service in to_start:
            if service in to_move:
                print(f"Moving {service.name} into tmux", flush=True)
                stop(service)
            if listeners(service):
                raise DemoError(f"port {service.port} became occupied during startup")
            print(f"Starting {service.name} on port {service.port}", flush=True)
            pid = launch(service, bind)
            started.append(service)
            wait_until_ready(service, pid)
    except BaseException:
        for service in reversed(started):
            try:
                stop(service)
            except DemoError as exc:
                print(str(exc), file=sys.stderr)
        raise


def status():
    healthy = True
    for service in SERVICES:
        rows = listeners(service)
        if not rows:
            problem = "no listener"
        elif not matching_listener(service, rows):
            problem = "port conflict"
        else:
            problem = health(service, verify_route=True)
        with owned_process(service) as fd:
            ownership = "script-owned process" if fd is not None else "no script-owned process"
        print(f"{service.name} on {service.port}: {problem or 'ready'} ({ownership})")
        healthy &= problem is None
    return healthy


def print_access():
    print(f"""
Normal chatbot:   {PUBLIC_ORIGIN}/app
Microphone demo:  {LOCAL_ORIGIN}/app
Request logs:     tmux attach -t {TMUX_SESSION}
VS Code Remote-SSH: forward ports 8765 and 9082 to the same local port numbers.

Or run on your own computer and keep the terminal open:
  ssh -N -o ExitOnForwardFailure=yes \\
    -L 127.0.0.1:8765:127.0.0.1:8765 \\
    -L 127.0.0.1:9082:127.0.0.1:9082 YOUR_SSH_USER@{PUBLIC_IP}

Runbook: docs/operations/STAGING_DEMO.md""")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("start", "status", "stop"), nargs="?", default="start")
    action = parser.parse_args().action

    os.umask(0o077)
    RUNTIME.mkdir(parents=True, exist_ok=True)
    if RUNTIME.is_symlink() or RUNTIME.stat().st_uid != os.getuid() or RUNTIME.stat().st_mode & 0o077:
        raise DemoError("demo runtime directory must be private and owned by this user")
    with (RUNTIME / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if action == "stop":
            failed = False
            for service in reversed(SERVICES):
                try:
                    stop(service)
                except DemoError as exc:
                    print(str(exc), file=sys.stderr)
                    failed = True
            return int(failed)
        if not shutil.which("ss"):
            raise DemoError("install iproute2 for the ss command")
        bind = staging_configuration()
        if action == "status":
            return int(not status())
        start(bind)
        print_access()
        return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except DemoError as error:
        print(f"Demo: {error}", file=sys.stderr)
        sys.exit(1)
    except (OSError, subprocess.SubprocessError):
        print("Demo: local launch, inspection or cleanup failed. Check the runtime directory and installed tools.",
              file=sys.stderr)
        sys.exit(1)
    except KeyboardInterrupt:
        sys.exit(130)
