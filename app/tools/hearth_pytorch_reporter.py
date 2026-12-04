"""Opt-in local PyTorch receipts for Hearth: no collector, socket, or loader.

Construct once per training run; call emit() only with values you want to share.
It returns False when a receipt cannot be validated/published. Check that value
if desired; reporting failure does not raise into your training loop.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import tempfile
import time
from pathlib import Path, PureWindowsPath
from uuid import uuid4


_STAGES = frozenset(("started", "progress", "completed", "failed"))
_RUN_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,63}\Z")
_CONTROL = re.compile(r"[\x00-\x1f\x7f]")
_SCHEME = re.compile(r"^[A-Za-z][A-Za-z0-9+.-]*:")


def default_inbox() -> Path | None:
    """Use the current Windows user's private local application directory."""
    local = os.environ.get("LOCALAPPDATA")
    return Path(local) / "Hearth22" / "pytorch-inbox" if local else None


def _text(value: object, length: int) -> str | None:
    if isinstance(value, str):
        value = value.strip()
        if value and len(value) <= length and not _CONTROL.search(value):
            return value
    return None


def _checkpoint(value: os.PathLike[str] | str) -> str | None:
    raw = _text(os.fspath(value), 1024)
    if not raw or raw.startswith(("\\\\", "//")):
        return None
    # Accept explicit local paths, not network shares, object-store URIs,
    # device namespaces, or a drive-relative path whose location is ambiguous.
    windows = PureWindowsPath(raw)
    if windows.drive and not windows.is_absolute():
        return None
    if _SCHEME.match(raw) and not re.match(r"^[A-Za-z]:[\\/]", raw):
        return None
    return raw


class Reporter:
    """Write one immutable event file for each explicit call.

    Keep progress sparse (for example once per epoch), not once per batch.
    Metadata provided by callers is written verbatim after validation; do not
    include API keys, full logs, or private data you don't want in Hearth.
    This class does not read, load, move, or receive the checkpoint itself.
    """

    def __init__(
        self,
        run_id: str | None = None,
        title: str = "PyTorch training",
        inbox: os.PathLike[str] | str | None = None,
        *, attention_inbox: os.PathLike[str] | str | None = None,
    ) -> None:
        self.run_id = uuid4().hex if run_id is None else run_id
        self.title = title
        self.inbox = inbox
        self.attention_inbox = attention_inbox

    def emit(
        self,
        stage: str,
        *,
        step: int | None = None,
        loss: float | None = None,
        checkpoint: os.PathLike[str] | str | None = None,
        summary: str | None = None,
        needs_attention: bool = True,
    ) -> bool:
        """Return True only after atomically publishing the complete receipt."""
        temporary: Path | None = None
        try:
            if stage not in _STAGES or not isinstance(self.run_id, str) or not _RUN_ID.fullmatch(self.run_id):
                return False
            title = _text(self.title, 180)
            if title is None:
                return False
            event_id = uuid4().hex
            receipt = {
                "schema": 1,
                "event_id": event_id,
                "run_id": self.run_id,
                "stage": stage,
                "title": title,
            }
            if step is not None:
                if isinstance(step, bool) or not isinstance(step, int) or not 0 <= step <= 2**53 - 1:
                    return False
                receipt["step"] = step
            if loss is not None:
                if isinstance(loss, bool) or not isinstance(loss, (float, int)) or not math.isfinite(loss):
                    return False
                receipt["loss"] = float(loss)
            if checkpoint is not None:
                local_checkpoint = _checkpoint(checkpoint)
                if local_checkpoint is None:
                    return False
                receipt["checkpoint"] = local_checkpoint
            if summary is not None:
                clean_summary = _text(summary, 1000)
                if clean_summary is None:
                    return False
                receipt["summary"] = clean_summary
            inbox = Path(self.inbox) if self.inbox is not None else default_inbox()
            if inbox is None:
                return False
            inbox.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(
                dir=inbox, prefix=".hearth-", suffix=".tmp", mode="w",
                encoding="utf-8", newline="\n", delete=False,
            ) as stream:
                temporary = Path(stream.name)
                json.dump(receipt, stream, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
                stream.write("\n")
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, inbox / f"{event_id}.json")
            if stage == 'completed' or (stage == 'failed' and needs_attention is True):
                self._attention(inbox, stage, event_id)
            return True
        except Exception:
            # A bad value, unavailable drive, or permission failure should not
            # change training success. No automatic logging/secret disclosure.
            return False
        finally:
            if temporary is not None:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    pass

    def _attention(self, inbox: Path, stage: str, event_id: str) -> None:
        # Do not send exception text, checkpoint, command line or training metadata.
        # A separately named mailbox also lets tests/custom jobs remain isolated.
        try:
            root = (Path(self.attention_inbox) if self.attention_inbox is not None
                    else inbox.parent / "action-inbox" if self.inbox is None else None)
            if root is None or root.resolve() == inbox.resolve():
                return
            now = int(time.time() * 1000)
            scope = hashlib.sha256(self.run_id.encode("ascii")).hexdigest()[:24]
            prefix = "torch-error-" + scope + "-"
            rows = []
            for existing in root.glob(prefix + "*.json"):
                if not existing.is_symlink() and existing.is_file() and existing.stat().st_size <= 8192:
                    rows.append(existing)
                if len(rows) >= 128:
                    break
            from hearth_monitor import atomic_json
            for previous in rows:
                try:
                    item = json.loads(previous.read_text(encoding="utf-8"))
                    if item.get("kind") != "error" or item.get("app") != "pytorch" or item.get("id") != previous.stem:
                        continue
                    if item.get("state") != "pending":
                        continue
                    if stage == "completed":
                        item.update(state="resolved", expires_at=now)
                        atomic_json(previous, item)
                    elif isinstance(item.get("expires_at"), int) and item["expires_at"] > now:
                        return
                except (OSError, ValueError, AttributeError):
                    continue
            if stage == "failed":
                key = prefix + event_id[:16]
                atomic_json(root / (key + ".json"), {
                    "schema": 1, "id": key, "kind": "error", "state": "pending",
                    "app": "pytorch", "title": "PyTorch", "url": "",
                    "expires_at": now + 86_400_000,
                })
        except Exception:
            pass  # A notification failure must never change the training result.
