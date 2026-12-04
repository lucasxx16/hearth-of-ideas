"""Read-only Pi and DeepSeek Harness discovery for the Hearth monitor.

This adapter never attaches to sessions, reads transcripts, launches a client,
or installs hooks. Installed API artifacts describe capability, not an active wait.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil

_DSH = "@deepseek-ai/dsh"
_PI = "@earendil-works/pi-coding-agent"
_PACKAGES = {"pi": (_PI, "@mariozechner/pi-coding-agent"), "dsh": (_DSH,)}
_DOCS = {
    "pi": [
        "https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md",
        "https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/rpc.md",
    ],
    "dsh": ["https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/approval.md"],
}


def _read(path: Path, max_bytes: int = 2 * 1024 * 1024) -> str:
    # All callers use fixed package metadata / published API paths, never user state.
    try:
        with path.open("rb") as data:
            raw = data.read(max_bytes + 1)
        return raw.decode("utf-8-sig") if len(raw) <= max_bytes else ""
    except (OSError, UnicodeError):
        return ""


def _package_for(app: str, binary: Path) -> tuple[Path, str] | None:
    try:
        resolved = binary.resolve(strict=True)
    except (OSError, RuntimeError):
        return None
    # On Windows npm shims sit beside node_modules; on Unix npm usually uses
    # <prefix>/lib/node_modules and resolves the symlink into the package.
    parent = binary.parent
    for name in _PACKAGES[app]:
        candidates = [parent / "node_modules" / name,
                      parent.parent / "lib" / "node_modules" / name,
                      *resolved.parents[:3]]
        for package in dict.fromkeys(candidates):
            try:
                manifest = json.loads(_read(package / "package.json", 128 * 1024))
            except ValueError:
                continue
            if not isinstance(manifest, dict) or manifest.get("name") != name:
                continue
            bins = manifest.get("bin")
            target = bins.get(app) if isinstance(bins, dict) else bins
            version = manifest.get("version")
            if not isinstance(target, str) or not isinstance(version, str):
                continue
            try:
                entry = (package / target).resolve(strict=True)
                if not entry.is_file() or not entry.is_relative_to(package.resolve(strict=True)):
                    continue
            except (OSError, RuntimeError):
                continue
            if entry == resolved or name in _read(binary, 32 * 1024).replace(chr(92), "/"):
                return package, version
    return None


def probe(app: str, root: Path, hook_command: str) -> dict:
    """Report an installed agent and passive observability without touching its session."""
    del root, hook_command  # interface parity only; this probe makes no writes
    app = app.strip().lower()
    paths: list[str] = []
    record: dict = {"app": app, "status": "blocked", "paths": paths, "docs": _DOCS.get(app, [])}
    if app not in _PACKAGES:
        return {**record, "reason": "Unsupported application for this discovery adapter."}

    candidates = [shutil.which(app + ".cmd"), shutil.which(app)] if os.name == "nt" else [shutil.which(app)]
    if os.name == "nt" and os.environ.get("APPDATA"):
        candidates.append(str(Path(os.environ["APPDATA"]) / "npm" / (app + ".cmd")))
    for raw in dict.fromkeys(p for p in candidates if p):
        binary = Path(raw)
        if not binary.is_file():
            continue
        paths.append(str(binary))
        verified = _package_for(app, binary)
        if verified is None:
            continue
        package, version = verified
        paths.append(str(package))
        info = {**record, "status": "partial", "version": version, "binary": str(binary),
                "approval_wait_observable": False, "writes": []}
        if app == "pi":
            types = package / "dist" / "core" / "extensions" / "types.d.ts"
            rpc = package / "docs" / "rpc.md"
            if types.is_file():
                paths.append(str(types))
            if rpc.is_file():
                paths.append(str(rpc))
            rpc_supported = "extension_ui_request" in _read(rpc)
            node_raw = shutil.which("node.exe" if os.name == "nt" else "node")
            node = Path(node_raw).resolve() if node_raw else None
            bins = json.loads(_read(package / "package.json", 128 * 1024))["bin"]
            entry = (package / (bins["pi"] if isinstance(bins, dict) else bins)).resolve()
            extension = Path(__file__).with_name("hearth_pi_wait.mjs").resolve()
            if node and node.is_file() and extension.is_file() and rpc_supported:
                return {**info, "status": "ready", "launchable": os.name == "nt",
                        "node": str(node), "entry": str(entry), "extension": str(extension),
                        "rpc_ui_request_documented": True,
                        "reason": "A new scoped Pi session can report its Hearth input dialog. Existing sessions are not watched."}
            return {**info, "rpc_ui_request_documented": rpc_supported,
                    "reason": ("No passive wait/approval event was verified for existing Pi TUI sessions. "
                               "The documented extension_ui_request belongs to the RPC client that owns the session; "
                               "tool_call and idle do not prove a user is being asked. No extension was installed.")}
        audit = (package / "node_modules" / "@deepseek-ai" / "dsh-user-approval" / "lib" / "index.js")
        published = _read(audit)
        known = "approval/asked" in published and "approval/decided" in published
        if known:
            paths.append(str(audit))
        return {**info, "internal_approval_audit_documented": known,
                "reason": ("DSH has an in-process approval audit seam, but no passive external subscription "
                           "for this installed application has been verified. The adapter does not compose a plugin, "
                           "subscribe as an approval handler, or open session logs.")}

    return {**record, "reason": "No matching official npm launcher and package could be verified."}
