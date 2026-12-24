import chess, chess.engine, math, subprocess, json, sqlite3, time, os, threading
from library import ROOT,PROFILE,load,key
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

EXE=next((ROOT/'engine'/'stockfish').glob('*.exe'),None)
DB=PROFILE/'tempo.db'
# Leave capacity for the rest of the computer during long archive scans.
WORKERS=max(1,min(3,(os.cpu_count() or 2)//2))
# A game someone is waiting for can use more, because the archive scan pauses for it.
RUSH=max(1,min(6,(os.cpu_count() or 2)//2))
BASE=22000
OPEN=180000
DEEP=520000
def connect():
    con=sqlite3.connect(DB,timeout=25)
    con.execute('pragma synchronous=normal')
    return con
def init():
    with connect() as db:
        db.execute("pragma journal_mode=WAL")
        db.executescript("""
        create table if not exists evals(k text primary key, budget int, payload text);
        create table if not exists cards(k text primary key, gid text, ply int, level int default 0, due real default 0, saved int default 0);
        create table if not exists study_log(t real,kind text,k text,ok int,move text,topic text);
        create table if not exists practice_help(t real primary key, kind text);
        create table if not exists attempts(t real, k text, gid text, ply int, ok int, answer text);
        """)
def start(threads=1,background=False):
    if EXE is None:raise RuntimeError('Stockfish is missing. Reinstall Tempo, or run installer/build.ps1 if you are working from source.')
    sf=chess.engine.SimpleEngine.popen_uci(str(EXE),creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)|(getattr(subprocess,'BELOW_NORMAL_PRIORITY_CLASS',0) if background else 0))
    sf.configure({'Threads':threads,'Hash':96 if threads==1 else 256})
    return sf
def search(sf,fen,budget,lines=2,only=None,skill=None):
    b=chess.Board(fen)
    if b.is_game_over():
        return dict(cp=(-100000 if b.turn else 100000) if b.is_checkmate() else 0, pv=[], san=[], depth=0, budget=budget)
    args={}
    if only: args['root_moves']=[b.parse_uci(only)]
    if skill is not None: args['options']={'Skill Level':skill}
    res=sf.analyse(b,chess.engine.Limit(nodes=budget),multipv=lines,info=chess.engine.INFO_PV|chess.engine.INFO_SCORE|chess.engine.INFO_BASIC,**args)
    def unpack(info):
        pv=info.get('pv',[])[:12]
        tmp=b.copy(stack=False)
        san=[]
        for m in pv:
            san.append(tmp.san(m))
            tmp.push(m)
        return dict(cp=info['score'].white().score(mate_score=100000),pv=[m.uci() for m in pv],san=san,depth=info['depth'])
    best=unpack(res[0])
    best['budget']=budget
    if len(res)>1 and 'score' in res[1]:best['alt']=unpack(res[1])
    return best
def save(db,batch):
    with db:
        db.executemany("""INSERT INTO evals VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET
            budget=excluded.budget,payload=excluded.payload where excluded.budget>=evals.budget""",
            [(k,v['budget'],json.dumps(v,separators=(',',':'))) for k,v in batch])
def rush(positions,budget,found,stop):
    """Evaluate a few positions as fast as this computer allows. Calls found(k,v) from its workers."""
    it=iter(positions)
    turn=threading.Lock()
    def work(_):
        sf=start()
        try:
            while not stop():
                with turn:item=next(it,None)
                if item is None:return
                found(item[0],search(sf,item[1],budget))
        finally:sf.quit()
    n=min(RUSH,len(positions))
    if n:
        with ThreadPoolExecutor(max_workers=n) as pool:list(pool.map(work,range(n)))
def index(gs,progress=print,workers=4,stop=None,quick=False,pause=None):
    """Fill in missing evaluations. `pause(n)` says whether worker n should step aside for now."""
    init()
    ranked={}
    counts=Counter()
    for j,g in enumerate(gs.values()):
        for i,m in enumerate(g['moves']):
            if 3<=i<24:counts[key(m['fen'])]+=1
    for j,g in enumerate(gs.values()):
        for fen in [m['fen'] for m in g['moves']]+[g['final']]:
            k=key(fen)
            budget=BASE if quick else DEEP if j==0 else OPEN if counts[k]>=3 or j<8 else BASE
            if k not in ranked:ranked[k]=(fen,budget)
    with connect() as db: existing=dict(db.execute('select k,budget from evals'))
    todo=[(k,fen,budget) for k,(fen,budget) in ranked.items() if existing.get(k,0)<budget]
    if not todo: return
    count=0
    lock=threading.Lock()
    it=iter(todo)
    t0=time.time()
    def work(n):
        nonlocal count
        sf=start(background=True)
        db=connect()
        batch=[]
        def flush():
            nonlocal count
            if not batch:return
            save(db,batch)
            with lock:
                count+=len(batch)
                progress(f"{count}/{len(todo)} positions, {count/max(.01,time.time()-t0):.1f}/s")
            batch.clear()
        try:
            for k,fen,budget in it:
                if pause and pause(n):
                    flush()
                    while pause(n) and not (stop and stop.is_set()):time.sleep(.05)
                if stop and stop.is_set():break
                v=search(sf,fen,budget)
                batch.append((k,v))
                if len(batch)>=24 or budget>=OPEN:flush()
            flush()
        finally:
            db.close()
            sf.quit()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(work,range(workers)))
if __name__=='__main__':index(load()[0])
