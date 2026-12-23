"""Background updates. No network traffic, and no installer is ever started."""
import testenv
import hashlib, unittest
from unittest.mock import Mock, patch
from fastapi import HTTPException
import server, update

DATA=b'installer'
class Update(unittest.TestCase):
    def setUp(self):
        update._ready.clear();self.addCleanup(update._ready.clear)
        for f in update.FOLDER.glob('*'):f.unlink()
    def check(self,tag='v9.0.0',body=DATA,**changes):
        version=tag.lstrip('v')
        asset=dict(name=f'Tempo-Setup-{version}.exe',digest='sha256:'+hashlib.sha256(DATA).hexdigest(),browser_download_url=update.FILES+'x.exe')|changes
        file=Mock(iter_content=lambda n:[body]);file.__enter__=lambda s:s;file.__exit__=lambda *a:None
        http=Mock(headers={});http.__enter__=lambda s:s;http.__exit__=lambda *a:None
        http.get.side_effect=[Mock(status_code=200,json=lambda:dict(tag_name=tag,assets=[asset])),file]
        with patch.object(update.requests,'Session',return_value=http):update.check('1.5.0')
        return http.get.call_count
    def test_newer_release_is_downloaded(self):
        self.assertEqual(self.check(),2)
        self.assertEqual(update.status(),dict(ready='9.0.0'))
        with patch.object(update.subprocess,'Popen') as run:self.assertTrue(server.install_update())
        self.assertIn('/UPDATE=1',run.call_args.args[0])
    def test_same_or_older_is_ignored(self):
        for tag in ('v1.5.0','v1.4.9','nonsense'):self.assertEqual(self.check(tag),1)
        self.assertEqual(update.status()['ready'],'')
    def test_untrusted_files_are_refused(self):
        with self.assertRaises(ValueError):self.check(body=b'something else')
        self.assertEqual(self.check(digest=None),1)
        self.assertEqual(self.check(browser_download_url='https://example.com/x.exe'),1)
        self.assertEqual(update.status()['ready'],'')
    def test_changed_file_is_never_run(self):
        self.check();update._ready['path'].write_bytes(b'changed')
        with patch.object(update.subprocess,'Popen') as run,self.assertRaises(HTTPException):server.install_update()
        run.assert_not_called()
    def test_never_during_a_game(self):
        self.check()
        with patch.object(server,'game_on',return_value=True),patch.object(update.subprocess,'Popen') as run,self.assertRaises(HTTPException):server.install_update()
        run.assert_not_called()

if __name__=='__main__':unittest.main()
