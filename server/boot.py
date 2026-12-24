"""Starting Tempo. The window opens at once with a loading page, and the slow imports
and grading happen behind it. Only the standard library is used, to stay quick."""
import http.client, json, socket, sys, threading, time
import stop, window
from paths import CONFIG, DATA, PORT, ROOT

HANDOFF=DATA/'handoff.json'
SPLASH='''<!doctype html><html lang="en"><meta charset="utf-8"><title>Tempo Chess</title><link rel="icon" href="/chess-icon.svg">
<style>html{background:#111214;color:#a5a9b2;font:500 15px Inter,Segoe UI,sans-serif}body{margin:0;height:100vh;display:grid;place-content:center;justify-items:center;gap:22px}
img{width:88px;animation:rise .5s ease-out both}p{margin:0}i{width:150px;height:3px;border-radius:3px;background:#2b2e34;overflow:hidden}i::after{content:'';display:block;width:40%;height:100%;border-radius:3px;background:#ffcb59;animation:run 1.1s ease-in-out infinite}
@keyframes run{from{transform:translateX(-100%)}to{transform:translateX(250%)}}@keyframes rise{from{opacity:0;transform:translateY(8px)}}@media(prefers-reduced-motion:reduce){img,i::after{animation:none}}</style>
<body><img src="/chess-icon.svg" alt=""><i></i><p role="status">Setting up the board…</p>
<script>const look=()=>fetch('/api/ping',{cache:'no-store'}).then(r=>r.ok?location.reload():setTimeout(look,100)).catch(()=>setTimeout(look,100));look()</script></body></html>'''

def claim():
    """The listening socket, or None if a Tempo is already there."""
    s=socket.socket()
    try:s.bind(('127.0.0.1',PORT));s.listen(128);return s
    except OSError:s.close()

def ask(method,path):
    c=http.client.HTTPConnection('127.0.0.1',PORT,timeout=5)
    try:
        c.request(method,path,*(('{}',{'Content-Type':'application/json','X-Tempo':'local'}) if method=='POST' else ()))
        r=c.getresponse();text=r.read()
        return r.status,json.loads(text) if r.status==200 else None
    finally:c.close()

class Splash:
    """Answers with the loading page until the real server takes over the same socket."""
    def __init__(self,sock):
        self.sock=sock;self.done=False
        sock.settimeout(.05)
        self.thread=threading.Thread(target=self.run,daemon=True);self.thread.start()
    def run(self):
        icon=(ROOT/'dist'/'chess-icon.svg').read_bytes()
        while not self.done:
            try:c,_=self.sock.accept()
            except OSError:continue
            threading.Thread(target=self.reply,args=(c,icon),daemon=True).start()
    def reply(self,c,icon):
        try:
            c.settimeout(2)
            path=(c.recv(4096).split(b' ')+[b'',b''])[1]
            if path.startswith(b'/api/'):code,kind,body=b'503 Starting',b'application/json',b'"starting"'
            elif path==b'/chess-icon.svg':code,kind,body=b'200 OK',b'image/svg+xml',icon
            else:code,kind,body=b'200 OK',b'text/html; charset=utf-8',SPLASH.encode()
            c.sendall(b'HTTP/1.1 '+code+b'\r\nContent-Type: '+kind+b'\r\nContent-Length: '+str(len(body)).encode()+b'\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n'+body)
        except OSError:pass
        finally:c.close()
    def stop(self):
        self.done=True;self.thread.join();self.sock.settimeout(None)

def begin(argv=sys.argv):
    """Returns (socket, splash, thread opening the window or None). Exits if Tempo is already up to date and running."""
    if sys.stderr is None:
        sys.stdout=sys.stderr=open(DATA/'service.log','a',encoding='utf-8',buffering=1)
    url='http://127.0.0.1:'+str(PORT)
    sock=claim()
    if not sock:
        # After an account change the previous process is already closing, so just wait for it.
        if '--restart' in argv:
            try:
                stop.close_window()
                ask('POST','/api/stop')
            except (OSError,ValueError,stop.subprocess.SubprocessError,http.client.HTTPException):pass  # Closing the window stops it too.
        elif '--replace' not in argv:
            try:
                code,_=ask('GET','/api/ping')
                if code==503:sys.exit(0)  # A second click while the first is still starting.
                _,running=ask('GET','/api/status')
                current=running.get('build')==window.build() or running.get('playing')
                if current and ask('POST','/api/hold')[0]!=503:
                    window.show(url,HANDOFF.exists)
                    sys.exit(0)
                if not current:
                    stop.close_window()  # It belongs to the older copy.
                    ask('POST','/api/stop')
            except (OSError,ValueError,AttributeError,stop.subprocess.SubprocessError,http.client.HTTPException) as e:print('Older copy:',type(e).__name__,e)
        for _ in range(600):
            sock=claim()
            if sock:break
            time.sleep(.05)
        else:sys.exit('Another program is using port '+str(PORT))
    opener=None
    # The first run after an upgrade collects saved progress, which needs the real server.
    if '--app' in argv and (HANDOFF.exists() or window.profile().exists() or not CONFIG.exists()) and window.browser():
        opener=threading.Thread(target=window.show,args=(url,HANDOFF.exists),daemon=True);opener.start()
    return sock,Splash(sock),opener
