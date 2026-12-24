"""Fetch and install new releases in the background. The new version is used from the next start."""
import hashlib, re, shutil, subprocess, traceback
import requests
from paths import APP, DATA, INSTALLED, ROOT

LATEST='https://api.github.com/repos/darius-munteanu/tempo-chess/releases/latest'
FILES='https://github.com/darius-munteanu/tempo-chess/releases/download/'
FOLDER=DATA/'updates'
EVERY=30*60
_ready={}

def status():return dict(ready=_ready.get('version',''))
def number(text):
    m=re.fullmatch(r'v?(\d+)\.(\d+)\.(\d+)',text or '')
    return tuple(map(int,m.groups())) if m else (0,0,0)
def digest(path):
    with open(path,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def check(current):
    """Download the newest installer if it is newer than this copy and matches GitHub's checksum."""
    with requests.Session() as http:
        http.headers['User-Agent']='TempoChess/'+current
        r=http.get(LATEST,timeout=(5,15))
        if r.status_code!=200:return  # No public release, or too many requests from this network.
        release=r.json()
        version='.'.join(map(str,number(release['tag_name'])))
        if number(version)<=max(number(current),number(_ready.get('version'))):return
        name=f'Tempo-Setup-{version}.exe'
        asset=next((a for a in release['assets'] if a['name']==name),None)
        if not asset or not str(asset.get('digest')).startswith('sha256:') or not asset['browser_download_url'].startswith(FILES):return
        want=asset['digest'][7:]
        FOLDER.mkdir(parents=True,exist_ok=True)
        path=FOLDER/name
        if not path.exists() or digest(path)!=want:
            part=path.with_name(name+'.part')
            with http.get(asset['browser_download_url'],stream=True,timeout=(10,60)) as r:
                r.raise_for_status()
                with open(part,'wb') as f:
                    for block in r.iter_content(1<<20):f.write(block)
            if digest(part)!=want:
                part.unlink()
                raise ValueError('The update did not match its checksum')
            part.replace(path)
    install(path,want,version)

def install(path,want,version):
    """Each version has its own folder, so this is safe while Tempo is running."""
    if digest(path)!=want:raise ValueError('The update changed after it was downloaded')
    subprocess.run([str(path),'/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/BACKGROUND=1'],timeout=900)
    if (APP/'current.txt').read_text().strip()!=version:raise RuntimeError('The update could not be installed')
    _ready['version']=version
    path.unlink(missing_ok=True)

def loop(current,stop,busy=lambda:False):
    if not INSTALLED:return  # Running from source.
    shutil.rmtree(FOLDER,ignore_errors=True)
    for old in (APP/'versions').glob('*'):
        if number(old.name)<number(current):shutil.rmtree(old,ignore_errors=True)
    wait=10
    while not stop.wait(wait):
        if busy():
            wait=60  # Install after the game.
            continue
        wait=EVERY
        try:check(current)
        except Exception as e:
            if not isinstance(e,requests.RequestException):traceback.print_exc()
