from sync import DATA, HISTORY, PROFILE, USER, ROOT
import chess, chess.pgn, io, json, re, hashlib, time
from functools import cache
from pathlib import Path

INDEX=PROFILE/"index"
INDEX.mkdir(exist_ok=True)
IMPORTS=PROFILE/"pgn"
IMPORTS.mkdir(exist_ok=True)
def key(fen):
    # Legal en passant and castling rights matter when merging transpositions.
    return fen.rsplit(' ',2)[0]
@cache
def book():
    path=DATA/"book.json"
    if path.exists(): return json.loads(path.read_text("utf-8"))
    byfen={}
    for f in sorted((ROOT/"assets").glob("*.tsv")):
        for row in f.read_text("utf-8").splitlines()[1:]:
            code,name,line=row.split('\t')[:3]
            b=chess.Board()
            for token in re.sub(r"\d+\.","",line).split():
                b.push_san(token)
            byfen[key(b.fen())]=[code,name]
    path.write_text(json.dumps(byfen),"utf-8")
    return byfen

def decode(rec, side=None):
    pgn=rec['pgn']
    game=chess.pgn.read_game(io.StringIO(pgn))
    if not game or game.errors or game.board().fen()!=chess.STARTING_FEN:
        raise ValueError('Use a standard game from the normal starting position.')
    h=game.headers
    if side is None: side='w' if h['White'].lower()==USER else 'b'
    def elo(c):
        val=h.get(c+'Elo','0')
        return int(val) if val.isnumeric() else 0
    ts=rec.get('end_time',int(time.time()))
    tc=h.get("TimeControl","?")
    base,inc=([float(s) for s in (tc.split("+")+["0"])[:2]] if re.fullmatch(r"\d+(\+\d+)?",tc) else [0,0])
    prev=[base,base]
    b=game.board()
    opts=book()
    moves=[]
    code,name=h.get("ECO","—"),"Unclassified opening"
    lastBook=0
    for i,n in enumerate(game.mainline()):
        mv=n.move
        clk=n.clock()
        elapsed=None
        if clk is not None and prev[i%2] and base:
            elapsed=round(max(0,prev[i%2]+inc-clk),1)
        prev[i%2]=clk
        entry=dict(san=b.san(mv),uci=mv.uci(),fen=b.fen(),clock=clk,spent=elapsed)
        b.push(mv)
        if i<32 and (opening:=opts.get(key(b.fen()))):
            code,name=opening
            lastBook=i+1
        moves.append(entry)
    if not moves: raise ValueError("This game has no moves.")
    url=rec.get('url','')
    gid=url.split('/')[-1] if url else 'p'+hashlib.sha256((pgn+side).encode()).hexdigest()[:16]
    return dict(id=gid,ts=ts,w=h["White"],b=h["Black"],wr=elo("White"),br=elo("Black"),side=side,
                result=h["Result"],end=h.get("Termination",""),url=url,tc=tc,kind=rec.get('time_class','pgn'),
                eco=code,name=name,book=lastBook,moves=moves,final=b.fen(),pgn=pgn)

def load():
    games={}
    excluded=[]
    for f in sorted(HISTORY.glob("*.json"),reverse=True):
        file=INDEX/f.name
        if not file.exists() or f.stat().st_mtime_ns>file.stat().st_mtime_ns:
            month=[]; skips=[]
            existing={}
            if file.exists():
                cached,_=json.loads(file.read_text('utf-8'))
                existing={g['url']:g for g in cached}
            for rec in json.loads(f.read_text('utf-8')):
                if rec.get('rules')!='chess' or not rec.get('pgn'):
                    skips.append([rec['url'],rec.get('rules')]);continue
                try:
                    prior=existing.get(rec.get('url'))
                    month.append(prior if prior and prior['pgn']==rec['pgn'] and prior['ts']==rec.get('end_time') and prior['kind']==rec.get('time_class') else decode(rec))
                except Exception as exc: skips.append([rec["url"],str(exc)])
            tmp=file.with_suffix('.tmp')
            tmp.write_text(json.dumps([month,skips]),'utf-8')
            tmp.replace(file)
        month,skips=json.loads(file.read_text('utf-8'))
        excluded.extend(skips)
        games.update({g['id']:g for g in month})
    for file in IMPORTS.glob('*.json'):
        g=json.loads(file.read_text('utf-8'))
        if file.name.startswith('pending-') and g['id'] in games:continue
        games[g['id']]=g
    return dict(sorted(games.items(),key=lambda kv:-kv[1]['ts'])),excluded
if __name__=='__main__':
    gs,skip=load()
    print(len(gs),sum(len(g['moves']) for g in gs.values()),skip[:8])
    print(next(iter(gs.values()))['name'])
