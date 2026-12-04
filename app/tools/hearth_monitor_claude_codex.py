"""Prepare official, opt-in lifecycle hooks without editing app/user projects.

Only local no-prompt Claude initialization and Codex app-server discovery are
probed. Never sends a prompt, trusts hooks, grants permissions, starts Desktop,
runs an updater, or imports credentials or transcript files.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import platform
from queue import Queue, Empty
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

_CLAUDE_DOCS = "https://code.claude.com/docs/en/hooks"
_CLAUDE_CLI_DOCS = "https://code.claude.com/docs/en/cli-reference"
_CODEX_DOCS = "https://developers.openai.com/codex/hooks"
_DESKTOP_DOCS = "https://learn.chatgpt.com/docs/app/windows"
_CODEX_UPSTREAM = "https://github.com/openai/codex/blob/main/codex-rs/tui/tests/suite/directory_trust.rs"
_CODES = frozenset(("claude-code", "codex-cli", "codex-desktop"))


def _write(path: Path, value: dict) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


def _quote_ps(value: str | Path) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def _hook_command(command: str) -> str:
    """The caller supplies one double-quoted absolute .cmd path, no arguments."""
    if not re.fullmatch(r'"[^"\x00-\x1f]+"', command):
        raise ValueError("Expected one quoted absolute wrapper path")
    path = Path(command[1:-1])
    if not path.is_absolute() or path.suffix.lower() != ".cmd":
        raise ValueError("Expected absolute .cmd wrapper")
    return "& " + _quote_ps(path)


def _hooks(ps_command: str, *, claude: bool) -> dict:
    handler = {"type": "command", "command": ps_command, "timeout": 8}
    if claude:
        handler["shell"] = "powershell"
    return {
        "hooks": {
            "SessionStart": [{"matcher": "startup|resume", "hooks": [handler]}],
            "UserPromptSubmit": [{"hooks": [handler]}],
            "Stop": [{"hooks": [handler]}],
            "SessionEnd": [{"hooks": [handler]}],
            **({
                "Notification": [{"matcher": "permission_prompt", "hooks": [handler]}],
                "PermissionRequest": [{"matcher": "AskUserQuestion", "hooks": [handler]}],
            } if claude else {}),
        }
    }


def _offline_env(home: Path, app: str) -> dict:
    env = {
        k: v for k, v in os.environ.items()
        if not re.search(r"(API_KEY|ACCESS_TOKEN|AUTH_TOKEN|ANTHROPIC_|OPENAI_|CLAUDE_CODE_|CODEX_HOME|CLAUDE_CONFIG_DIR)", k, re.I)
    }
    env["PYTHONUTF8"] = "1"
    env["DISABLE_AUTOUPDATER"] = "1"
    if app == "claude-code":
        env.update(CLAUDE_CONFIG_DIR=str(home), DISABLE_TELEMETRY="1",
                   DISABLE_NONESSENTIAL_MODEL_CALLS="1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1")
    else:
        env["CODEX_HOME"] = str(home)
    return env


def _cli(name: str) -> str | None:
    for suffix in (".exe", ".cmd", ""):
        found = shutil.which(name + suffix)
        if found and Path(found).is_file():
            path = Path(found)
            if os.name == "nt" and path.suffix.lower() == ".cmd":
                node = path.parent / "node_modules"
                if name == "claude":
                    exe = node / "@anthropic-ai/claude-code/bin/claude.exe"
                else:
                    arm = platform.machine().lower() in {"arm64", "aarch64"}
                    cpu, npm_cpu = ("aarch64", "arm64") if arm else ("x86_64", "x64")
                    exe = (node / "@openai/codex/node_modules/@openai" / f"codex-win32-{npm_cpu}" /
                           "vendor" / f"{cpu}-pc-windows-msvc" / "bin/codex.exe")
                if exe.is_file():
                    return str(exe.resolve())
            return found
    return None


def _version(exe: str, work: Path, env: dict) -> str | None:
    result = subprocess.run([exe, "--version"], cwd=work, env=env,
                            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=12)
    for line in result.stdout.splitlines():
        if re.search(r"\d+\.\d+\.\d+", line):
            return line.strip()[:120]
    return None


def _prove_claude(exe: str, base: Path, work: Path, env: dict) -> bool:
    # Test the same .cmd-through-PowerShell shape without calling the real
    # bridge. Write only the name of the observed hook, never the hook payload.
    import sys

    marker = base / "startup-marker.txt"
    helper = base / "mark-startup.py"
    helper.write_text(
        "from pathlib import Path\nimport json,sys\no=json.load(sys.stdin)\n"
        "if o.get('hook_event_name') == 'SessionStart': Path(sys.argv[1]).write_text('SessionStart', encoding='utf-8')\n",
        encoding="utf-8",
    )
    wrapper = base / "proof wrapper.cmd"
    # Generated in scratch under caller control, not in the user's project.
    wrapper.write_text(f'@echo off\n"{sys.executable}" "{helper}" "{marker}"\n', encoding="utf-8")
    proof = _write(base / "probe-settings.json", _hooks("& " + _quote_ps(wrapper), claude=True))
    result = subprocess.run(
        [exe, "--init-only", "--setting-sources", "", "--settings", str(proof),
         "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}', "--disable-slash-commands"],
        cwd=work, env=env, capture_output=True, timeout=18,
    )
    return result.returncode == 0 and marker.is_file() and marker.read_text(encoding="utf-8") == "SessionStart"


def _prove_codex(exe: str, work: Path, env: dict) -> list[dict]:
    """List only: no thread/turn or trust methods are accessible from this probe."""
    proc = subprocess.Popen(
        [exe, "app-server", "--listen", "stdio://"], cwd=work, env=env,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        encoding="utf-8", errors="replace",
    )
    queue = Queue()
    def receive():
        try:
            for line in proc.stdout:
                queue.put(line)
        finally:
            queue.put(None)
    Thread(target=receive, daemon=True).start()

    def send(message):
        proc.stdin.write(json.dumps(message) + "\n")
        proc.stdin.flush()

    def read(expected):
        for _ in range(12):
            line = queue.get(timeout=8)
            if line is None:
                return {}
            try:
                response = json.loads(line)
                if response.get("id") == expected:
                    return response.get("result", {})
            except (ValueError, AttributeError):
                continue
        return {}

    try:
        send({"id": 1, "method": "initialize", "params": {
            "clientInfo": {"name": "hearth-hook-probe", "version": "1"}, "capabilities": {"experimentalApi": True}
        }})
        init = read(1)
        if not init:
            return []
        send({"method": "initialized"})
        send({"id": 2, "method": "hooks/list", "params": {"cwds": [str(work)]}})
        return [
            row for group in read(2).get("data", []) for row in group.get("hooks", [])
            if row.get("sourcePath") == str(Path(env["CODEX_HOME"]) / "hooks.json")
        ]
    finally:
        proc.stdin.close()
        try:
            proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=3)


def _desktop_package() -> dict:
    if os.name != "nt":
        return {}
    try:
        check = subprocess.run([
            "powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
            "$a=Get-StartApps | Where-Object {$_.AppID -like 'OpenAI.Codex_*!App'} | Select-Object -First 1; "
            "if($a){$a|ConvertTo-Json -Compress}",
        ], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=8)
        value = json.loads(check.stdout)
        return {"name": value["Name"], "id": value["AppID"]}
    except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError):
        return {}


def probe(app: str, root: Path, hook_command: str) -> dict:
    """Return availability, isolation evidence, and opt-in settings file paths.

    ready = installed runtime executed a no-prompt isolated hook proof.
    partial = configuration prepared/discovered, but explicit user-side
    binding/trust or an actual app session remains unverified.
    blocked = runtime not available or supplied wrapper path invalid.
    """
    if app not in _CODES:
        return {"status": "blocked", "reason": "Unknown monitor app.", "paths": {}}
    claude = app == "claude-code"
    docs = [_CLAUDE_DOCS, _CLAUDE_CLI_DOCS] if claude else [_CODEX_DOCS, _CODEX_UPSTREAM]
    if app == "codex-desktop":
        docs.append(_DESKTOP_DOCS)
    try:
        command = _hook_command(hook_command)
    except ValueError as exc:
        return {"status": "blocked", "reason": str(exc), "paths": {}, "official_sources": docs}
    app_root = root / app
    settings = app_root / ("settings.json" if claude else ".codex/hooks.json")
    _write(settings, _hooks(command, claude=claude))
    paths = {"settings": str(settings)}
    exe = _cli("claude" if claude else "codex")
    desktop = _desktop_package() if app == "codex-desktop" else {}
    info = {"official_sources": docs, "paths": paths}
    if desktop:
        info["desktop_app"] = desktop
    if exe:
        paths["executable"] = exe
    if not exe and not desktop:
        return {**info, "status": "blocked", "reason": "Application not found; template only."}
    if claude:
        info["launch_args"] = ["--settings", str(settings)]
        info["launchable"] = bool(exe) and os.name == "nt"
        info["surface"] = "Claude Code terminal (new opt-in sessions only)"
        info["approval_behavior"] = (
            "Observe permission_prompt notifications; keep Claude's normal approval UI. "
            "Terminal notifications can take about six idle seconds. "
            "Agent SDK / VS Code permission notifications require Claude Code 2.1.233 or later."
        )
        # A real SessionStart proof says nothing about native permission UI delivery.
        info["true_wait_verified"] = False
    else:
        info["project_destination"] = ".codex/hooks.json"
        info["manual_trust"] = "Review in /hooks or the Desktop hook settings and trust this hook explicitly. Do not replace an existing hooks file; merge only the intended events."
    if not exe:
        return {**info, "status": "partial", "reason": "Desktop is installed; its hook registration or execution was not verified."}
    try:
        with TemporaryDirectory(prefix="hearth-monitor-check-", dir=app_root, ignore_cleanup_errors=True) as folder:
            base = Path(folder)
            home = base / "isolated-home"
            work = base / "empty-project"
            home.mkdir()
            work.mkdir()
            env = _offline_env(home, app)
            info["version"] = _version(exe, work, env)
            if claude:
                verified = _prove_claude(exe, base, work, env)
                info["observed_hook"] = "SessionStart" if verified else None
                return {
                    **info, "status": "ready" if verified else "partial", "launchable": info["launchable"] and verified,
                    "reason": "Installed CLI ran an isolated SessionStart hook without model traffic. New opt-in terminal sessions use the staged --settings file. An actual permission dialog was not exercised."
                    if verified else "Settings staged; installed CLI did not confirm the isolated SessionStart marker.",
                }
            _write(home / "hooks.json", _hooks(command, claude=False))
            hooks = _prove_codex(exe, work, env)
            info["discovered_hooks"] = {row["eventName"]: row.get("trustStatus") for row in hooks}
            info["true_wait_verified"] = False
            if app == "codex-desktop":
                if not desktop:
                    return {**info, "status": "blocked", "reason": "Desktop package not found; any discovery evidence is for the CLI only."}
                return {**info, "status": "partial", "reason": "Desktop Start entry detected; isolated Codex CLI discovery is not validation of the Desktop session. Project placement and trust are manual."}
            return {
                **info, "status": "partial",
                "reason": "Installed Codex app-server discovered staged hooks without a model call; the hooks remain untrusted and no hook was run."
                if hooks else "Settings staged; installed Codex app-server did not confirm hook discovery.",
            }
    except (OSError, subprocess.SubprocessError, ValueError, Empty):
        return {**info, "status": "partial", "launchable": False, "reason": "Settings staged but the isolated installed-CLI proof could not complete."}



