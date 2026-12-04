"""Publish or resolve an explicit user-action receipt for Hearth; never approves or navigates."""
from __future__ import annotations
import argparse
import json
import os
from pathlib import Path
import re
import tempfile
import time

def write_action(inbox: Path, item_id: str, title: str, url: str, detail: str = "",
                 expires_at: int | None = None, state: str = "pending", kind: str | None = None) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", item_id):
        raise ValueError("Choose an action ID of 1-64 letters, digits, hyphens or underscores.")
    if kind not in (None, "question", "approval", "error"):
        raise ValueError("Unknown action kind.")
    if state not in ("pending", "resolved"):
        raise ValueError("Unknown action state.")
    if state == "pending" and (not title.strip() or not url.startswith("https://")):
        raise ValueError("A pending action needs a title and an approved HTTPS task link.")
    if len(title.encode("utf-8")) > 420 or len(detail.encode("utf-8")) > 1600 or len(url) > 2048:
        raise ValueError("Title, detail or link is too long.")
    inbox.mkdir(parents=True, exist_ok=True)
    path = inbox / (item_id + ".json")
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(dir=inbox, suffix=".tmp", delete=False, mode="w", encoding="utf-8") as f:
            tmp = f.name
            json.dump(dict(schema=1, id=item_id, title=title, detail=detail, url=url,
                           expires_at=expires_at, state=state, kind=kind), f, ensure_ascii=False)
        os.replace(tmp, path)
    finally:
        if tmp and os.path.exists(tmp):
            os.unlink(tmp)
    return path

def main() -> None:
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--inbox", type=Path)
    args.add_argument("action", choices=("need", "error", "resolve"))
    args.add_argument("id")
    args.add_argument("--title", default="")
    args.add_argument("--url", default="")
    args.add_argument("--detail", default="")
    args.add_argument("--expires-minutes", type=int)
    spec = args.parse_args()
    if spec.inbox is None:
        root = os.environ.get("LOCALAPPDATA")
        if not root:
            args.error("Pass --inbox or set LOCALAPPDATA.")
        spec.inbox = Path(root) / "Hearth22" / "action-inbox"
    if spec.expires_minutes is not None and not 1 <= spec.expires_minutes <= 10080:
        args.error("Expiration must be within 1-10080 minutes.")
    expires_at = int(time.time() * 1000) + spec.expires_minutes * 60000 if spec.expires_minutes else None
    try:
        print(write_action(spec.inbox, spec.id, spec.title, spec.url, spec.detail,
                           expires_at, "resolved" if spec.action == "resolve" else "pending",
                           "error" if spec.action == "error" else None))
    except (ValueError, OSError) as exc:
        args.error(str(exc))

if __name__ == "__main__":
    main()
