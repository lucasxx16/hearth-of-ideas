from __future__ import annotations

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from hearth_monitor_dsh import Observer, parse_wait


def env(typ, **kwargs):
    return {"type": "server-request", "rpcId": "r1", "method": typ,
            "payload": {"type": typ, "sessionId": "s1", **kwargs}}


class TestDshObserver(TestCase):
    def test_no_wait_from_non_prompt_records_or_incomplete_frame(self):
        self.assertIsNone(parse_wait(env("session/event", event={"type": "approval/asked"})))
        self.assertIsNone(parse_wait(env("session/event", text="please answer")))
        self.assertIsNone(parse_wait(env("question/requested", questions=[])))
        self.assertIsNone(parse_wait(env("question/resolved", questionRpcId="r1", outcome="junk")))

    def test_real_frame_shape_is_deduped_resolves_and_is_minimal(self):
        with TemporaryDirectory() as d:
            o = Observer(Path(d), "proof")
            bad = "SHOULD_NOT_PERSIST_test_payload"
            pending = env("question/requested", questions=[{"question": bad}])
            self.assertEqual(o.feed(pending), "pending")
            self.assertIsNone(o.feed(pending))
            [p] = (Path(d) / "action-inbox").glob("*.json")
            data = p.read_text(encoding="utf-8")
            self.assertNotIn(bad, data)
            self.assertEqual(json.loads(data)["kind"], "question")
            self.assertEqual(o.feed(env("question/resolved", questionRpcId="r1", outcome="cancelled")), "resolved")
            self.assertEqual(json.loads(p.read_text(encoding="utf-8"))["state"], "resolved")

    def test_approval_and_shutdown_only_clear_same_scoped_receipt(self):
        with TemporaryDirectory() as d:
            root = Path(d)
            a = Observer(root, "app1")
            b = Observer(root, "app2")
            request = env("approval/requested", approvalId="a1", toolName="fiction", reason="private-reason")
            self.assertEqual(a.feed(request), "pending")
            self.assertEqual(b.feed(request), "pending")
            a.close()
            states = {(v["state"], v.get("kind")) for v in
                      (json.loads(p.read_text(encoding="utf-8")) for p in (root / "action-inbox").glob("*.json"))}
            self.assertEqual(states, {("resolved", None), ("pending", "approval")})
