"""Hearth's OpenCode workspace and CLI launcher. No prompt is sent on Connect."""
from __future__ import annotations

import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess

SESSION_ID = re.compile(r"ses_[A-Za-z0-9]{1,100}\Z")
DOCS = ["https://opencode.ai/docs/cli/commands/"]


def find_executable() -> Path | None:
    local = os.environ.get("LOCALAPPDATA")
    roaming = os.environ.get("APPDATA")
    arch = platform.machine().lower()
    suffix = {"amd64": "x64", "x86_64": "x64", "arm64": "arm64", "aarch64": "arm64"}.get(arch)
    exe = shutil.which("opencode.exe")
    paths = [Path(exe)] if exe else []
    if suffix and local:
        paths.append(Path(local) / "Hearth22" / "opencode-cli" / "node_modules" / f"opencode-windows-{suffix}" / "bin" / "opencode.exe")
    if suffix and roaming:
        modules = Path(roaming) / "npm" / "node_modules"
        paths += [
            base / f"opencode-windows-{suffix}" / "bin" / "opencode.exe"
            for base in (modules, modules / "opencode-ai" / "node_modules")
        ]
    return next((p.resolve() for p in paths if p.is_file()), None)


def scope(root: Path) -> tuple[Path, dict[str, str]]:
    base = (root / "monitor-configs" / "opencode-cli").resolve()
    if not base.is_relative_to(root.resolve()):
        raise ValueError("OpenCode workspace is outside the Hearth data folder")
    parts = {key: base / name for key, name in {
        "XDG_DATA_HOME": "data", "XDG_CONFIG_HOME": "config",
        "XDG_CACHE_HOME": "cache", "XDG_STATE_HOME": "state",
    }.items()}
    workspace = base / "workspace"
    for folder in (*parts.values(), workspace):
        folder.mkdir(parents=True, exist_ok=True)
        if not folder.resolve().is_relative_to(base):
            raise ValueError("OpenCode workspace escaped the Hearth data folder")
    env = {key: value for key, value in os.environ.items() if not key.upper().startswith("OPENCODE_")}
    env.update({k: str(v) for k, v in parts.items()})
    env.update({
        "OPENCODE_DISABLE_AUTOUPDATE": "true", "OPENCODE_DISABLE_DEFAULT_PLUGINS": "true",
        "OPENCODE_DISABLE_LSP_DOWNLOAD": "true", "OPENCODE_DISABLE_SHARE": "true",
    })
    return workspace, env


def choose_session(stdout: bytes) -> tuple[str, str | None]:
    if not stdout.strip():
        return "started", None
    if len(stdout) > 100_000:
        raise ValueError("OpenCode returned too much session metadata")
    rows = json.loads(stdout.decode("utf-8"))
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise ValueError("Unknown OpenCode session-list format")
    ids = [row.get("id") for row in rows]
    if not all(isinstance(sid, str) and SESSION_ID.fullmatch(sid) for sid in ids):
        raise ValueError("Unknown OpenCode session ID format")
    ids = list(dict.fromkeys(ids))
    if len(ids) > 1:
        return "choose_session", None
    return ("opencode_resumed", ids[0]) if ids else ("started", None)


def probe(app: str, _base: Path, _hook: str) -> dict:
    if app != "opencode-cli":
        raise ValueError("expected OpenCode CLI")
    exe = find_executable()
    return {"status": "ready" if exe else "blocked", "launchable": exe is not None,
            "reason": "OpenCode CLI is available." if exe else "Install OpenCode CLI first.", "docs": DOCS}


def launch(root: Path, *, execute: bool = True) -> tuple[str, int | None]:
    exe = find_executable()
    if not exe:
        return "unavailable", None
    workspace, env = scope(root)
    listed = subprocess.run([str(exe), "session", "list", "--max-count", "2", "--format", "json", "--pure"],
        cwd=workspace, env=env, stdin=subprocess.DEVNULL, capture_output=True,
        timeout=12, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if listed.returncode != 0:
        return "unavailable", None
    status, session = choose_session(listed.stdout)
    if not execute:
        return status, None
    if status == "choose_session":
        status = "opencode_choose"
    command = [str(exe), str(workspace), "--pure", "--hostname", "127.0.0.1"]
    if session:
        command.extend(("--session", session))
    proc = subprocess.Popen(command, cwd=workspace, env=env,
                            creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0))
    return status, proc.pid
