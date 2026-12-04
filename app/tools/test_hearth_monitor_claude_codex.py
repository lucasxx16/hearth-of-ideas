"""Offline contract plus installed-CLI checks for the Hearth integrations.

The installed check invokes only --init-only/app-server discovery, never a chat
turn. Approval payloads below are deterministic synthetic messages, not proof
of an observed interactive wait. All receipts stay inside a temporary directory.
"""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

import hearth_monitor as monitor
import hearth_monitor_claude_codex as vendor


class Contract(unittest.TestCase):
    def test_vendor_settings_never_add_approval_decisions(self):
        sample = r'"C:\Hearth Temp\hearth-hook.cmd"' if sys.platform == "win32" else '"/tmp/hearth-hook.cmd"'
        command = vendor._hook_command(sample)
        claude = vendor._hooks(command, claude=True)["hooks"]
        self.assertEqual(claude["Notification"][0]["matcher"], "permission_prompt")
        self.assertEqual(claude["PermissionRequest"][0]["matcher"], "AskUserQuestion")
        self.assertIn("SessionEnd", claude)
        self.assertNotIn("PermissionRequest", vendor._hooks(command, claude=False)["hooks"])
        self.assertNotIn("PreToolUse", claude)
        for groups in claude.values():
            for group in groups:
                self.assertEqual(group["hooks"][0]["command"], command)
        for bad in ('"relative.cmd"', r'"C:\a.exe"', r'"C:\a.cmd" extra'):
            with self.assertRaises(ValueError):
                vendor._hook_command(bad)

    def test_synthetic_wait_one_receipt_then_close_no_payload_retained(self):
        with TemporaryDirectory(prefix="hearth-claude-contract-") as d:
            root = Path(d)
            bridge = Path(monitor.__file__).resolve()
            marker = "HEARTH_SYNTHETIC_NOT_REAL_SECRET"
            session = "hearth-offline-session-fixture"
            base = {"session_id": session, "transcript_path": marker, "message": marker,
                    "tool_input": {"command": marker}, "cwd": marker}
            argv = [sys.executable, str(bridge), "--root", str(root), "hook", "claude-code"]
            def send(hook, **fields):
                result = subprocess.run(argv, input=json.dumps(dict(base, hook_event_name=hook, **fields)),
                                        text=True, capture_output=True, timeout=5)
                self.assertEqual((result.returncode, result.stdout, result.stderr), (0, "", ""))
            send("PreToolUse", tool_name="Bash")
            send("Notification", notification_type="idle_prompt")
            self.assertFalse(list((root / "action-inbox").glob("*.json")))
            for _ in range(2):
                send("Notification", notification_type="permission_prompt")
            files = list((root / "action-inbox").glob("*.json"))
            self.assertEqual(len(files), 1)
            record = json.loads(files[0].read_text(encoding="utf-8"))
            self.assertEqual((record["state"], record["app"]), ("pending", "claude-code"))
            for model in root.rglob("*.json"):
                text = model.read_text(encoding="utf-8")
                self.assertNotIn(marker, text)
                self.assertNotIn(session, text)
            send("Stop")
            self.assertEqual(json.loads(files[0].read_text(encoding="utf-8"))["state"], "resolved")


def installed() -> int:
    with TemporaryDirectory(prefix="hearth-claude-codex-installed-", ignore_cleanup_errors=True) as here:
        root = Path(here)
        claude = monitor.prepare(root, "claude-code")
        codex = monitor.prepare(root, "codex-cli")
        print(json.dumps({"claude-code": claude, "codex-cli": codex}, ensure_ascii=True))
        return 0 if (claude.get("observed_hook") == "SessionStart" and
                     claude.get("true_wait_verified") is False and
                     codex.get("discovered_hooks")) else 1


if __name__ == "__main__":
    if sys.argv[1:] == ["--installed"]:
        raise SystemExit(installed())
    unittest.main()
