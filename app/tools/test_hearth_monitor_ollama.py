import unittest
from unittest.mock import patch
import hearth_monitor_ollama as mod
class OllamaProbeTest(unittest.TestCase):
    def test_success_preserves_count_not_names(self):
        with patch.object(mod, "_get", side_effect=[{"version":"1.2.3"}, {"models":[{"name":"private-model"}]}]) as get:
            result=mod.probe("ollama", None, "")
        self.assertEqual(result["status"], "ready")
        self.assertEqual(result["loaded_models"], 1)
        self.assertNotIn("private-model", repr(result))
        self.assertEqual([x.args[0] for x in get.call_args_list], ["/api/version","/api/ps"])
    def test_idle(self):
        with patch.object(mod,"_get", side_effect=[{"version":"1.2.3"}, {"models":[]}]):
            self.assertEqual(mod.probe("ollama",None,"")["loaded_models"],0)
    def test_offline(self):
        with patch.object(mod,"_get", side_effect=ConnectionRefusedError):
            self.assertEqual(mod.probe("ollama",None,"")["status"], "blocked")
    def test_malformed_models_is_partial(self):
        with patch.object(mod,"_get", side_effect=[{"version":"1.2.3"}, {"models":[0]}]):
            self.assertEqual(mod.probe("ollama",None,"")["status"], "partial")
    def test_other_paths_denied(self):
        with self.assertRaises(ValueError):
            mod._get("/api/generate")
