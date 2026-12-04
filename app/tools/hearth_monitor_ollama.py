"""Read-only Ollama status for the default local listener. No model requests."""
from __future__ import annotations

import http.client
import json
import re

_MAX_RESPONSE = 131072

def _get(path: str) -> object:
    if path not in ("/api/version", "/api/ps"):
        raise ValueError("unsupported Ollama operation")
    conn = http.client.HTTPConnection("127.0.0.1", 11434, timeout=1.2)
    try:
        conn.request("GET", path, headers={"Accept": "application/json"})
        reply = conn.getresponse()
        if reply.status != 200:
            raise ValueError("unexpected Ollama status")
        raw = reply.read(_MAX_RESPONSE + 1)
        if len(raw) > _MAX_RESPONSE:
            raise ValueError("oversize Ollama reply")
        return json.loads(raw)
    finally:
        conn.close()

def probe(app, root, hook_command):
    del root, hook_command
    if app != "ollama":
        raise ValueError("expected ollama")
    try:
        v = _get("/api/version")
        version = v.get("version") if isinstance(v, dict) else None
        if not isinstance(version, str) or not re.fullmatch(r"\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.+-]{1,36})?", version):
            raise ValueError("invalid Ollama version")
    except (OSError, ValueError, http.client.HTTPException):
        return {"status": "blocked", "reason": "No verified Ollama listener at 127.0.0.1:11434."}
    try:
        data = _get("/api/ps")
        models = data.get("models") if isinstance(data, dict) else None
        if not isinstance(models, list) or len(models) > 1000 or any(not isinstance(x, dict) for x in models):
            raise ValueError("invalid running models")
    except (OSError, ValueError, http.client.HTTPException):
        return {"status": "partial", "version": version, "reason": "Local server answered, but running model count was unavailable."}
    return {"status": "ready", "version": version, "loaded_models": len(models),
            "launchable": False, "reason": "Read-only local service and loaded model count; no prompts sent."}
