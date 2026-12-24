"""Background updates. No network traffic, and no installer is ever started."""
import testenv
import hashlib, pathlib, tempfile, unittest
from unittest.mock import Mock, patch
from fastapi import HTTPException
import server, update

DATA=b'installer'
class Update(unittest.TestCase):
    def setUp(self):
        update._ready.clear();self.addCleanup(update._ready.clear)
        for f in update.FOLDER.glob('*'):f.unlink()
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        app=pathlib.Path(tmp.name);(app/'current.txt').write_text('1.5.0')
        p=patch.object(update,'APP',app);p.start();self.addCleanup(p.stop)
        self.ran=None;self.works=True
    def check(self,tag='v9.0.0',body=DATA,**changes):
        version=tag.lstrip('v')
        asset=dict(name=f'Tempo-Setup-{version}.exe',digest='sha256:'+hashlib.sha256(DATA).hexdigest(),browser_download_url=update.FILES+'x.exe')|changes
        file=Mock(iter_content=lambda n:[body]);file.__enter__=lambda s:s;file.__exit__=lambda *a:None
        http=Mock(headers={});http.__enter__=lambda s:s;http.__exit__=lambda *a:None
        http.get.side_effect=[Mock(status_code=200,json=lambda:dict(tag_name=tag,assets=[asset])),file]
        def installer(args,**_):
            self.ran=args
            if self.works:(update.APP/'current.txt').write_text(version)
        with patch.object(update.requests,'Session',return_value=http),patch.object(update.subprocess,'run',installer):update.check('1.5.0')
        return http.get.call_count
    def test_newer_release_is_installed_quietly(self):
        self.assertEqual(self.check(),2)
        self.assertEqual(update.status(),dict(ready='9.0.0'))
        self.assertIn('/BACKGROUND=1',self.ran)
        self.assertEqual(list(update.FOLDER.glob('*')),[])
        self.assertEqual(self.check(),1)  # Already installed, waiting for a restart.
    def test_failed_install_is_not_announced(self):
        self.works=False
        with self.assertRaises(RuntimeError):self.check()
        self.assertEqual(update.status()['ready'],'')
    def test_same_or_older_is_ignored(self):
        for tag in ('v1.5.0','v1.4.9','nonsense'):self.assertEqual(self.check(tag),1)
        self.assertIsNone(self.ran)
    def test_untrusted_files_are_refused(self):
        with self.assertRaises(ValueError):self.check(body=b'something else')
        self.assertEqual(self.check(digest=None),1)
        self.assertEqual(self.check(browser_download_url='https://example.com/x.exe'),1)
        self.assertIsNone(self.ran)
    def test_restart_waits_for_the_game(self):
        with patch.object(server,'game_on',return_value=True),patch.object(server.subprocess,'Popen') as run,self.assertRaises(HTTPException):server.restart_app()
        run.assert_not_called()

if __name__=='__main__':unittest.main()
