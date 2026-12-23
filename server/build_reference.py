"""Build an offline sample from the CC0 Lichess database. No player identities retained."""
import zstandard,requests,io,contextlib,csv,re,chess,gzip,json,time
from pathlib import Path
from collections import defaultdict,Counter
from library import key,ROOT
ASSETS=ROOT/'assets'
@contextlib.contextmanager
def lines(suffix,limit):
    with requests.get('https://database.lichess.org/'+suffix,timeout=55,stream=True,
           headers={'User-Agent':'Tempo Local study/1.0','Range':f'bytes=0-{limit*1024**2-1}'}) as res:
        res.raise_for_status()
        if not res.headers.get('Content-Range','bytes 0-').startswith('bytes 0-'):raise ValueError('Unusable sample')
        with zstandard.ZstdDecompressor().stream_reader(res.raw) as raw:
            yield io.TextIOWrapper(raw,encoding='utf-8',errors='replace')

def puzzles():
    types=['fork','pin','skewer','discoveredAttack','hangingPiece','defensiveMove','backRankMate','mateIn2','mateIn1','pawnEndgame','rookEndgame']
    counts=Counter();sample=[]; openings=['Modern_Defense','Italian_Game','Scandinavian_Defense','Ruy_Lopez','Alekhine_Defense','Caro-Kann_Defense','French_Defense','Sicilian_Defense','Indian_Defense']
    with lines('lichess_db_puzzle.csv.zst',32) as stream:
        for r in csv.DictReader(stream):
            if not r.get('Themes') or not r.get('Moves'):continue
            rating=int(r['Rating'])
            if not 500<=rating<1900 or int(r['Popularity'])<86 or int(r['NbPlays'])<80 or int(r['RatingDeviation'])>115: continue
            moves=r['Moves'].split()
            if len(moves)>8 or len(moves)<2 or len(moves)%2:continue
            themes=r['Themes'].split()
            tag=next((t for t in types if t in themes),None)
            if not tag:continue
            family=next((o for o in openings if o in r['OpeningTags'].split()),'')
            bucket=tag,rating//200,family
            if counts[bucket]>=(14 if family else 80):continue
            try:
                board=chess.Board(r['FEN'])
                board.push_uci(moves[0]);fen=board.fen()
                for u in moves[1:]:board.push_uci(u)
            except ValueError:continue
            counts[bucket]+=1
            sample.append([r['PuzzleId'],fen,moves,tag,rating,family.replace('_',' ')])
    print('puzzles',len(sample),Counter(m[3] for m in sample))
    with gzip.open(ASSETS/'tactics.json.gz','wt',encoding='utf8') as out:json.dump(sample,out,separators=(',',':'))

def extract(suffix,limit,masters):
    games=Counter(); interesting=False;seen=0
    with lines(suffix,limit) as stream:
        for line in stream:
            if line.startswith('[Event '):
                interesting=masters or 'Rated Rapid' in line
                white=black=0;result=None
            elif not interesting:continue
            elif line.startswith('[WhiteElo "') and line[11:15].isdigit():white=int(line.split('"')[1])
            elif line.startswith('[BlackElo "') and line[11:15].isdigit():black=int(line.split('"')[1])
            elif line.startswith('[WhiteElo "') and line.split('"')[1].isdigit():white=int(line.split('"')[1])
            elif line.startswith('[BlackElo "') and line.split('"')[1].isdigit():black=int(line.split('"')[1])
            elif line.startswith('[Result "'):result={'1-0':0,'1/2-1/2':1,'0-1':2}.get(line.split('"')[1])
            elif line.startswith('[FEN ') or (line.startswith('[Variant ') and 'Standard' not in line):interesting=False
            elif line.startswith('1. '):
                interesting=False
                if not white or not black or result==None:continue
                if masters and min(white,black)<2200:continue
                if not masters and not 900<=(white+black)/2<1600:continue
                if not line.endswith('\n'):continue
                clean=re.sub(r'\{[^}]*\}|\d+\.+|\$\d+|\([^)]*\)',' ',line[:1900])
                sans=tuple(s for s in clean.split() if s not in ('1-0','0-1','1/2-1/2','*'))[:22]
                if len(sans)<6:continue
                games[sans,result]+=1
                seen+=1
    print(suffix,seen)
    return games
def aggregate(games):
    # Count every move from a shared prefix. Merge matching legal positions across move orders.
    root=[Counter(),{}]
    for (line,outcome),n in games.items():
        node=root
        for san in line:
            node=node[1].setdefault(san,[Counter(),{}])
            node[0][outcome]+=n
    result=defaultdict(dict)
    b=chess.Board()
    def visit(node,seen):
        k=key(b.fen())
        if k in seen:return
        for san,child in node[1].items():
            try:m=b.parse_san(san)
            except ValueError:continue
            if not m:continue
            stats=result[k].setdefault(m.uci(),[0,0,0])
            for j,n in child[0].items():stats[j]+=n
            if child[1] and sum(child[0].values())>=2:
                b.push(m);visit(child,seen|{k});b.pop()
    visit(root,set())
    return result
def reference():
    report={}
    for name,months in [('rapid',['2026-11','2026-10']),('strong',['2026-11','2026-10','2026-09','2026-08'])]:
        games=Counter()
        for month in months:
            master=name=='strong'
            file='broadcast/lichess_db_broadcast_' if master else 'standard/lichess_db_standard_rated_'
            games.update(extract(file+month+'.pgn.zst',48 if master else 144,master))
        tree=aggregate(games)
        report[name]={'months':months,'n':sum(games.values()),'positions':len(tree)}
        print(name,report[name])
        with gzip.open(ASSETS/(name+'.json.gz'),'wt',encoding='utf8') as out:json.dump(tree,out,separators=(',',':'))
    (ASSETS/'sources.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':
    puzzles()
    reference()

