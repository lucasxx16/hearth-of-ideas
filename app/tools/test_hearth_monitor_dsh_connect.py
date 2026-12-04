import sys,socket,threading,unittest
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from unittest.mock import patch
sys.path.insert(0,'app/tools')
import hearth_monitor_dsh as d
class Server(BaseHTTPRequestHandler):
 def do_GET(self):
  self.server.seen.append(self.path)
  self.send_response(200); self.send_header('Content-Type','text/html'); self.end_headers()
  self.wfile.write(self.server.html)
 def log_message(self,*args): pass
class TestNormal(unittest.TestCase):
 def setUp(self):
  self.s=ThreadingHTTPServer(('127.0.0.1',0),Server)
  self.s.seen=[]; self.s.html=b'<title>DeepSeek Harness</title><link href="/manifest.webmanifest"><script src="/assets/index-a.js"></script><div id="root"></div>'
  self.t=threading.Thread(target=self.s.serve_forever,daemon=True)
  self.t.start()
 def tearDown(self): self.s.shutdown(); self.s.server_close(); self.t.join()
 def test_reuse_without_inspecting_sessions_or_launching(self):
  with patch.object(d,'DSH_PORT',self.s.server_port), patch.object(d.webbrowser,'open',return_value=True) as opener, patch.object(d.subprocess,'Popen') as popen:
   self.assertEqual(d.connect_normal(),'dsh_reused')
   opener.assert_called_once_with('http://127.0.0.1:3080/')
   popen.assert_not_called()
   self.assertEqual(self.s.seen,['/'])
 def test_other_service_is_not_opened_or_replaced(self):
  self.s.html=b'<title>Other Service</title>'
  with patch.object(d,'DSH_PORT',self.s.server_port), patch.object(d.webbrowser,'open') as opener, patch.object(d.subprocess,'Popen') as popen:
   self.assertEqual(d.connect_normal(),'dsh_port_busy')
   opener.assert_not_called(); popen.assert_not_called()
 def test_missing_read_only_check_does_not_launch(self):
  with patch.object(d,'normal_listener',return_value='absent'), patch.object(d.subprocess,'Popen') as popen:
   self.assertEqual(d.connect_normal(show_browser=False,allow_launch=False),'needs_manual')
   popen.assert_not_called()
if __name__=='__main__': unittest.main()
