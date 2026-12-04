"""Isolated capability probes for Cursor and Kiro IDE, not approval handlers."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Any

CURSOR_DOC = "https://cursor.com/docs/hooks"
KIRO_DOC = "https://kiro.dev/docs/hooks/types/#permission-request"
KIRO_TOAST = "https://kiro.dev/docs/chat/notifications/"
KIRO_MIN_IDE = (1, 4, 236)


def _install(app: str) -> tuple[Path | None, str]:
    name = {"cursor": "Cursor", "kiro": "Kiro"}[app]
    candidates: list[Path] = []
    if os.name == "nt":
        import winreg
        key = r"Software\Microsoft\Windows\CurrentVersion\Uninstall"
        for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
            for arch in (winreg.KEY_WOW64_64KEY, winreg.KEY_WOW64_32KEY):
                try:
                    with winreg.OpenKey(hive, key, 0, winreg.KEY_READ | arch) as parent:
                        for i in range(winreg.QueryInfoKey(parent)[0]):
                            try:
                                with winreg.OpenKey(parent, winreg.EnumKey(parent, i)) as sub:
                                    display = winreg.QueryValueEx(sub, "DisplayName")[0]
                                    if not re.fullmatch(re.escape(name) + r"( \(.*\))?", display, re.I):
                                        continue
                                    folder = winreg.QueryValueEx(sub, "InstallLocation")[0]
                                    if folder:
                                        candidates.append(Path(folder) / (name + ".exe"))
                            except OSError:
                                continue
                except OSError:
                    continue
        local = os.environ.get("LOCALAPPDATA")
        if local:
            candidates.append(Path(local) / "Programs" / name / (name + ".exe"))
        found = shutil.which(name + ".exe")
        if found:
            candidates.append(Path(found))
        for exe in candidates:
            if not exe.is_file():
                continue
            meta = exe.parent / "resources" / "app" / "product.json"
            try:
                product = json.loads(meta.read_text(encoding="utf-8-sig"))
                if product.get("nameShort", "").lower() != app:
                    continue
                return exe.resolve(), str(product.get("version", ""))
            except (OSError, ValueError, AttributeError):
                continue
    return None, ""


def _version(raw: str) -> tuple[int, int, int] | None:
    m = re.match(r"^(\d+)\.(\d+)\.(\d+)(?:$|[^0-9])", raw)
    return tuple(map(int, m.groups())) if m else None


def _inside(root: Path, child: Path) -> Path:
    target = root / child
    if not target.resolve().is_relative_to(root.resolve()):
        raise ValueError("Probe path escaped its scratch directory")
    return target


def _create_config(path: Path, body: dict[str, Any]) -> None:
    if path.is_symlink():
        raise ValueError("Will not use a symlink as hook configuration")
    encoded = json.dumps(body, ensure_ascii=False, indent=2) + "\n"
    try:
        with path.open("x", encoding="utf-8", newline="\n") as f:
            f.write(encoded)
    except FileExistsError:
        if path.read_text(encoding="utf-8") != encoded:
            raise ValueError("Existing config is different; use a fresh scratch directory") from None


def _ps_literal(text: str) -> str:
    if any(ord(c) < 32 for c in text):
        raise ValueError("Invalid control character in probe path")
    return "'" + text.replace("'", "''") + "'"


def probe(app: str, root: Path, hook_command: str) -> dict[str, Any]:
    """Inspect installation and stage safe probe artifacts only under root.

    hook_command is not installed or run: neither currently installed client has
    a verified passive waiting feed. The Cursor config's harmless workspace-open
    sentinel demonstrates host hook loading only, not a permission event.
    """
    del hook_command
    app = app.strip().lower()
    if app not in {"cursor", "kiro"}:
        raise ValueError("Expected cursor or kiro")
    root = Path(root).resolve()
    exe, version = _install(app)
    docs = [CURSOR_DOC] if app == "cursor" else [KIRO_DOC, KIRO_TOAST]
    data: dict[str, Any] = {
        "provider": app, "app": app, "status": "blocked", "true_wait_verified": False,
        "version": version or None, "binary": str(exe) if exe else None,
        "docs": docs, "paths": {},
    }
    if not exe:
        return dict(data, reason="Installed desktop binary and matching vendor product metadata were not found.")
    if app == "kiro":
        vi = _version(version)
        if vi is None:
            return dict(data, reason="Kiro IDE version could not be established; no permission hook was installed.")
        if vi < KIRO_MIN_IDE:
            return dict(data, reason=f"Kiro IDE {version} predates the official PermissionRequest trigger (IDE 1.4.236+). Its native notification is not a verified hook feed.")
        return dict(data, status="partial", reason="This version is within the public PermissionRequest range, but a real passive event was not verified; no permission hook was installed.")
    workspace = _inside(root, Path("cursor-workspace"))
    marker = _inside(root, Path("cursor-workspace/workspace-open.probe"))
    directory = _inside(root, Path("cursor-workspace/.cursor"))
    config = _inside(root, Path("cursor-workspace/.cursor/hooks.json"))
    directory.mkdir(parents=True, exist_ok=True)
    # This does not inspect stdin, contact a service, or write under the normal user profile.
    shell = (
        "[System.IO.File]::WriteAllText(" + _ps_literal(str(marker)) +
        ", 'workspaceOpen'); '{}'"
    )
    _create_config(config, {"version": 1, "hooks": {"workspaceOpen": [{"command": shell, "timeout": 8}]}})
    data.update(status="partial", paths={"workspace": str(workspace), "config": str(config), "marker": str(marker)},
                reason="Cursor documents workspaceOpen and pre-tool permission-decision hooks, not a passive hook proving an agent is waiting for the user. No permission rule or approval handler was installed.")
    return data


def _cursor_loaded(profile: Path) -> bool:
    logs = profile / "logs"
    # Review only this probe's hook-configuration log. Never read transcript,
    # agent log, user-profile settings, or return arbitrary log text.
    for log in logs.rglob("*[Hh]ooks*.log"):
        try:
            if log.resolve().is_relative_to(logs.resolve()) and log.stat().st_size <= 262_144:
                with log.open(encoding="utf-8", errors="replace") as f:
                    if any(re.search(r"Loaded \d+ project hook\(s\) for steps: [a-zA-Z, ]*workspaceOpen\b", line) for line in f):
                        return True
        except OSError:
            continue
    return False


def smoke_cursor(result: dict[str, Any], root: Path, timeout: float = 27.0) -> dict[str, Any]:
    """Optional real workspace-open check without chatting or opening account data."""
    if os.name != "nt" or result.get("status") != "partial" or result.get("provider") != "cursor":
        return {"status": "skipped", "reason": "No compatible isolated Windows Cursor workspace."}
    root = Path(root).resolve()
    workspace = _inside(root, Path("cursor-workspace"))
    marker = _inside(root, Path("cursor-workspace/workspace-open.probe"))
    profile = _inside(root, Path("cursor-isolated-user"))
    global_config = [
        Path.home() / ".cursor" / "hooks.json",
        Path(os.environ.get("ProgramData", r"C:\ProgramData")) / "Cursor" / "hooks.json",
        Path.home() / ".claude" / "settings.json",
    ]
    if any(p.exists() or p.is_symlink() for p in global_config):
        return {"status": "blocked", "reason": "Existing global hook or compatibility settings could affect the supposedly isolated launch."}
    args = [
        result["binary"], "--new-window",
        "--user-data-dir", str(profile),
        "--extensions-dir", str(_inside(root, Path("cursor-isolated-extensions"))),
        "--disable-extensions", "--disable-telemetry", "--skip-welcome", "--skip-release-notes",
        str(workspace),
    ]
    if marker.exists() or marker.is_symlink():
        return {"status": "blocked", "reason": "Use a fresh scratch folder for a meaningful smoke test."}
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = 0
    try:
        child = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                 stderr=subprocess.DEVNULL, startupinfo=startup,
                                 creationflags=subprocess.CREATE_NEW_PROCESS_GROUP)
    except OSError as exc:
        return {"status": "blocked", "reason": f"Isolated Cursor launch failed: {exc}"}
    try:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            try:
                if marker.read_text(encoding="utf-8") == "workspaceOpen":
                    return {"status": "passed", "event": "workspaceOpen", "true_wait_verified": False}
            except (OSError, UnicodeError):
                pass
            if child.poll() is not None:
                return {"status": "partial", "reason": f"Isolated Cursor exited ({child.returncode}) without a hook receipt."}
            time.sleep(0.25)
        return {"status": "partial", "config_loaded": _cursor_loaded(profile), "reason": "No workspaceOpen execution receipt from the fresh Cursor profile; no trust or sign-in prompts were approved."}
    finally:
        # The dedicated profile prevents dispatch into an existing editor. Stop the
        # process tree this probe created; never find/kill editors by image name.
        if child.poll() is None:
            killer = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "taskkill.exe"
            try:
                subprocess.run([str(killer), "/pid", str(child.pid), "/t", "/f"],
                               stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                               timeout=8, creationflags=subprocess.CREATE_NO_WINDOW, check=False)
                child.wait(timeout=5)
            except (OSError, subprocess.TimeoutExpired):
                child.terminate()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("app", choices=["cursor", "kiro"])
    ap.add_argument("--scratch", type=Path)
    ap.add_argument("--smoke-cursor", action="store_true")
    opts = ap.parse_args()
    root = opts.scratch or Path(tempfile.mkdtemp(prefix="hearth-ide-probe-"))
    result = probe(opts.app, root, "")
    if opts.smoke_cursor:
        result["smoke"] = smoke_cursor(result, root)
    print(json.dumps(result, ensure_ascii=True, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
