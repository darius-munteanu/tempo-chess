"""Tempo's own Edge window. It has a separate profile with the Chess.com button
preloaded, so nothing has to be installed and the everyday browser is untouched."""
import ctypes, hashlib, json, msvcrt, os, threading, traceback, subprocess, time, winreg
from pathlib import Path
from paths import CONFIG, DATA, ROOT

# Holds the player's site logins, so it never leaves this PC.
PROFILE=DATA/'browser'
# The identity Edge gives this window. The shortcuts carry the same one, so Windows shows
# Tempo's icon from the first moment. It follows from the address and the profile folder's name. installer/tempo.iss repeats it.
APP_ID='MSEdge.127.0.0.1_/.'+PROFILE.name+'.Default'
EXTENSION=ROOT/'extension'

def build():
    """Changes whenever the server's code does."""
    return hashlib.sha256(repr([(f.name,f.stat().st_mtime_ns) for f in sorted(Path(__file__).parent.glob('*.py'))]).encode()).hexdigest()[:16]

def find(name):
    for hive in (winreg.HKEY_CURRENT_USER,winreg.HKEY_LOCAL_MACHINE):
        try:
            exe=winreg.QueryValue(hive,'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\'+name).strip('"')
            if Path(exe).exists():return exe
        except OSError:pass

def everyday():
    """The browser that held Tempo's saved progress before it had its own window."""
    names=['msedge.exe','chrome.exe']
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,r'Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice') as k:
            if winreg.QueryValueEx(k,'ProgId')[0].startswith('Chrome'):names.reverse()
    except OSError:pass
    return next((exe for n in names if (exe:=find(n))),None)

def arguments(url):
    return ['--user-data-dir='+str(PROFILE),'--load-extension='+str(EXTENSION),
        # Edge otherwise signs in with the Windows account and syncs every extension in.
        '--disable-extensions-except='+str(EXTENSION),'--disable-sync','--disable-background-mode','--start-maximized','--no-first-run','--no-default-browser-check',
        '--disable-features=msImplicitSignin','--app='+url+'/?window=1']

def is_open():
    """Edge holds this file for as long as a window on Tempo's profile is open."""
    try:open(PROFILE/'lockfile','rb').close()
    except PermissionError:return True
    except OSError:pass
    return False

def developer_mode():
    for name in ('Secure Preferences','Preferences'):
        try:
            if json.loads((PROFILE/'Default'/name).read_text('utf8'))['extensions']['ui']['developer_mode']:return True
        except (OSError,ValueError,KeyError,TypeError):pass
    return False

def allow_button(edge):
    """Turn on Developer mode in Tempo's profile, using Edge's own extensions page.
    Without it Edge disables the preloaded button after the first launch."""
    if developer_mode() or is_open():return  # Done, or the window is open.
    to_edge,ours=os.pipe();theirs,from_edge=os.pipe()
    handles=[msvcrt.get_osfhandle(to_edge),msvcrt.get_osfhandle(from_edge)]
    for h in handles:os.set_handle_inheritable(h,True)
    setup=subprocess.STARTUPINFO(lpAttributeList={'handle_list':handles})
    # A private pipe, so no debugging port is ever opened.
    p=subprocess.Popen([edge,*arguments('about:blank')[:-1],'--headless=new','--remote-debugging-pipe',
        '--remote-debugging-io-pipes='+','.join(map(str,handles)),'about:blank'],startupinfo=setup,close_fds=True)
    os.close(to_edge);os.close(from_edge)
    limit=threading.Timer(15,p.kill);limit.start()
    count=0
    def ask(method,session=None,**params):
        nonlocal count
        count+=1
        os.write(ours,json.dumps({'id':count,'method':method,'params':params,**({'sessionId':session} if session else {})}).encode()+b'\0')
        while True:
            text=b''
            while not text.endswith(b'\0'):
                part=os.read(theirs,1)
                if not part:raise OSError('Edge closed early')
                text+=part
            reply=json.loads(text[:-1])
            if reply.get('id')==count:return reply.get('result',{})
    try:
        page=ask('Target.createTarget',url='edge://extensions')['targetId']
        session=ask('Target.attachToTarget',targetId=page,flatten=True)['sessionId']
        for _ in range(40):
            done=ask('Runtime.evaluate',session,awaitPromise=True,returnByValue=True,expression="""(async()=>{
 if(!globalThis.chrome?.developerPrivate)return false
 await chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true})
 return (await chrome.developerPrivate.getProfileConfiguration()).inDeveloperMode})()""")
            if done.get('result',{}).get('value'):break
            time.sleep(.1)
        ask('Browser.close')
        p.wait(10)
    finally:
        limit.cancel()
        if p.poll() is None:p.kill()
        os.close(ours);os.close(theirs)

def launch(url,received):
    """Open the window. The first time, collect saved progress from the everyday browser."""
    edge=find('msedge.exe')  # Chrome no longer accepts a preloaded extension.
    if not edge:return False
    if CONFIG.exists() and not received() and not PROFILE.exists():
        old=everyday()
        if old:
            subprocess.Popen([old,'--app='+url+'/handoff.html','--window-size=360,200'])
            for _ in range(80):
                if received():break
                time.sleep(.1)
    settings=PROFILE/'Default'/'Preferences'
    if not settings.exists():
        settings.parent.mkdir(parents=True,exist_ok=True)
        settings.write_text(json.dumps(dict(signin=dict(allowed=False,allowed_on_next_startup=False))),'utf8')
    try:allow_button(edge)
    except (OSError,ValueError,KeyError) as e:print('Tempo button setup:',e)
    subprocess.Popen([edge,*arguments(url)])
    return True

def app_windows():
    """Visible Tempo app windows, excluding ordinary browser windows showing a Tempo tab."""
    from ctypes import wintypes as w
    user=ctypes.windll.user32
    user.GetWindowTextW.argtypes=[w.HWND,w.LPWSTR,ctypes.c_int]
    user.GetClassNameW.argtypes=[w.HWND,w.LPWSTR,ctypes.c_int]
    user.IsWindowVisible.argtypes=[w.HWND]
    found=set()
    @ctypes.WINFUNCTYPE(w.BOOL,w.HWND,w.LPARAM)
    def visit(h,_):
        title=ctypes.create_unicode_buffer(300);kind=ctypes.create_unicode_buffer(100)
        user.GetWindowTextW(h,title,300);user.GetClassNameW(h,kind,100)
        if (user.IsWindowVisible(h) and kind.value=='Chrome_WidgetWin_1' and (title.value.startswith('127.0.0.1') or 'Tempo' in title.value)
                and not title.value.endswith(('Edge','Chrome'))):found.add(h)
        return True
    user.EnumWindows(visit,0)
    return found

def maximize_new(before):
    """Browsers can ignore --start-maximized when already running, so maximize the window here."""
    from ctypes import wintypes as w
    show=ctypes.windll.user32.ShowWindow
    show.argtypes=[w.HWND,ctypes.c_int]
    for _ in range(1000):
        new=app_windows()-before
        if new:
            for h in new:show(h,3)
            return
        time.sleep(.01)

def show(url,received):
    """Open Tempo's window at full size. False if Edge is missing."""
    before=app_windows()
    try:
        if not launch(url,received):return False
    except OSError:traceback.print_exc();return False
    maximize_new(before)
    return True

class Key(ctypes.Structure):
    _fields_=[('fmt',ctypes.c_byte*16),('pid',ctypes.c_ulong)]
class Value(ctypes.Structure):
    _fields_=[('vt',ctypes.c_ushort),('pad',ctypes.c_ushort*3),('text',ctypes.c_wchar_p),('rest',ctypes.c_void_p)]

def guid(text):
    import uuid
    return (ctypes.c_byte*16).from_buffer_copy(uuid.UUID(text).bytes_le)

def brand_shortcut(path):
    """Give a shortcut the window's taskbar identity, so both share one icon."""
    ctypes.windll.ole32.CoInitializeEx(None,2)
    store=ctypes.c_void_p()
    iid=guid('886d8eeb-8cf2-4446-8d02-cdba1dbdcf99')
    if ctypes.windll.shell32.SHGetPropertyStoreFromParsingName(ctypes.c_wchar_p(str(path)),None,2,ctypes.byref(iid),ctypes.byref(store)):return False
    table=ctypes.cast(ctypes.cast(store,ctypes.POINTER(ctypes.c_void_p))[0],ctypes.POINTER(ctypes.c_void_p))
    put=ctypes.WINFUNCTYPE(ctypes.c_long,ctypes.c_void_p,ctypes.POINTER(Key),ctypes.POINTER(Value))(table[6])
    key=Key(guid('9f4c2855-9f79-4b39-a8d0-e1d42de1d5f3'),5)
    done=put(store,ctypes.byref(key),ctypes.byref(Value(31,(ctypes.c_ushort*3)(),APP_ID)))==0
    ctypes.WINFUNCTYPE(ctypes.c_long,ctypes.c_void_p)(table[7])(store)
    ctypes.WINFUNCTYPE(ctypes.c_ulong,ctypes.c_void_p)(table[2])(store)
    ctypes.windll.shell32.SHChangeNotify(0x2000,5,ctypes.c_wchar_p(str(path)),None)
    return done

if __name__=='__main__':
    # python window.py "shortcut.lnk" ... tags shortcuts made later.
    import sys
    for path in sys.argv[1:]:print(path,brand_shortcut(path))
