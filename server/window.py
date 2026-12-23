"""Open Tempo in its own maximized window, grouped under its own taskbar icon."""
import ctypes, subprocess, sys, time, traceback, webbrowser
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
APP_ID='TempoChess.Study'  # Must match AppUserModelID in installer/tempo.iss.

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
        if (user.IsWindowVisible(h) and kind.value=='Chrome_WidgetWin_1' and 'Tempo' in title.value
                and not title.value.endswith(('Edge','Chrome'))):found.add(h)
        return True
    user.EnumWindows(visit,0)
    return found

class Guid(ctypes.Structure):
    _fields_=[('a',ctypes.c_uint32),('b',ctypes.c_uint16),('c',ctypes.c_uint16),('d',ctypes.c_ubyte*8)]
class PropertyKey(ctypes.Structure):
    _fields_=[('group',Guid),('pid',ctypes.c_uint32)]
class Variant(ctypes.Structure):
    _fields_=[('kind',ctypes.c_uint16),('pad',ctypes.c_uint16*3),('text',ctypes.c_wchar_p),('rest',ctypes.c_void_p)]

def guid(text):
    import uuid
    return Guid.from_buffer_copy(uuid.UUID(text).bytes_le)

def brand(hwnd):
    """Give the browser window Tempo's taskbar identity, so it joins the pinned shortcut."""
    from ctypes import wintypes as w
    ctypes.windll.ole32.CoInitialize(None)
    fetch=ctypes.windll.shell32.SHGetPropertyStoreForWindow
    fetch.argtypes=[w.HWND,ctypes.POINTER(Guid),ctypes.POINTER(ctypes.c_void_p)]
    fetch.restype=ctypes.HRESULT
    store=ctypes.c_void_p()
    fetch(hwnd,ctypes.byref(guid('886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99')),ctypes.byref(store))
    table=ctypes.cast(ctypes.cast(store,ctypes.POINTER(ctypes.c_void_p))[0],ctypes.POINTER(ctypes.c_void_p))
    put=ctypes.WINFUNCTYPE(ctypes.HRESULT,ctypes.c_void_p,ctypes.POINTER(PropertyKey),ctypes.POINTER(Variant))(table[6])
    commit=ctypes.WINFUNCTYPE(ctypes.HRESULT,ctypes.c_void_p)(table[7])
    release=ctypes.WINFUNCTYPE(ctypes.c_ulong,ctypes.c_void_p)(table[2])
    group=guid('9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3')
    try:
        for pid,text in ((2,f'"{sys.executable}" "{ROOT/"server"/"server.py"}" --app'),(3,str(ROOT/'assets'/'chess.ico')),
                         (4,'Tempo Chess'),(5,APP_ID)):
            put(store,ctypes.byref(PropertyKey(group,pid)),ctypes.byref(Variant(kind=31,text=text)))
        commit(store)
    finally:release(store)

def adopt(before):
    """Browsers can ignore --start-maximized when already running, so size the window here."""
    from ctypes import wintypes as w
    show=ctypes.windll.user32.ShowWindow
    show.argtypes=[w.HWND,ctypes.c_int]
    for _ in range(100):
        new=app_windows()-before
        if new:
            for h in new:
                show(h,3)
                brand(h)
            return
        time.sleep(.1)

def show(url):
    """Use a standalone Edge or Chrome window, or a normal tab if neither is available."""
    if '--app' in sys.argv and sys.platform=='win32':
        import winreg
        names=['msedge.exe','chrome.exe']
        try:
            # Prefer the default browser, which keeps page settings in one place.
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER,r'Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice') as k:
                if winreg.QueryValueEx(k,'ProgId')[0].startswith('Chrome'):names.reverse()
        except OSError:pass
        for name in names:
            for hive in (winreg.HKEY_CURRENT_USER,winreg.HKEY_LOCAL_MACHINE):
                try:
                    exe=winreg.QueryValue(hive,'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\'+name)
                    before=app_windows()
                    subprocess.Popen([exe,'--app='+url])
                except OSError:continue
                try:adopt(before)
                except Exception:traceback.print_exc()
                return
    webbrowser.open(url)
