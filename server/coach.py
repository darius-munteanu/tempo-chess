"""On-demand, in-process local coaching. No cloud requests or model server."""
from pathlib import Path
from library import DATA
import time, json, re, threading, subprocess, secrets, requests, socket, atexit
from collections import Counter
from study import title, side
# Optional. coach_setup.py downloads these when the user asks.
MODEL=DATA/'coach'/'coach.gguf'
SERVER=DATA/'coach'/'llama'/'llama-server.exe'
_lock=threading.Lock()
_model=None
_used=0
device='Standby'
def release(force=False):
    global _model,device
    with _lock:
        if _model and (force or time.monotonic()-_used>=295):
            _model.terminate()
            try:_model.wait(timeout=4)
            except subprocess.TimeoutExpired:_model.kill()
            _model=None
            device='Standby'
atexit.register(release,True)

def available():return MODEL.exists() and SERVER.exists()

def launch():
    global _model,device,base,headers
    if not available():raise RuntimeError('No local model is installed.')
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    secret=secrets.token_urlsafe(32)
    headers={'Authorization':'Bearer '+secret}
    base=f'http://127.0.0.1:{port}'
    with open(DATA/'coach.log','wb') as log:
        _model=subprocess.Popen([str(SERVER),'-m',str(MODEL),
            '--host','127.0.0.1','--port',str(port),'--api-key',secret,'-ngl','auto','-c','4096',
            '-np','1','-t','4','--no-webui','--no-warmup','--log-disable'],
            stdout=log,stderr=log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    deadline=time.monotonic()+150
    while time.monotonic()<deadline:
        if _model.poll() is not None:raise RuntimeError('The local coach could not start.')
        try:
            if requests.get(base+'/health',headers=headers,timeout=.5).ok:
                device='Local'
                return
        except requests.RequestException:pass
        time.sleep(.25)
    _model.terminate()
    raise TimeoutError('Model loading timed out.')

def write(messages,temperature=.3,tokens=260):
    """Free text from the local model. Callers must check it against the board."""
    global _used
    with _lock:
        if _model is None or _model.poll() is not None:launch()
        try:
            r=requests.post(base+'/v1/chat/completions',headers=headers,timeout=180,json=dict(messages=messages,temperature=temperature,max_tokens=tokens,repeat_penalty=1.05))
            r.raise_for_status()
            return r.json()['choices'][0]['message']['content'].strip()
        finally:
            _used=time.monotonic()
            timer=threading.Timer(305,release)
            timer.daemon=True
            timer.start()


def verify():
    """Answer one question during setup. This reports problems early and warms up the graphics card."""
    try:
        json.loads(generate(dict(best='Stockfish prefers d4.',reason='It takes the centre.',line='d4 d5 c4.',retry='Cover the line.'),'Why?',[]))
    except Exception as exc:
        raise RuntimeError('The coach was downloaded but could not start on this computer. Updating your graphics driver and the Microsoft Visual C++ Redistributable may help. Engine notes still work.') from exc
    finally:release(True)

def generate(facts,question,history):
    global _used
    with _lock:
        if _model is None or _model.poll() is not None:launch()
        system="""You select evidence for a chess lesson. Choose the three most helpful DISTINCT facts by their keys, ordered to directly answer the question. For a habit or plan include history. For a move question include best and reason. Output only the requested JSON."""
        messages=[dict(role="system",content=system),dict(role="user",content=json.dumps(dict(evidence=facts,conversation=history[-2:],question=question[:500]),ensure_ascii=False))]
        schema=dict(type="object",properties={k:dict(type="string",enum=list(facts)) for k in ["first","second","third"]},required=["first","second","third"],additionalProperties=False)
        try:
            result=requests.post(base+'/v1/chat/completions',headers=headers,timeout=180,json=dict(messages=messages,temperature=.16,max_tokens=90,response_format={"type":"json_schema","json_schema":{"name":"lesson","schema":schema,"strict":True}},repeat_penalty=1.08,seed=31))
            result.raise_for_status()
            answer=result.json()
            out=answer['choices'][0]['message']['content'].strip().replace("**","")
        finally:
            _used=time.monotonic()
            timer=threading.Timer(305,release)
            timer.daemon=True
            timer.start()
        return out

def select(facts,question,history,required=()):
    try:
        obj=json.loads(generate(facts,question,history))
        keys=list(dict.fromkeys([*required,*[obj[k] for k in ['first','second','third']],*facts]))
        return ' '.join(facts[k] for k in keys[:3]),False
    except Exception as exc:
        print("Coach fallback",type(exc).__name__,flush=True)
        keys=list(dict.fromkeys([*required,*facts]))
        return ' '.join(facts[k] for k in keys[:3]),True

def discuss(g,r,occ,question,history,variant=None):
    i=r['i'];v=r['engine']
    who="White" if i%2==0 else "Black"
    other="Black" if i%2==0 else "White"
    best=v['san'][0]
    played=title(i,r['san'])
    prefix="You played" if side(i)==g['side'] else "Your opponent played"
    def line(i,sans):return ' '.join(title(i+j,s) if (j==0 or (i+j)%2==0) else s for j,s in enumerate(sans))
    facts=dict(best=f"{prefix} {played}. Stockfish prefers {title(i,best)}." if r['san']!=best else f"{played} is Stockfish’s first choice for {who}.",
        reason=r['why'],line=f"One possible continuation is {line(i,v['san'][:5])}.",
        retry=f"Cover the line. Find {who}’s move first, then predict {other}’s toughest response before moving a piece.")
    if r.get('error',r['loss']>=5):
        facts['cost']=f"The move cost {who} about {r['loss']} percentage points of estimated win chance, from {r['prior']}% to {r['after']}%."
    if r['reply']:facts['reply']=f"Against {played}, {other} can try {line(i+1,r['reply'][:4])}."
    if v.get('alt') and v['alt']['san'] and abs(v['alt']['cp']-v['cp'])<=30:
        facts['alternative']=f"{title(i,v['alt']['san'][0])} is another close option for {who}."
    if occ:
        counts=Counter(s['san'] for s in occ)
        facts['history']=f"As {who}, you reached this position in {len(occ)} games and chose {r['san']} in {counts[r['san']]} of them."
    if r['spent']!=None:
        facts['time']=f"{who} spent about {r['spent']:g} seconds on {played}."
    if r['theme']=='Central breaks':
        facts['checklist']="When a pawn advances into your half, test whether an adjacent pawn can challenge it immediately. Calculate the exchange before closing the centre."
    elif r['theme'] in ['Allowing a capture','Mate in one','King safety']:
        facts['checklist']="Before committing, imagine the piece on its new square. Scan every enemy check and capture, especially attacks on pieces you just stopped protecting."
    elif r['theme']=='Piece development':
        facts['checklist']="Compare your least active knight and bishop. Which one can enter play with a threat or control a central square?"
    else:facts['checklist']="Compare two candidate moves. For each, calculate the opponent’s most forcing check, capture or threat."
    if variant: facts['candidate']=variant
    q=question.lower()
    if variant:required=['candidate','best']
    elif any(t in q for t in ('habit','often','repeat','before','usually','history','how many')):required=['history' if occ else 'best','checklist']
    elif any(t in q for t in ('train','practice','practise','next time','remember','deal with')):required=['reason','checklist']
    elif 'time' in q and 'time' in facts:required=['time','best']
    else:required=['best','reason']
    return select(facts,question,history,required)
