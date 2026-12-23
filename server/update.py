"""Fetch new releases from GitHub in the background. Nothing is installed until the player asks."""
import hashlib, re, subprocess, traceback
import requests
from paths import DATA, ROOT

LATEST='https://api.github.com/repos/darius-munteanu/tempo-chess/releases/latest'
FILES='https://github.com/darius-munteanu/tempo-chess/releases/download/'
FOLDER=DATA/'updates'
EVERY=6*3600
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
        _ready.update(version=version,path=path,digest=want)

def loop(current,stop):
    if not (ROOT/'unins000.exe').exists():return  # Running from source.
    for f in FOLDER.glob('*'):
        if number(f.name.removeprefix('Tempo-Setup-').split('.exe')[0])<=number(current):f.unlink(missing_ok=True)
    wait=10
    while not stop.wait(wait):
        wait=EVERY
        try:check(current)
        except Exception as e:
            if not isinstance(e,requests.RequestException):traceback.print_exc()
            wait=1800

def install():
    """Start the installer. It closes Tempo, replaces it and opens it again."""
    if not _ready or not _ready['path'].exists() or digest(_ready['path'])!=_ready['digest']:
        _ready.clear()
        return False
    subprocess.Popen([str(_ready['path']),'/SILENT','/SUPPRESSMSGBOXES','/NORESTART','/UPDATE=1'],close_fds=True,
        creationflags=getattr(subprocess,'DETACHED_PROCESS',0)|getattr(subprocess,'CREATE_NEW_PROCESS_GROUP',0))
    return True
