import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
import hearth_monitor as monitor

@unittest.skipUnless(os.name == "nt", "Windows-only launcher")
class ClaudeLaunchTest(unittest.TestCase):
    def test_scoped_start_only_after_verified_probe(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            base = root / "monitor-configs" / "claude-code"
            base.mkdir(parents=True)
            executable = root / "claude.exe"
            executable.touch()
            settings = base / "settings.json"
            settings.touch()
            row = {"app":"claude-code","status":"ready","paths":{"executable":str(executable),"settings":str(settings)}}
            with patch("subprocess.Popen") as call:
                with self.assertRaises(ValueError):
                    monitor.launch_verified(root, row)
                call.assert_not_called()
                monitor.launch_verified(root, {**row, "launchable":True})
                call.assert_called_once()
                args, kwargs = call.call_args
                self.assertEqual(args[0],[str(executable),"--settings",str(settings)])
                self.assertEqual(kwargs["cwd"],base / "workspace")
                self.assertTrue(kwargs["cwd"].is_dir())
    def test_settings_outside_scope_are_rejected(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            exe = root / "claude.exe"
            outside = root / "settings.json"
            exe.touch(); outside.touch()
            with patch("subprocess.Popen") as call:
                with self.assertRaises(ValueError):
                    monitor.launch_verified(root,{"app":"claude-code","status":"ready","launchable":True,
                                    "paths":{"executable":str(exe),"settings":str(outside)}})
                call.assert_not_called()
