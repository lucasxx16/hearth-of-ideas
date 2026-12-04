from __future__ import annotations

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, mock
import json

from hearth_pytorch_reporter import Reporter


class TestReporter(TestCase):
    def test_valid_rows_have_unique_ids_utf8_and_contract_fields(self):
        with TemporaryDirectory() as directory:
            inbox = Path(directory) / "inbox"
            reporter = Reporter("proof-train", "小肥鱼 工装", inbox)
            self.assertFalse(inbox.exists())
            self.assertTrue(reporter.emit("started", step=0))
            self.assertTrue(reporter.emit("completed", step=24, loss=.125,
                                          checkpoint=r"C:\Proof\weights.pt"))
            files = list(inbox.iterdir())
            self.assertEqual(2, len(files))
            for p in files:
                row = json.loads(p.read_text(encoding="utf-8"))
                self.assertEqual("小肥鱼 工装", row["title"])
                self.assertEqual("proof-train", row["run_id"])
                self.assertEqual(1, row["schema"])
                self.assertEqual(p.stem, row["event_id"])
                self.assertRegex(p.name, r"^[a-f0-9]{32}\.json$")

    def test_invalid_values_never_create_receipts(self):
        with TemporaryDirectory() as directory:
            inbox = Path(directory) / "inbox"
            reporter = Reporter("train", inbox=inbox)
            self.assertFalse(reporter.emit("pause"))
            self.assertFalse(reporter.emit("progress", loss=float("nan")))
            self.assertFalse(reporter.emit("progress", step=-1))
            self.assertFalse(reporter.emit("completed", checkpoint="https://example.com/checkpoint"))
            self.assertFalse(reporter.emit("completed", checkpoint=r"\\host\share\weights.pt"))
            self.assertFalse(Reporter("../unsafe", inbox=inbox).emit("started"))
            self.assertFalse(inbox.exists())

    def test_failed_publication_is_nonfatal_and_cleans_scratch(self):
        with TemporaryDirectory() as directory:
            inbox = Path(directory) / "inbox"
            reporter = Reporter("train", inbox=inbox)
            with mock.patch("hearth_pytorch_reporter.os.replace", side_effect=PermissionError):
                self.assertFalse(reporter.emit("started"))
            self.assertEqual([], list(inbox.iterdir()))

    def test_attention_only_for_actionable_terminal_failure_and_clears(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            mailbox = root / "actions"
            r = Reporter("train", inbox=root/"train", attention_inbox=mailbox)
            self.assertTrue(r.emit("failed", needs_attention=False))
            self.assertFalse(mailbox.exists())
            self.assertTrue(r.emit("failed", summary="private failure details"))
            self.assertTrue(r.emit("failed"))
            files = list(mailbox.glob("*.json"))
            self.assertEqual(len(files), 1)
            row = json.loads(files[0].read_text(encoding="utf-8"))
            self.assertEqual((row["kind"],row["state"]), ("error","pending"))
            self.assertNotIn("private failure details",str(row))
            self.assertTrue(r.emit("completed"))
            self.assertEqual(json.loads(files[0].read_text(encoding="utf-8"))["state"], "resolved")
            self.assertTrue(r.emit("failed"))
            fresh = [p for p in mailbox.glob("*.json") if p != files[0]]
            self.assertEqual(len(fresh), 1)
