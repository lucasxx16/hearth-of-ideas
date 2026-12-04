import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from hearth_monitor import bridge, filtered_link, normalize

class PassiveBridge(unittest.TestCase):
 def test_alias_and_allowed_links(self):
  self.assertEqual(normalize(' Claude Code '),'claude-code')
  self.assertEqual(normalize('Codex'),'codex-desktop')
  self.assertTrue(filtered_link('https://chatgpt.com/c/fixture'))
  for bad in ['file:///C:/test','https://chatgpt.com.evil.test/c/x','https://name@chatgpt.com/c/x',
              'https://chatgpt.com:444/c/x','https://chatgpt.com/share/x']:
   self.assertEqual(filtered_link(bad),'')

 def test_preflight_not_pending(self):
  with TemporaryDirectory() as d:
   root=Path(d)
   for app in ['claude-code','codex-cli','codex-desktop','cursor','kiro','pi','dsh','pytorch']:
    self.assertFalse(bridge(root,app,{'hook_event_name':'PermissionRequest','session_id':'test'}))
   self.assertFalse((root/'action-inbox').exists())

 def test_claude_question_only_permission_hook(self):
  with TemporaryDirectory() as d:
   root=Path(d)
   frame={'hook_event_name':'PermissionRequest','session_id':'test','tool_name':'Bash'}
   self.assertFalse(bridge(root,'claude-code',frame))
   frame['tool_name']='AskUserQuestion'
   self.assertTrue(bridge(root,'claude-code',frame))
   self.assertTrue(bridge(root,'claude-code',{**frame,'hook_event_name':'Notification','notification_type':'permission_prompt'}))
   self.assertEqual(len(list((root/'action-inbox').glob('*.json'))),1)

 def test_notification_is_deduplicated_minimized_and_resolved(self):
  with TemporaryDirectory() as d:
   root=Path(d)
   hook={'hook_event_name':'Notification','notification_type':'permission_prompt','session_id':'private-session',
         'prompt':'private prompt','transcript_path':'PRIVATE','tool_input':{'cmd':'DO NOT SAVE'}}
   self.assertTrue(bridge(root,'claude-code',hook))
   self.assertTrue(bridge(root,'claude-code',hook))
   actions=list((root/'action-inbox').glob('*.json'))
   self.assertEqual(len(actions),1)
   raw=actions[0].read_text(encoding='utf-8')
   self.assertNotIn('private-session',raw);self.assertNotIn('private prompt',raw);self.assertNotIn('DO NOT SAVE',raw)
   self.assertEqual(json.loads(raw)['url'],'')
   bridge(root,'claude-code',{'hook_event_name':'PostToolUse','session_id':'private-session'})
   self.assertEqual(json.loads(actions[0].read_text(encoding='utf-8'))['state'],'pending')
   bridge(root,'claude-code',{'hook_event_name':'Stop','session_id':'private-session'})
   self.assertEqual(json.loads(actions[0].read_text(encoding='utf-8'))['state'],'resolved')

if __name__=='__main__': unittest.main()
