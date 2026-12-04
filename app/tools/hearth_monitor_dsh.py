"""Opt-in monitor for an isolated DeepSeek Harness Web instance.

The observer uses only a loopback WebSocket to DSH's structured event stream. It
publishes the two explicit human-wait states plus their resolutions; it never
sends prompts or answers, opens transcripts, or imports existing DSH settings.
"""
from __future__ import annotations

import argparse
import hashlib
import http.client
import errno
import importlib.util
import json
import os
from pathlib import Path
from queue import Queue, Empty
import re
import shutil
import subprocess
import tempfile
from threading import Thread
import time
from uuid import uuid4
import webbrowser

DOCS = [
    "https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cli-help.md",
    "https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/host/apiproxy/src/index.ts",
]
MAX_LINE = 262144
ID = re.compile(r"^[A-Za-z0-9_-]{1,180}$")
ADDRESS = re.compile(r"^dsh web: http://127\.0\.0\.1:(\d{1,5})(?:\s|$)")
EVENTS = {
    "approval/requested": ("approval", True, "approvalId"),
    "approval/resolved": ("approval", False, "approvalId"),
    "question/requested": ("question", True, "rpcId"),
    "question/resolved": ("question", False, "questionRpcId"),
}


def _publish(root: Path, event: dict) -> None:
    folder = root / "action-inbox"
    folder.mkdir(parents=True, exist_ok=True)
    temp = None
    try:
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=folder, suffix=".tmp", delete=False) as f:
            temp = Path(f.name)
            json.dump(event, f, ensure_ascii=False)
        os.replace(temp, folder / (event["id"] + ".json"))
    finally:
        if temp:
            temp.unlink(missing_ok=True)


def parse_wait(envelope: object) -> tuple[str, bool, str, str] | None:
    if not isinstance(envelope, dict) or envelope.get("type") != "server-request":
        return None
    obj = envelope.get("payload")
    if not isinstance(obj, dict) or not isinstance(obj.get("type"), str):
        return None
    entry = EVENTS.get(obj["type"])
    if entry is None:
        return None
    channel, pending, field = entry
    session = obj.get("sessionId")
    token = envelope.get(field) if field == "rpcId" else obj.get(field)
    if not all(isinstance(x, str) and ID.fullmatch(x) for x in (session, token)):
        return None
    if pending and channel == "question" and not isinstance(obj.get("questions"), list):
        return None
    if pending and channel == "question" and not obj["questions"]:
        return None
    if not pending and obj.get("outcome") not in (
        ("answered", "cancelled") if channel == "question" else ("allowed-once", "rejected", "cancelled", "unavailable")
    ):
        return None
    return channel, pending, session, token


class Observer:
    def __init__(self, root: Path, instance: str):
        self.root = root
        self.instance = instance
        self.active: dict[tuple[str, str, str], str] = {}

    def feed(self, envelope: object) -> str | None:
        frame = parse_wait(envelope)
        if frame is None:
            return None
        channel, pending, session, token = frame
        key = channel, session, token
        if pending:
            if key in self.active or len(self.active) >= 256:
                return None
            item = "dsh-" + hashlib.sha256("\0".join((self.instance, *key)).encode()).hexdigest()[:32]
            title = "DSH 正在等你的回答" if channel == "question" else "DSH 正在等你确认操作"
            _publish(self.root, {
                "schema": 1, "id": item, "app": "dsh", "kind": channel, "title": title, "url": "",
                "detail": "请在本次启动的 DeepSeek Harness 浏览器窗口处理。Hearth 不会读取答案或代你确认。",
                "expires_at": int(time.time() * 1000) + 600_000, "state": "pending",
            })
            self.active[key] = item
            return "pending"
        item = self.active.get(key)
        if item is None:
            return None
        self.resolve(item)
        del self.active[key]
        return "resolved"

    def resolve(self, item: str) -> None:
        _publish(self.root, {"schema": 1, "id": item, "app": "dsh", "title": "", "url": "", "state": "resolved"})

    def close(self) -> None:
        # Observer closed: no longer assert that its session is waiting.
        for item in self.active.values():
            try:
                self.resolve(item)
            except OSError:
                pass
        self.active.clear()


def _installation() -> tuple[Path, Path, str] | None:
    from hearth_monitor_pi_dsh import _package_for
    node = shutil.which("node.exe" if os.name == "nt" else "node")
    cmd = shutil.which("dsh.cmd" if os.name == "nt" else "dsh")
    if not node or not cmd:
        return None
    found = _package_for("dsh", Path(cmd))
    if found is None:
        return None
    package, version = found
    entry = package / "lib" / "bin.js"
    api = package / "node_modules" / "@deepseek-ai" / "dsh-host-apiproxy" / "lib" / "index.js"
    try:
        if api.stat().st_size > 2 * 1024 * 1024:
            return None
        contents = api.read_text(encoding="utf-8")
    except (OSError, UnicodeError):
        return None
    if not entry.is_file() or "/api/events.mux" not in contents or not all('"' + e + '"' in contents for e in EVENTS):
        return None
    return Path(node).resolve(), entry.resolve(), version


def probe(app: str, root: Path, hook_command: str) -> dict:
    del root, hook_command
    if app != "dsh":
        raise ValueError("expected dsh")
    install = _installation()
    if install is None:
        return {"status": "blocked", "reason": "No verified DSH launcher and Web event stream implementation.", "docs": DOCS}
    if importlib.util.find_spec("websocket") is None:
        return {"status": "partial", "reason": "DSH Web is installed, but this Python lacks websocket-client.", "docs": DOCS}
    node, entry, version = install
    return {
        "status": "ready", "launchable": True, "version": version, "node": str(node), "entry": str(entry),
        "reason": "Can start a new isolated DSH Web instance. Only its real question/approval pending and resolved events are observed; existing sessions remain untouched.",
        "paths": [str(entry), str(Path(__file__).resolve())], "docs": DOCS,
    }


DSH_PORT = 3080
DSH_URL = f"http://127.0.0.1:{DSH_PORT}/"


def normal_listener() -> str:
    """Identify the normal loopback Web app without reading API/session data."""
    conn = http.client.HTTPConnection("127.0.0.1", DSH_PORT, timeout=2.8)
    try:
        conn.connect()
        conn.sock.settimeout(0.8)
    except OSError as exc:
        if exc.errno in (errno.ECONNREFUSED, 10061):
            return "absent"
        return "occupied"
    try:
        conn.request("GET", "/", headers={"Accept": "text/html"})
        reply = conn.getresponse()
        if reply.status != 200 or "text/html" not in reply.getheader("Content-Type", "").lower():
            return "occupied"
        html = reply.read(32_768)
        markers = (b"<title>DeepSeek Harness</title>", b'"/manifest.webmanifest"', b'"/assets/index-', b'id="root"')
        return "dsh" if all(m in html for m in markers) else "occupied"
    except (OSError, http.client.HTTPException):
        return "occupied"
    finally:
        conn.close()


def connect_normal(*, show_browser: bool = True, allow_launch: bool = True) -> str:
    """Open the regular port, not the opt-in temporary monitor profile."""
    state = normal_listener()
    if state == "dsh":
        return "dsh_reused" if not show_browser or webbrowser.open(DSH_URL) else "needs_manual"
    if state != "absent":
        return "dsh_port_busy"
    if not allow_launch:
        return "needs_manual"
    install = _installation()
    if not install:
        return "unavailable"
    node, entry, _ = install
    # Use the usual profile/home. Only the explicit monitor launcher below isolates state.
    child = subprocess.Popen(
        [str(node), str(entry), "--profile", "web", "--host", "127.0.0.1", "--port", str(DSH_PORT), "--no-open"],
        cwd=Path.home(), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
    )
    until = time.monotonic() + 12
    while time.monotonic() < until:
        if normal_listener() == "dsh":
            return "dsh_started" if not show_browser or webbrowser.open(DSH_URL) else "needs_manual"
        if child.poll() is not None:
            return "dsh_port_busy" if normal_listener() == "occupied" else "unavailable"
        time.sleep(0.2)
    return "session_pending"


def _child_environment(home: Path) -> dict:
    env = {
        k: v for k, v in os.environ.items()
        if not any(s in k.upper() for s in ("DSH_", "API_KEY", "AUTH_TOKEN", "ACCESS_TOKEN", "DEEPSEEK", "ANTHROPIC", "OPENAI"))
    }
    env["DSH_HOME"] = str(home)
    return env


def _stop(p: subprocess.Popen) -> None:
    if p.poll() is not None:
        return
    p.terminate()
    try:
        p.wait(timeout=5)
    except subprocess.TimeoutExpired:
        p.kill()
        p.wait(timeout=5)


def _connect(port: int):
    import websocket
    return websocket.create_connection(
        f"ws://127.0.0.1:{port}/api/events.mux", origin=f"http://127.0.0.1:{port}",
        timeout=5, http_no_proxy=["127.0.0.1"], enable_multithread=False,
    )


def _observe(port: int, observer: Observer, child: subprocess.Popen) -> None:
    import websocket
    client = _connect(port)
    try:
        client.settimeout(1)
        while child.poll() is None:
            try:
                row = client.recv()
            except websocket.WebSocketTimeoutException:
                continue
            if row is None or row == "":
                break
            if not isinstance(row, str) or len(row) > MAX_LINE:
                continue
            try:
                observer.feed(json.loads(row))
            except (ValueError, RecursionError, OSError):
                continue
    finally:
        client.close()


def run(root: Path, *, show_browser: bool = True, check_only: bool = False) -> int:
    install = _installation()
    if not install:
        raise RuntimeError("No verified DSH Web runtime.")
    node, entry, _ = install
    base = root / "monitor-configs" / "dsh"
    base.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="session-", dir=base, ignore_cleanup_errors=True) as tmp:
        scratch = Path(tmp)
        workspace = scratch / "workspace"
        workspace.mkdir()
        child = subprocess.Popen(
            [str(node), str(entry), "--profile", "web", "--host", "127.0.0.1", "--port", "0", "--no-open"],
            cwd=workspace, env=_child_environment(scratch / "state"),
            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
            encoding="utf-8", errors="replace",
        )
        ready: Queue[int | None] = Queue(1)
        def read_address() -> None:
            returned = False
            for line in child.stdout:
                m = ADDRESS.match(line)
                if not returned and m and 1 <= int(m[1]) <= 65535:
                    ready.put(int(m[1]))
                    returned = True
            if not returned:
                ready.put(None)
        Thread(target=read_address, daemon=True).start()
        observer = Observer(root, uuid4().hex)
        try:
            port = ready.get(timeout=20)
            if not port:
                raise RuntimeError("The isolated DSH process did not publish a loopback address.")
            url = f"http://127.0.0.1:{port}/"
            if check_only:
                client = _connect(port)
                client.close()
                print("Verified a freshly launched isolated DSH loopback WebSocket handshake.")
                return 0
            print(f"DeepSeek Harness isolated Web session: {url}", flush=True)
            print("Only this temporary session is monitored. Use the DSH Web window to answer; do not close this monitor until done.", flush=True)
            if show_browser:
                webbrowser.open(url)
            _observe(port, observer, child)
        except Empty as exc:
            raise RuntimeError("Timed out starting the isolated DSH Web process.") from exc
        except KeyboardInterrupt:
            return 0
        finally:
            observer.close()
            _stop(child)
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--check-only", action="store_true")
    args = parser.parse_args()
    try:
        raise SystemExit(run(args.root.resolve(), show_browser=not args.no_browser, check_only=args.check_only))
    except (RuntimeError, OSError, ImportError) as exc:
        parser.exit(1, str(exc) + "\n")

