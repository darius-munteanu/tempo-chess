"""Coach download regressions. A small local server stands in for the real hosts."""
import testenv, hashlib, http.server, io, re, shutil, threading, unittest, zipfile
from unittest.mock import patch
import coach, coach_setup as cs

def archive():
    out=io.BytesIO()
    with zipfile.ZipFile(out,'w') as z:z.writestr('llama-server.exe','stub')
    return out.getvalue()
FILES={'/runtime':archive(),'/model':bytes(range(256))*20000}
ranges=[]

class Host(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data=FILES[self.path];start=0
        if (r:=self.headers.get('Range')):
            start=int(re.match(r'bytes=(\d+)-',r)[1]);ranges.append(start)
        self.send_response(206 if start else 200)
        self.send_header('Content-Length',str(len(data)-start))
        self.end_headers()
        self.wfile.write(data[start:])
    def log_message(self,*args):pass

class Setup(unittest.TestCase):
    def setUp(self):
        host=http.server.ThreadingHTTPServer(('127.0.0.1',0),Host)
        threading.Thread(target=host.serve_forever,daemon=True).start()
        self.addCleanup(host.server_close);self.addCleanup(host.shutdown)
        self.addCleanup(shutil.rmtree,cs.FOLDER,True)
        def item(path):return (f'http://127.0.0.1:{host.server_port}{path}',len(FILES[path]),hashlib.sha256(FILES[path]).hexdigest())
        swap=patch.multiple(cs,RUNTIME=item('/runtime'),MODEL=item('/model'),TOTAL=sum(map(len,FILES.values())))
        swap.start();self.addCleanup(swap.stop)
        ranges.clear()

    def run_install(self):
        cs._guard.acquire();cs._cancel.clear();cs._state.update(step='Downloading',done=0,error='')
        with patch.object(coach,'verify') as verify:cs.install()
        self.assertTrue(cs._guard.acquire(False));cs._guard.release()
        return verify

    def test_install_and_remove(self):
        self.run_install().assert_called_once()
        self.assertEqual(cs.status()['error'],'')
        self.assertTrue(cs.status()['installed'])
        self.assertEqual(coach.MODEL.read_bytes(),FILES['/model'])
        self.assertTrue(cs.remove())
        self.assertFalse(cs.status()['installed'])
        self.assertEqual(list(cs.FOLDER.iterdir()),[])

    def test_resumes_partial_download(self):
        cs.FOLDER.mkdir(parents=True)
        (cs.FOLDER/'coach.gguf.part').write_bytes(FILES['/model'][:1000])
        self.assertTrue(cs.status()['partial'])
        self.run_install()
        self.assertEqual(ranges,[1000])
        self.assertEqual(coach.MODEL.read_bytes(),FILES['/model'])

    def test_damaged_download_is_discarded(self):
        cs.FOLDER.mkdir(parents=True)
        (cs.FOLDER/'coach.gguf.part').write_bytes(b'x'*1000)
        self.run_install().assert_not_called()
        s=cs.status()
        self.assertIn('damaged',s['error'])
        self.assertFalse(s['installed'] or s['partial'])

    def test_low_disk_space(self):
        with patch.object(cs.shutil,'disk_usage') as usage:
            usage.return_value.free=1000
            self.run_install()
        self.assertIn('disk space',cs.status()['error'])

if __name__=='__main__':unittest.main()
