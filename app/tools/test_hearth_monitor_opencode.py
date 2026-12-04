import json
import tempfile
from pathlib import Path
from unittest import TestCase, mock
import hearth_monitor_opencode as h

class OpenCodeConnectionTests(TestCase):
    def test_session_list_does_not_guess(self):
        self.assertEqual(h.choose_session(b""), ("started", None))
        self.assertEqual(h.choose_session(b"[]"), ("started", None))
        self.assertEqual(h.choose_session(b'[{"id":"ses_abc"}]'), ("opencode_resumed", "ses_abc"))
        self.assertEqual(h.choose_session(b'[{"id":"ses_a"},{"id":"ses_b"}]'), ("choose_session", None))
        with self.assertRaises(ValueError):
            h.choose_session(b'[{"id":"--unsafe"}]')
        with self.assertRaises(ValueError):
            h.choose_session(b'{"id":"ses_a"}')

    @mock.patch.object(h.subprocess, "Popen")
    @mock.patch.object(h.subprocess, "run")
    @mock.patch.object(h, "find_executable", return_value=Path("tested-opencode.exe"))
    def test_cli_resume_does_not_send_prompt(self, _exe, listed, popen):
        listed.return_value = mock.Mock(returncode=0, stdout=b'[{"id":"ses_verified"}]')
        popen.return_value.pid = 123
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            self.assertEqual(h.launch(root), ("opencode_resumed", 123))
            args, kwargs = popen.call_args
            self.assertEqual(args[0][2:], ["--pure", "--hostname", "127.0.0.1", "--session", "ses_verified"])
            self.assertTrue(Path(kwargs["env"]["XDG_DATA_HOME"]).is_relative_to(root))
            self.assertNotIn("--prompt", args[0])
            self.assertNotIn("--auto", args[0])
            self.assertNotIn("run", args[0])

    @mock.patch.object(h.subprocess, "Popen")
    @mock.patch.object(h.subprocess, "run")
    @mock.patch.object(h, "find_executable", return_value=Path("tested-opencode.exe"))
    def test_several_sessions_open_picker_with_no_session_selected(self, _exe, listed, popen):
        listed.return_value = mock.Mock(returncode=0, stdout=json.dumps([{"id":"ses_a"},{"id":"ses_b"}]).encode())
        popen.return_value.pid = 123
        with tempfile.TemporaryDirectory() as tmp:
            self.assertEqual(h.launch(Path(tmp)), ("opencode_choose", 123))
            self.assertNotIn("--session", popen.call_args.args[0])
            self.assertNotIn("--prompt", popen.call_args.args[0])

    @mock.patch.object(h.subprocess, "Popen")
    @mock.patch.object(h, "find_executable", return_value=None)
    def test_missing_cli_starts_nothing(self, _exe, popen):
        self.assertEqual(h.launch(Path(".")), ("unavailable", None))
        popen.assert_not_called()
