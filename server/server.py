if __name__=='__main__':
    import gc
    gc.disable()  # Loading makes many objects and no garbage.
    import boot
    started=boot.begin()
import time, json, threading, os, re, traceback, sys, webbrowser, socket, datetime, subprocess
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse,JSONResponse
from fastapi.staticfiles import StaticFiles
import uvicorn
import live
import chat, update, window
import library, engine, study, training, coach, coach_setup, sync, chess, setups
from library import ROOT, DATA,key,USER

from paths import APP, LAUNCH, PORT

VERSION='1.0.4'
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
lock=threading.Lock()
ev={}
games={}
grades={}
excluded=[]
jobs={}
status=dict(sync='',analysis='',error='',version=0,checked=0,added=0,lag=False,interval=sync.INTERVAL)
stop=threading.Event()
analysis_requested=threading.Event()
wake=threading.Event()
live_wake=threading.Event()
watch=None
# Coalesce focus events from multiple tabs. A return to Tempo gets an immediate
# check and the following two scheduled checks use fresh monthly snapshots.
last_quick=0.0
fresh_until=0.0
def bg(fn,*args):
    threading.Thread(target=fn,args=args,daemon=True).start()

def load_scores():
    with engine.connect() as db:
        rows=[(k,v) for k,b,v in db.execute("select k,budget,payload from evals") if k not in ev or ev[k]['budget']<b]
    # One large parse is much quicker than thousands of small ones.
    ev.update(zip((k for k,_ in rows),json.loads('['+','.join(v for _,v in rows)+']')))
    return bool(rows)

def refresh():
    global games,excluded,grades
    gs,skipped=library.load()
    load_scores()
    with grading:
        newgrades={gid:study.grade_game(g,ev) for gid,g in gs.items()}
        games,grades,excluded=gs,newgrades,skipped
    status['version']+=1
def get(gid):
    if gid not in games:raise HTTPException(404,'Game not found')
    return games[gid]
def valid(gid,i):
    g=get(gid)
    if not 0<=i<len(g['moves']):raise HTTPException(400,'Move outside game')
    return g

def current_watch():
    active=watch
    return active if active and time.time()<active['until'] else None

def pipeline(download, target='', startup=False, acquired=False):
    global last_quick
    if not acquired and not lock.acquire(False):return
    try:
        status.update(error='',added=0,lag=False)
        if download:
            status.update(sync='Checking Chess.com')
            try:
                watching=current_watch()
                quick=acquired or startup or time.monotonic()<fresh_until
                if quick or watching:last_quick=time.monotonic()
                result=sync.fetch(lambda s:status.update(sync=s),target=target or (watching['gid'] if watching else ''),manual=quick,
                                  watch=watching['tc'] if watching else '')
                status.update(added=result['added'],lag=result['lag'])
                if not startup and not result['changed'] and (status['analysis'] or all(v is not None for v in grades.values())):return
                if result['changed'] or not games:
                    status.update(sync='Reading new games')
                    known=set(games)
                    refresh()
                    # After a first import everything is new, so only the latest game goes first.
                    new=[gid for gid in games if gid not in known and grades.get(gid) is None]
                    for gid in reversed(new[:5 if known else 1]):hurry(gid)
            except Exception as e:
                status.update(error='Sync incomplete. Cached games retained. '+str(e)[:150])
                refresh()  # An earlier month may have succeeded.
        else:refresh()
        finish_watch()
        analysis_requested.set()
    except Exception as e:
        traceback.print_exc()
        status.update(error=str(e)[:240])
    finally:
        status.update(sync='',checked=status['checked']+1)
        lock.release()

def finish_watch():
    global watch
    active=current_watch()
    if not active:return
    match=next((g for g in games.values() if g['kind']!='pgn' and (
        g['id']==active['gid'] if active['gid'] else g['id'] not in active['known'] and sync.live_suffix(g['tc'])==sync.live_suffix(active['tc']))),None)
    if match and watch is active:
        status['ready']=match['id']
        watch=None

def pick_up(source):
    active=current_watch()
    fresh=time.monotonic()-playing['seen']<20
    # Keep following a game after its tab is left, until Chess.com says it is over.
    gid=playing['gid'] if (fresh or game_on()) and playing['gid'] not in games else ''
    rows=source.check(set(games),bool(active or fresh or gid),(active['gid'] if active else '') or gid)
    if gid and gid==playing['gid']:
        playing['mine']=source.unfinished==gid
        if playing['mine']:playing['checked']=time.monotonic()
    if not rows or not lock.acquire(timeout=30):return
    try:
        if live.store(rows):
            refresh()
            for row in sorted(rows,key=lambda r:r['end_time']):
                gid=row['url'].rsplit('/',1)[-1]
                if gid in games and grades.get(gid) is None:hurry(gid)
        finish_watch()
    finally:lock.release()
    analysis_requested.set()

def live_loop():
    if not sync.USER:return
    source=live.Pickup()
    while not stop.is_set():
        try:
            pick_up(source)
            source.pause=live.PAUSE
            active=bool(source.online or current_watch() or game_on() or time.monotonic()-playing['seen']<20)
            status['live']='on' if active else 'idle'
            live_wake.wait(live.FAST if active else live.IDLE)
            live_wake.clear()
        except Exception as e:
            # The archive sync keeps running, so a refusal only costs speed.
            if not isinstance(e,(live.Refused,live.requests.RequestException)):traceback.print_exc()
            status['live']='paused'
            print('Live check paused for',source.pause,'s:',type(e).__name__,e,flush=True)
            stop.wait(source.pause)
            source.pause=min(live.PAUSE_MAX,source.pause*2)

class Waiting:
    """Counts the work someone is waiting for. The archive scan pauses while there is any."""
    def __init__(self):self.count=0;self.guard=threading.Lock()
    def __enter__(self):
        with self.guard:self.count+=1
    def __exit__(self,*_):
        with self.guard:self.count-=1
waiting=Waiting()
class EngineLock:
    """One interactive search at a time, ahead of the archive scan."""
    def __init__(self):self.lock=threading.Lock()
    def __enter__(self):
        waiting.__enter__()
        self.lock.acquire()
    def __exit__(self,*_):
        self.lock.release()
        waiting.__exit__()

def step_aside(n):
    """The archive scan stops for anything someone is waiting for, and keeps one worker during a game."""
    return waiting.count>0 or (n>0 and game_on())

# Games to review ahead of the archive: ones that just finished or were just opened.
# Each gets a quick review first, then a closer one when no other game is waiting.
first_pass=[]
second_pass=[]
urgent=threading.Condition()
grading=threading.RLock()
def hurry(gid):
    with urgent:
        if gid in first_pass:first_pass.remove(gid)
        first_pass.insert(0,gid)
        urgent.notify()

def review_now(gid,budget):
    """Returns False if a newer request interrupted it."""
    g=games.get(gid)
    if not g:return True
    todo={key(fen):fen for fen in [m['fen'] for m in g['moves']]+[g['final']]}
    todo=[(k,fen) for k,fen in todo.items() if ev.get(k,{}).get('budget',0)<budget]
    done=[];shown=[time.monotonic()]
    def found(k,v):
        done.append((k,v));ev[k]=v
        if budget==engine.BASE and time.monotonic()-shown[0]>1.5:
            shown[0]=time.monotonic();status['version']+=1
    def interrupted():return stop.is_set() or (budget>engine.BASE and bool(first_pass))
    with waiting:
        try:engine.rush(todo,budget,found,interrupted)
        finally:
            with engine.connect() as db:engine.save(db,done)
    with grading:
        if gid in games:grades[gid]=study.grade_game(games[gid],ev)
    status['version']+=1
    return len(done)==len(todo)

def urgent_loop():
    while not stop.is_set():
        with urgent:
            if not first_pass and not second_pass:urgent.wait(1)
            quick=bool(first_pass)
            gid=first_pass[0] if quick else second_pass[0] if second_pass else None
        if gid is None:continue
        try:finished=review_now(gid,engine.BASE if quick else engine.OPEN)
        except Exception:
            traceback.print_exc()
            finished=True
        with urgent:
            if finished:
                queue=first_pass if quick else second_pass
                if gid in queue:queue.remove(gid)
                if quick:
                    if gid in second_pass:second_pass.remove(gid)
                    second_pass.insert(0,gid)
                    del second_pass[8:]

class Interrupted:
    """Deepening the archive gives way as soon as a new game needs its first review."""
    @staticmethod
    def is_set():return stop.is_set() or analysis_requested.is_set()

def analyse_archive():
    # Downloads and analysis have separate queues. A long deep scan must not
    # delay publication of the next finished game or block a manual refresh.
    try:
        status.update(analysis='Checking positions')
        began=time.monotonic();last=[began]
        def publish(force=False):
            if load_scores() or force:
                for gid,g in list(games.items()):
                    if force or grades.get(gid) is None:grades[gid]=study.grade_game(g,ev)
                status['version']+=1
        def cb(label,s):
            status.update(analysis=label+' · '+s)
            # Show the first results quickly, then update less often.
            if time.monotonic()-last[0]>min(25,3+(time.monotonic()-began)/4):
                last[0]=time.monotonic()
                publish()
        pending={gid:g for gid,g in list(games.items()) if grades.get(gid) is None}
        if pending:
            engine.index(pending,lambda s:cb('First review',s),workers=engine.WORKERS,stop=stop,quick=True,pause=step_aside)
            publish()
        if analysis_requested.is_set():return
        status.update(analysis='Deepening Stockfish review')
        engine.index(games.copy(),lambda s:cb('Deep review',s),workers=engine.WORKERS,stop=Interrupted,pause=step_aside)
        publish(True)
    except Exception as e:
        traceback.print_exc()
        status.update(error='Review incomplete. '+str(e)[:180])
    finally:
        status.update(analysis='')

def analysis_loop():
    while not stop.is_set():
        if not analysis_requested.wait(1):continue
        analysis_requested.clear()
        analyse_archive()

def sync_loop():
    if not sync.USER:
        # PGN-only use: nothing to download, but earlier imports still need reviewing.
        analysis_requested.set()
        return
    pipeline(True,startup=True)
    while not stop.is_set():
        interval=sync.WATCH_INTERVAL if current_watch() else sync.INTERVAL
        delay=max(0,last_sync()+interval-time.time())
        if status['error']:delay=interval
        wake.wait(min(interval,delay))
        if stop.is_set():return
        if lock.locked():
            stop.wait(1)
            continue
        wake.clear()
        if time.time()<sync.retry_at:
            stop.wait(max(0,min(interval,sync.retry_at-time.time())))
            continue
        pipeline(True)

def last_sync():
    return sync.stamp('last_sync')
def deepen(gid):
    g=get(gid)
    waiting.__enter__()
    try:
        sf=engine.start(3)
        try:
            positions=[m['fen'] for m in g['moves']]+[g['final']]
            with engine.connect() as db:
                for j,fen in enumerate(reversed(positions)):
                    if stop.is_set():break
                    jobs[gid]=round(100*j/len(positions))
                    k=key(fen)
                    if ev.get(k,{}).get('budget',0)>=engine.DEEP:continue
                    v=engine.search(sf,fen,engine.DEEP)
                    engine.save(db,[(k,v)])
                    ev[k]=v
        finally:sf.quit()
        for i,game in list(games.items()):grades[i]=study.grade_game(game,ev)
    except Exception as e:
        traceback.print_exc()
        status.update(error=str(e)[:200])
    finally:
        waiting.__exit__()
        jobs.pop(gid,None)
        status['version']+=1

@app.middleware('http')
async def local(request:Request,call_next):
    allowed=[f"127.0.0.1:{PORT}",f"localhost:{PORT}"]
    # The extension may report a game and nothing else.
    if request.url.path=='/api/play' and request.headers.get('origin')==EXTENSION and request.headers.get('x-tempo')=='local' and request.headers.get('host') in allowed:
        return await call_next(request)
    if request.headers.get('host') not in allowed or (request.method!='GET' and
       (request.headers.get('origin','http://'+allowed[0]) not in ['http://'+h for h in allowed] or request.headers.get('x-tempo')!='local')):
        return JSONResponse({"detail":"Local requests only"},403)
    res=await call_next(request)
    res.headers['Cache-Control']='no-store'
    res.headers['X-Content-Type-Options']='nosniff'
    res.headers['Content-Security-Policy']="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'"
    return res

@app.get('/api/status')
def state():
    active=current_watch()
    return dict({**status,'build':BUILD,'urgent':len(first_pass),'playing':game_on(),'game_url':'https://www.chess.com'+playing['path'] if game_on() else '','interval':sync.WATCH_INTERVAL if active else sync.INTERVAL},
      watch={k:active[k] for k in ('gid','tc','until')} if active else None,
      jobs=jobs.copy(),last=last_sync(),coach=coach.device if coach.available() else '',coachSetup=coach_setup.status(),update=update.status(),user=USER,setup=not sync.SETUP_DONE,app=VERSION,
      reviewed=sum(r is not None for r in grades.values()),total=len(games),excluded=excluded)
@app.get('/api/games')
def listing():
    return [study.compact(g,grades.get(i)) for i,g in games.items()]
@app.get('/api/game/{gid}')
def game(gid:str):
    g=get(gid)
    if grades.get(gid) is None and gid not in first_pass:hurry(gid)
    d=study.report(g,ev)
    d['setups']=setups.highlights(g,games.values()) if g['kind']!='pgn' else []
    d['pauses']=sorted(setups.pauses(g),key=lambda i:-g['moves'][i]['spent'])
    d['recurring']=study.recurring(g,games.values(),ev)
    with engine.connect() as db:
        saved={k for k, in db.execute('select k from cards where saved=1')}
    d['saved']=[i for i,m in enumerate(g['moves']) if key(m['fen']) in saved]
    return d
@app.get('/api/setups')
def familiar(kind:str='',side:str='',limit:int=0):
    gs=[g for g in games.values() if g['kind']!='pgn' and (not side or g['side']==side) and (not kind or g['kind']==kind)]
    return setups.report(gs[:limit or None],grades.copy(),ev)
@app.get('/api/insights')
def insights(kind:str='',side:str='',limit:int=0):
    gs=[g for g in games.values() if g['kind']!='pgn' and (not side or g['side']==side) and (not kind or g['kind']==kind)]
    return study.insight(gs[:limit or None],grades.copy(),ev)
@app.post('/api/lesson')
def lesson(kind:str='',side:str='',limit:int=0):
    d=insights(kind,side,limit)
    choices={}
    for j,p in enumerate([p for p in d['shared'] if p['bad']>=2 and p['best']][:3]):
        moves=' '.join(p['lead'][-6:])
        color='Black' if p['side']=='b' else 'White'
        choices['opening'+str(j)]=f"As {color} after {moves}, you lost at least 5 win chance points in {p['bad']} of {p['rated']} reviewed games. Rehearse {p['best']} and one reply."
    for j,p in enumerate(d['problems'][:3]):
        e=p['examples'][0]
        instruction={'Allowing a capture':'Check which of your pieces can be taken after you move','Candidate moves':'Compare two candidate moves','Missed capture':'Look for a capture before making a quiet move','Central breaks':'Look for central pawn breaks','King safety':'Check for threats against your king','Conversion':'Practise converting winning positions'}.get(p['theme'], 'Study '+p['theme'].lower())
        choices['theme'+str(j)]=f"{instruction}. Start with move {e['i']//2+1} against {e['opp']} and calculate two moves before checking the engine."
    overall=d['overall']
    if overall['fast']:
        choices['clock']=f"Slow down at contact. {overall['fast']} errors came in under four seconds. Before playing by habit, scan for the opponent’s checks and captures."
    if d['recent']['tactics'] is not None and d['prior']['tactics'] is not None and d['recent']['tactics']<d['prior']['tactics']:
        choices['change']=f"Tactical accuracy fell from {d['prior']['tactics']}% to {d['recent']['tactics']}% in the latest {d['recent']['n']} games compared to the previous {d['prior']['n']}. Do five tactical retries before playing again."
    choices.update(spacing="Start with the due queue and try each move without a hint.",repeat="Return tomorrow and test the same decisions from memory.",slow="In your next rapid game, predict the strongest reply before every move.")
    msg,fallback=coach.select(choices,"Which three study tasks have the strongest evidence? Prioritise one opening line, a tactical theme, then one practice habit.",[],[k for k in ['opening0','theme0'] if k in choices])
    return dict(message=msg,fallback=fallback)

@app.get('/api/plan')
def plan():
    return training.schedule(games,grades.copy(),ev)
@app.post('/api/watch')
def do_watch(data:dict):
    global watch
    if data.get('cancel'):
        watch=None
        status.pop('ready',None)
        return True
    if not USER:raise HTTPException(400,'Add your Chess.com username in settings first.')
    target=str(data.get('gid',''))
    control=str(data.get('tc','600'))
    if not sync.live_suffix(control) or (target and not re.fullmatch(r'\d{5,16}',target)):
        raise HTTPException(400,'Select a time control or enter a valid Chess.com game link.')
    status.pop('ready',None)
    watch=dict(gid=target,tc=control,until=int(time.time())+sync.WATCH_SECONDS,known=set(games))
    finish_watch()
    wake.set()
    live_wake.set()
    return True

@app.post('/api/sync')
def do_sync(data:dict|None=None):
    global fresh_until
    if not USER:
        if (data or {}).get('foreground') is True:return True
        raise HTTPException(400,'Add your Chess.com username in settings first.')
    if (data or {}).get('foreground') is True:
        now=time.monotonic()
        if now-last_quick>=sync.WATCH_INTERVAL and not wake.is_set():
            fresh_until=now+2.5*sync.INTERVAL
            wake.set()
            live_wake.set()
        return True
    target=str((data or {}).get('gid',''))
    if target and not re.fullmatch(r'\d{5,16}',target):raise HTTPException(400,'Use a numeric Chess.com game ID.')
    if not lock.acquire(False):raise HTTPException(409,'A check is already running.')
    status.update(sync='Checking Chess.com')
    bg(pipeline,True,target,False,True)
    return True
@app.post('/api/deep/{gid}')
def do_deep(gid:str):
    get(gid)
    if jobs:raise HTTPException(409,'A deeper review is already running.')
    jobs[gid]=0
    bg(deepen,gid)
    return True
@app.post('/api/import')
def paste(data:dict):
    text=str(data.get('pgn','')).strip()
    if len(text)>400000 or not text:raise HTTPException(400,'Paste a single completed game.')
    try:
        g=library.decode({'pgn':text},'b' if data.get('side')=='b' else 'w')
    except Exception as e:raise HTTPException(400,'Could not read this standard PGN. '+str(e)[:90])
    gid=g['id']
    (library.IMPORTS/(gid+'.json')).write_text(json.dumps(g),'utf-8')
    games[gid]=g
    grades[gid]=study.grade_game(g,ev)
    status['version']+=1
    hurry(gid)
    if not jobs:do_deep(gid)
    else:bg(deepen,gid)
    return gid

@app.post('/api/save/{gid}/{i}')
def bookmark(gid:str,i:int):
    g=valid(gid,i)
    k=key(g['moves'][i]['fen'])
    with engine.connect() as db:
        db.execute("""insert into cards(k,gid,ply,saved) values(?,?,?,1) on conflict(k)
        do update set saved=1-saved,gid=excluded.gid,ply=excluded.ply""",(k,gid,i))
        return bool(db.execute("select saved from cards where k=?",(k,)).fetchone()[0])
def checkfen(fen):
    try:
        b=chess.Board(fen)
        if not b.is_valid():raise ValueError()
        return b
    except Exception:raise HTTPException(400,"Invalid board")
engine_lock=EngineLock()
def examine(fen,n=130000,only=None,skill=None):
    checkfen(fen)
    with engine_lock:
        sf=engine.start(2)
        try:
            if skill!=None:
                b=chess.Board(fen)
                if b.is_game_over():return {}
                move=sf.play(b,chess.engine.Limit(time=.32),options={'Skill Level':min(20,max(0,int(skill)))}).move
                return dict(move=move.uci())
            return engine.search(sf,fen,n,only=only)
        finally:sf.quit()
@app.post('/api/position')
def position(data:dict):
    return examine(data.get("fen",""),engine.DEEP if data.get("deep") else 150000,skill=data.get("skill"))

@app.post('/api/try/{gid}/{i}')
def attempt(gid:str,i:int,data:dict):
    g=valid(gid,i)
    orig=g['moves'][i]['fen']
    fen=data.get("fen",orig)
    b=checkfen(fen)
    k=key(fen)
    v=ev.get(k)
    if not v or v['budget']<engine.OPEN:
        v=examine(fen,engine.OPEN)
        if key(orig)==k:
            ev[k]=v
            with engine.connect() as db:engine.save(db,[(k,v)])
            grades[gid]=study.grade_game(g,ev)
            status['version']+=1
    if not v.get('pv'): raise HTTPException(400,'The game is over.')
    if data.get('hintOnly'):return {'square':v['pv'][0][:2]}
    answer=str(data.get('move',''))
    ok=False;cost=None
    if answer:
        try:mv=b.parse_uci(answer)
        except ValueError:raise HTTPException(400,'Choose a legal move')
        if not mv:raise HTTPException(400,'Choose a move')
        if v['pv'][0]==answer: ok=True;cost=0
        else:
            alt=v.get('alt',{})
            if not alt.get('pv') or alt['pv'][0]!=answer:alt=examine(fen,engine.OPEN,only=answer)
            cost=max(0,(v['cp']-alt['cp'])*(1 if b.turn else -1))
            ok=cost<=(2 if abs(v['cp'])>90000 else 35)
    due=None
    if key(orig)==k and data.get('record',True):due=training.record(k,gid,i,ok,answer,data.get('hint'))
    return dict(correct=ok,cost=cost,due=due,engine=v,why=study.idea(fen,v['pv'][0]))
@app.post('/api/ask/{gid}/{i}')
def ask(gid:str,i:int,data:dict):
    g=valid(gid,i)
    r=study.line_item(g,i,ev)
    if not r:raise HTTPException(409,'Wait for the review to finish')
    q=str(data.get('question',''))[:500]
    occ=study.recurring(g,games.values(),ev).get(i,[])
    variant=None
    b=chess.Board(r['fen'] if 'fen' in r else g['moves'][i]['fen'])
    for token in re.findall(r"(?<![a-zA-Z])(?:[KQRBN]?[a-h1-8]?x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?",q):
        try:move=b.parse_san(token)
        except ValueError:continue
        res=examine(b.fen(),engine.OPEN,move.uci())
        variant=f"For {study.title(i,token)}, the engine gives {' '.join(res['san'][:5])}. "+study.idea(b.fen(),move.uci())
        break
    msg,fallback=coach.discuss(g,{**g['moves'][i],**r},occ,q,data.get('history',[]),variant)
    return dict(message=msg,fallback=fallback)

@app.post('/api/chat')
def talk(data:dict):
    if game_on():raise HTTPException(423,'You have a game in progress on Chess.com. The coach is back as soon as it ends.')
    fen=str(data.get('fen',''))
    checkfen(fen)
    question=str(data.get('question','')).strip()[:400]
    if not question:raise HTTPException(400,'Ask a question about the position.')
    history=data.get('history')
    before=str(data.get('before') or '')
    if before:checkfen(before)
    return chat.answer(sys.modules[__name__],fen,question,history if isinstance(history,list) else [],data.get('side'),before)

# The browser extension reports the Chess.com game that is open. It never sends
# moves, and nothing is analysed until Chess.com marks that game as finished.
EXTENSION='chrome-extension://lggddecacdmjginjkomgchglpeeehohh'
playing=dict(gid='',path='',seen=-1e9,checked=-1e9,mine=False)
def game_on():
    # The limit only matters if Chess.com stops answering before the game ends.
    return bool(playing['mine'] and time.monotonic()-playing['checked']<1200 and playing['gid'] not in games)
# "Log in with Chess.com" waits here until the extension sees who signed in.
login=dict(until=0.0,user='')
@app.post('/api/login')
def begin_login():
    login.update(until=time.monotonic()+900,user='')
    return True
@app.get('/api/login')
def finish_login():
    user,login['user']=login['user'],''
    return user
@app.post('/api/play')
def play(data:dict):
    signing_in=time.monotonic()<login['until']
    if signing_in and sync.USERNAME.fullmatch(str(data.get('user') or '')):
        login.update(until=0.0,user=data['user'])
        return dict(login='done')
    if data.get('signIn'):return dict(login='wait' if signing_in else '')
    gid=str(data.get('gid') or '')
    if gid and not re.fullmatch(r'\d{5,16}',gid):raise HTTPException(400,'Unknown game')
    path=str(data.get('path') or '')
    # Browsing elsewhere on Chess.com does not end the game in progress.
    if gid!=playing['gid'] and not game_on():
        playing.update(gid=gid,mine=False,path=path if re.fullmatch(r'/(?:[\w-]{2,5}/)?game/(?:live/)?'+gid,path) else '/game/live/'+gid)
        if gid:live_wake.set()
    playing['seen']=time.monotonic()
    if data.get('ended') and gid:live_wake.set()  # The result is on screen, so look now.
    latest=next((g for g in games.values() if g['kind']!='pgn'),None)
    ready=lambda g:dict(id=g['id'],graded=grades.get(g['id']) is not None)
    return dict(playing=game_on(),game=ready(games[gid]) if gid in games else None,latest=ready(latest) if latest else None,login='wait' if signing_in else '')

@app.get('/api/pgn/{gid}')
def export(gid:str):
    from fastapi.responses import PlainTextResponse
    return PlainTextResponse(get(gid)['pgn'],headers={'Content-Disposition':f'attachment; filename="tempo-{gid}.pgn"'})
@app.get('/api/ping')
def ping():return "tempo"
@app.get('/api/player/{name}')
def player(name:str):
    """Look up an exact username. Chess.com's public API has no partial search."""
    if not sync.USERNAME.fullmatch(name):raise HTTPException(400,'Enter a Chess.com username, without a link.')
    try:found=sync.preview(name.lower())
    except Exception:raise HTTPException(503,'Could not reach Chess.com.')
    return found or {}
@app.post('/api/setup')
def setup(data:dict):
    """Choose an account, then restart so every module opens that account's data."""
    name=str(data.get('user','')).strip()
    if name:
        if not sync.USERNAME.fullmatch(name):raise HTTPException(400,'Enter a Chess.com username, without a link.')
        try:found=sync.find_player(name)
        except Exception:raise HTTPException(503,'Could not reach Chess.com. Check your connection and try again.')
        if not found:raise HTTPException(404,'Chess.com has no player with that username.')
        name=found
    sync.save_user(name)
    subprocess.Popen([sys.executable,str(LAUNCH),'--replace'],cwd=APP,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    shutdown()
    return name.lower()
@app.post('/api/coach/{action}')
def coach_action(action:str):
    if action=='cancel':coach_setup.cancel()
    elif action in ('install','remove'):
        if not (coach_setup.begin if action=='install' else coach_setup.remove)():raise HTTPException(409,'Coach setup is already running.')
    else:raise HTTPException(404,'Unknown action')
    return True
@app.post('/api/restart')
def restart_app():
    if game_on():raise HTTPException(409,'Finish your game first.')
    subprocess.Popen([sys.executable,str(LAUNCH),'--app','--restart'],cwd=APP,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    return True
@app.post('/api/stop')
def shutdown():
    stop.set()
    wake.set()
    service.should_exit=True
    return True
BUILD=window.build()
@app.post('/api/window')
def new_window():
    bg(open_ui,'http://127.0.0.1:'+str(PORT))
    return True
import academy, mistakes
@app.get('/api/mistakes')
def mistake_library():
    return mistakes.report(games,grades.copy())
academy.attach(app,sys.modules[__name__])
app.mount("/",StaticFiles(directory=ROOT/'dist',html=True,check_dir=False),name='ui')
def open_ui(url):
    """Tempo's own window, or a normal browser tab if Edge is missing."""
    hold[0]=time.monotonic()+20
    if not window.show(url):webbrowser.open(url)

hold=[0.0]
@app.post('/api/hold')
def expect_window():
    """Another launch is about to open a window, so do not close underneath it."""
    if stop.is_set():raise HTTPException(503,'Tempo is closing.')
    hold[0]=time.monotonic()+20
    return True

def window_loop(opener=None):
    """Closing Tempo's last window closes the server too."""
    seen=opener is not None;gone=0
    if opener:
        opener.join()
        hold[0]=time.monotonic()+5  # The window may have been closed while Tempo was loading.
    while not stop.wait(1):
        if window.is_open():seen=True;gone=0
        elif seen and time.monotonic()>hold[0]:
            gone+=1
            if gone>=3:shutdown()

def main(sock,splash,opener,argv=sys.argv):
    global service
    engine.init()
    refresh()
    bg(urgent_loop)
    bg(analysis_loop)
    bg(sync_loop)
    bg(live_loop)
    bg(update.loop,VERSION,stop,game_on)
    bg(window_loop,opener)
    service=uvicorn.Server(uvicorn.Config(app,host='127.0.0.1',port=PORT,access_log=False))
    if not opener and ('--open' in argv or '--app' in argv):
        def later():
            while not service.started:time.sleep(.05)
            open_ui('http://127.0.0.1:'+str(PORT))
        bg(later)
    splash.stop()
    try:service.run(sockets=[sock])
    finally:
        stop.set()
        coach.release(True)

if __name__=='__main__':
    import gc
    threading.Timer(8,gc.enable).start()
    main(*started)
