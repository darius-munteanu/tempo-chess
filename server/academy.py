"""Local explorer, user repertoire and practice history."""
import chess,chess.pgn,json,io,re,time,hashlib,gzip,random,threading,collections,math
from functools import cache
from fastapi import HTTPException
from fastapi.responses import PlainTextResponse
import engine,study,library,curriculum,coach,lichess_link
from library import key,ROOT
from collections import Counter,defaultdict
ASSETS=ROOT/'assets'
COURSES=curriculum.builtins()
for colour,name in (('w','White'),('b','Black')):
    cid='my-'+colour
    COURSES[cid]=dict(id=cid,side=colour,name='My '+name+' lines',source='Personal',
        fen=chess.STARTING_FEN,root=[],lines=[],
        plan='Build your own repertoire. Play moves in Explorer and choose Save line to make a lesson you can rehearse.')
LOCK=threading.Lock()
REFERENCE=json.loads((ASSETS/'sources.json').read_text())
def init():
    with engine.connect() as db:
        db.executescript("""
        create table if not exists books(id text primary key, content text, original text);
        create table if not exists picks(course text,k text,move text,primary key(course,k));
        create table if not exists memory(kind text,k text,level integer,due real,ctx text,primary key(kind,k));
        create table if not exists study_log(t real,kind text,k text,ok int,move text,topic text);
        """)
        for cid,content in db.execute('select id,content from books'):COURSES[cid]=json.loads(content)

@cache
def reference(pool):
    with gzip.open(ASSETS/(pool+'.json.gz'),'rt',encoding='utf8') as f:return json.load(f)

def check(test,text='Invalid position.'):
    if not test:raise HTTPException(400,text)
def course_for(data):
    c=COURSES.get(data.get('course','modern'))
    check(c,'Unknown course.')
    return c
def resolve(c,moves):
    check(isinstance(moves,list) and len(moves)<=120)
    b=chess.Board(c['fen'])
    try:
        for u in moves:
            if not u or u=='0000':raise ValueError()
            b.push_uci(u)
    except (ValueError,IndexError,TypeError,AttributeError):raise HTTPException(400,'That move is not legal here.')
    return b
def sans(c,moves):
    b=chess.Board(c['fen']);result=[]
    for u in moves:
        result.append(b.san(b.parse_uci(u)));b.push_uci(u)
    return result
def turn(b):return 'w' if b.turn else 'b'
def public_book(c):
    return {k:v for k,v in c.items() if k!='lines'}

def parse_pgn(text,side,source):
    check(side in ('w','b'))
    check(0<len(text)<=3500000,'Use a study link or PGN up to 3.5 MB.')
    handle=io.StringIO(text)
    groups=defaultdict(list);ignored=0;chapters=0
    while True:
        try:g=chess.pgn.read_game(handle)
        except Exception as e:raise HTTPException(400,'This PGN could not be read. Check its headers and moves.') from e
        if g is None:break
        check(chapters<150,'This study has more than 150 chapters. Import a smaller selection.')
        chapters+=1
        if g.errors or not g.variations or g.board().chess960 or g.board().uci_variant!='chess' or not g.board().is_valid() or any(not n.move for n in g.mainline()):
            ignored+=1;continue
        title=g.headers.get('ChapterName') or g.headers.get('Event') or f'Chapter {chapters}'
        if title=='?':title=f'Chapter {chapters}'
        start=g.board().fen()
        def note(node):
            return re.sub(r'\[%[^\]]+\]',' ',' '.join([*getattr(node,'starting_comments',[]),*node.comments])).strip()[:850]
        def walk(node,moves,notes):
            comment=note(node)
            if comment:notes={**notes,str(len(moves)):comment}
            if not node.variations or len(moves)==44:
                if moves:
                    lines=groups[start]
                    check(len(lines)<650,'Too many lines. Import this study chapter by chapter.')
                    lines.append(dict(title=title[:96],why=notes.get('0','Practise the study line, then compare other replies in Explorer.'),notes=notes,moves=moves,start=0))
                return
            for child in node.variations:
                if child.move:walk(child,moves+[child.move.uci()],notes)
        walk(g,[],{})
    check(groups,'No legal standard chess chapters were found.')
    books=[]
    for fen,lines in groups.items():
        cid='study-'+hashlib.sha256((fen+text+side).encode()).hexdigest()[:16]
        c=dict(id=cid,name=lines[0]['title'].split(':')[0][:68],side=side,fen=fen,source=source,root=[],lines=lines,
               plan='Study the annotated variations. Imported moves are the author’s choices. Check alternatives with Stockfish.')
        for row in lines:resolve(c,row['moves'])
        books.append(c)
    check(len(books)<=30,'Split this study into fewer starting positions.')
    return books,ignored

def import_book(data):
    src='PGN'
    text=str(data.get('pgn',''))
    if data.get('link'):text,src=lichess_link.study_pgn(data['link'])
    books,skipped=parse_pgn(text,data.get('side'),src)
    with engine.connect() as db:
        for c in books:
            db.execute('insert or replace into books values(?,?,?)',(c['id'],json.dumps(c),text if c==books[0] else ''))
    COURSES.update({c['id']:c for c in books})
    return dict(id=books[0]['id'],count=len(books),lines=sum(len(c['lines']) for c in books),skipped=skipped)

def export_book(cid):
    c=course_for(dict(course=cid))
    chunks=[]
    for line in c['lines']:
        g=chess.pgn.Game()
        g.setup(chess.Board(c['fen']))
        g.headers['Event']=(c['name']+' · '+line['title']).replace('"',"'")
        g.headers['ChapterName']=line['title'].replace('"',"'")
        g.headers['Site']=c['source']
        g.comments=[line['notes'].get('0',line['why'])]
        node=g
        for i,u in enumerate(line['moves']):
            node=node.add_variation(chess.Move.from_uci(u),comment=line['notes'].get(str(i+1),''))
        chunks.append(str(g))
    return PlainTextResponse('\n\n'.join(chunks),headers={'Content-Disposition':f'attachment; filename="tempo-{cid}.pgn"'})

def save_line(c,data):
    moves=data.get('moves',[])
    check(c['fen']==chess.STARTING_FEN and (1 if c['side']=='w' else 2)<=len(moves)<=44,
          'Choose a line from the standard starting board, up to move 22.')
    resolve(c,moves)
    name=str(data.get('name','')).strip()[:90]
    why=str(data.get('why','')).strip()[:850]
    check(name,'Give this line a name.')
    cid='my-'+c['side']
    with LOCK,engine.connect() as db:
        lines=list(COURSES[cid]['lines'])
        idx=next((i for i,l in enumerate(lines) if l['moves']==moves),len(lines))
        lesson=dict(title=name,why=why or 'Recall your choices, then test them against a different reply.',moves=moves,notes={},start=0)
        if idx==len(lines):lines.append(lesson)
        else:lines[idx]=lesson
        personal={**COURSES[cid],'lines':lines}
        db.execute('insert or replace into books values(?,?,?)',(cid,json.dumps(personal),''))
        db.commit()
        COURSES[cid]=personal
        edges.cache_clear()
    return dict(course=cid,line=idx,moves=moves)

def from_game(g,i):
    """Bring across the board before our move, or after the opponent's move."""
    idx=i+int(study.side(i)!=g['side'])
    moves=[m['uci'] for m in g['moves'][:idx]]
    boards=[key(m['fen']) for m in g['moves'][:idx+1]]
    if idx==len(g['moves']):boards.append(key(g['final']))
    cid='my-'+g['side'];best=0
    for c in list(COURSES.values()):
        if c['side']!=g['side'] or c['source']!='Tempo':continue
        tree=edges(c['id'])
        root=key(resolve(c,c['root']).fen())
        score=max((j+1 for j,k in enumerate(boards) if k in tree or k==root),default=0)
        if score>best:cid,best=c['id'],score
    return dict(course=cid,moves=moves,opp=g['b' if g['side']=='w' else 'w'],gid=g['id'],i=i)

@cache
def edges(cid):
    c=COURSES[cid]
    tree=defaultdict(dict)
    for j,line in enumerate(c['lines']):
        b=chess.Board(c['fen'])
        for i,u in enumerate(line['moves']):
            if i>=line['start']:
                k=key(b.fen())
                tree[k].setdefault(u,[]).append([j,i])
            b.push_uci(u)
    return tree

@cache
def names():
    d=library.book()
    return d

class Personal:
    def __init__(self,games,grades):
        self.games=games
        self.nodes=defaultdict(list)
        self.recent=[]
        self.samples=[g for g in games.values() if g['kind']!='pgn']
        for g in self.samples:
            if g['kind']=='rapid' and len(self.recent)<100:self.recent.append(g)
            seen=set()
            by_index={r['i']:r for r in grades.get(g['id']) or []}
            for i,m in enumerate(g['moves'][:24]):
                k=key(m['fen'])
                if k in seen:continue
                seen.add(k)
                self.nodes[g['side'],k].append((g,i,m,by_index.get(i)))
        self.recent_ids={g['id'] for g in self.recent}

    def counts(self,s,k):
        d=defaultdict(lambda:[0,0,0]);examples=[]
        for g,i,m,r in self.nodes.get((s,k),[]):
            d[m['uci']][{'1-0':0,'0-1':2}.get(g['result'],1)]+=1
            if len(examples)<12:
                examples.append(dict(gid=g['id'],i=i,opp=g['b' if s=='w' else 'w'],move=m['san'],loss=r['loss'] if r else None,ts=g['ts'],kind=g['kind']))
        return d,examples

    def overview(self,c,ev,mem,trained):
        cid=c['id'];s=c['side'];tree=edges(cid)
        entry=resolve(c,c['root'])
        root=key(entry.fen())
        group=self.nodes.get((s,root),[])
        # Only attribute games where the user actually entered the course.
        if not c['root'] and c['source']!='Tempo':
            group=[x for x in group if x[2]['uci'] in tree.get(root,{})]
        ids={g['id'] for g,i,m,r in group}
        recent=len(ids&self.recent_ids)
        spots=[]
        for k in tree:
            if k.split()[1]!=s:continue
            hist=self.nodes.get((s,k),[])
            bad=[x for x in hist if x[3] and x[3].get('error',x[3]['loss']>=5)]
            level=mem.get(k,(0,0))[0]
            if hist and (bad or len(hist)>1):
                g,i,m,r=(bad or hist)[0]
                v=ev.get(k,{})
                route=[a['uci'] for a in g['moves'][:i]]
                if c['fen']!=chess.STARTING_FEN:
                    # A study can begin from a diagram, while game history always begins on move 1.
                    j,ply=next(iter(tree[k].values()))[0]
                    route=c['lines'][j]['moves'][:ply]
                spots.append(dict(gid=g['id'],opp=g['b' if s=='w' else 'w'],i=i,ts=g['ts'],n=len(hist),errors=len(bad),last=m['san'],
                    moves=route,best=(v.get('san') or [''])[0],loss=r and r['loss'],level=level,
                    priority=sum(x[3]['loss']*(4 if x[0]['id'] in self.recent_ids else 1) for x in bad)/(level+1)))
        spots.sort(key=lambda x:(-x['priority'],-x['n']))
        fresh=[];seen=set();transfer=Counter()
        for g,entry_ply,_,_ in group:
            if g['id'] not in self.recent_ids:continue
            gap=None
            for i in range(entry_ply,min(24,len(g['moves']))):
                m=g['moves'][i];k=key(m['fen'])
                if study.side(i)!=s:continue
                if trained.get(k) and trained[k]<g['ts'] and k in tree:
                    transfer['tested']+=1
                    transfer['matched']+=int(m['uci'] in tree[k])
                if k not in tree and not gap and k in ev and k not in seen and c['source']=='Tempo':
                    gap=(g,i,m,k)
            if gap and len(fresh)<12:
                g,i,m,k=gap;seen.add(k)
                v=ev[k]
                fresh.append(dict(gid=g['id'],i=i,opp=g['b' if s=='w' else 'w'],ts=g['ts'],last=m['san'],
                  best=(v.get('san') or [''])[0],moves=[a['uci'] for a in g['moves'][:i]],level=mem.get(k,(0,0))[0]))
        decisions=[k for k in tree if k.split()[1]==s]
        due=sum(k in mem and mem[k][1]<=time.time() for k in decisions)
        return dict(**public_book(c),total=len(ids),recent=recent,spots=spots[:15],fresh=fresh,transfer=transfer,
            count=len(c['lines']),decisions=len(decisions),learnt=sum(mem.get(k,(0,0))[0]>=3 for k in decisions),due=due)

def state_of(k,mem,bad=0):
    level,due=mem.get(k,(0,0))
    if k in mem and due<=time.time():return 'Due'
    if level>=3:return 'Learned'
    if level:return 'Learning'
    if bad or k in mem:return 'Review'
    return 'New'

def book_detail(c,p,ev):
    s=c['side']
    with engine.connect() as db:
        mem={k:(lvl,due) for k,lvl,due in db.execute("select k,level,due from memory where kind='opening'")}
        trained=dict(db.execute("select k,min(t) from study_log where kind='opening' group by k"))
        pins=dict(db.execute("select k,move from picks where course=?",(c['id'],)))
    result=p.overview(c,ev,mem,trained)
    lines=[]
    for j,line in enumerate(c['lines']):
        moves=line['moves'];b=chess.Board(c['fen']);marks=[];risk=0;recall=0
        for i,u in enumerate(moves):
            k=key(b.fen())
            if turn(b)==s and i>=line['start']:
                history=p.nodes.get((s,k),[])
                bad=sum(1 for _,_,_,r in history if r and r.get('error',r['loss']>=5))
                state=state_of(k,mem,bad)
                if state=='Learned':recall+=1
                risk+=bad+2*sum(1 for g,_,_,r in history if g['id'] in p.recent_ids and r and r.get('error',r['loss']>=5))
                marks.append(dict(i=i,state=state,n=len(history),errors=bad))
            b.push_uci(u)
        lines.append(dict(**line,san=sans(c,moves),marks=marks,learnt=recall,risk=risk))
    result.update(lines=lines,personalised=len(pins))
    return result

def menu(p,ev):
    with engine.connect() as db:
        mem={k:(lvl,due) for k,lvl,due in db.execute("select k,level,due from memory where kind='opening'")}
        due=[dict(json.loads(ctx),at=due) for ctx,due in db.execute("select ctx,due from memory where kind='opening' order by due") if due<=time.time()]
        hist=db.execute("select count(*),sum(ok) from study_log where kind='opening'").fetchone()
    courses=[]
    for c in list(COURSES.values()):
        entry=key(resolve(c,c['root']).fen())
        choices=edges(c['id'])
        positions=[k for k in choices if k.split()[1]==c['side']]
        samples=p.nodes.get((c['side'],entry),[])
        n=sum(1 for g,i,m,r in samples if g['id'] in p.recent_ids and (c['root'] or m['uci'] in choices.get(entry,{})))
        courses.append(dict(**public_book(c),recent=n,count=len(c['lines']),decisions=len(positions),learnt=sum(mem.get(k,(0,0))[0]>=3 for k in positions)))
    return dict(courses=courses,due=due,total=hist[0],success=hist[1],sources=REFERENCE,search=True,linked=bool(lichess_link.session.get('access')))

def scheduled(kind,k,ok,move,ctx,topic):
    t=time.time()
    with engine.connect() as db:
        db.execute('begin immediate')
        prior=db.execute('select level,due from memory where kind=? and k=?',(kind,k)).fetchone()
        lvl=0
        if ok:
            lvl=1 if not prior else min(7,prior[0]+int(prior[1]<=t))
            # An early repeat never increases mastery or postpones a due review.
            due=prior[1] if prior and prior[1]>t else t+[600,86400,259200,604800,1209600,2592000,5184000,7776000][lvl]
        else:due=t+600
        db.execute('insert into study_log values(?,?,?,?,?,?)',(t,kind,k,int(ok),move,topic))
        db.execute('insert or replace into memory values(?,?,?,?,?)',(kind,k,lvl,due,json.dumps(ctx)))
        return dict(level=lvl,due=due)


def as_uci(b,u):
    try:
        m=b.parse_uci(str(u))
        if not m:raise ValueError()
        return m
    except ValueError:raise HTTPException(400,'Choose a legal move.')
def info(c,moves,p,ev):
    b=resolve(c,moves);fen=b.fen();k=key(fen);s=c['side']
    mine,examples=p.counts(s,k)
    rapid=reference('rapid').get(k,{})
    strong=reference('strong').get(k,{})
    theory=edges(c['id']).get(k,{})
    with engine.connect() as db:
        row=db.execute('select move from picks where course=? and k=?',(c['id'],k)).fetchone()
        pin=row and row[0]
        mem={k:(l,d) for k,l,d in db.execute("select k,level,due from memory where kind='opening'")}
    options=[]
    for u in set(mine)|set(rapid)|set(strong)|set(theory)|({pin} if pin else set()):
        if not u:continue
        m=as_uci(b,u)
        after=b.copy(stack=False);after.push(m)
        target=key(after.fen())
        lineage=theory.get(u,[])
        hist=p.nodes.get((s,k if s==turn(b) else target),[])
        bad=sum(1 for g,i,mv,r in hist if r and r.get('error',r['loss']>=5) and (s!=turn(b) or mv['uci']==u))
        state=state_of(k if s==turn(b) else target,mem,bad)
        options.append(dict(uci=u,san=b.san(m),mine=mine.get(u),rapid=rapid.get(u),strong=strong.get(u),
            book=[j for j,i in lineage],name=names().get(target,[None,''])[1],state=state,errors=bad))
    v=ev.get(k)
    options.sort(key=lambda o:(o['uci']==pin,sum(o['mine'] or []),len(o['book']),sum(o['rapid'] or []),sum(o['strong'] or [])),reverse=True)
    choice=pin or next(iter(theory),None) or (v and v.get('pv') and v['pv'][0])
    return dict(fen=fen,options=options,choice=choice,pin=pin,examples=examples,turn=turn(b),
        engine=v,name=names().get(k,[None,''])[1],san=sans(c,moves),n=sum(sum(x) for x in mine.values()))

def save_pick(c,data):
    moves=data.get('moves',[]);b=resolve(c,moves);k=key(b.fen())
    check(turn(b)==c['side'],'Choose your own move to save.')
    u=data.get('move')
    with engine.connect() as db:
        if u:
            as_uci(b,u)
            db.execute('insert or replace into picks values(?,?,?)',(c['id'],k,u))
        else:db.execute('delete from picks where course=? and k=?',(c['id'],k))
    return True

def eval_position(server,b):
    fen=b.fen();k=key(fen);v=server.ev.get(k)
    if not v or v['budget']<engine.OPEN:
        v=server.examine(fen,engine.OPEN)
        with engine.connect() as db:engine.save(db,[(k,v)])
        server.ev[k]=v
    return v

def challenge(server,c,data,p):
    moves=data.get('moves',[]);b=resolve(c,moves);fen=b.fen();k=key(fen)
    check(turn(b)==c['side'] and not b.is_game_over(),'Select a position where it is your turn.')
    details=info(c,moves,p,server.ev)
    v=eval_position(server,b)
    chosen=data.get('line')
    target=details['pin']
    if chosen is not None:
        check(isinstance(chosen,int) and 0<=chosen<len(c['lines']))
        branch=c['lines'][chosen]
        check(len(branch['moves'])>len(moves) and branch['moves'][:len(moves)]==moves)
        target=branch['moves'][len(moves)]
    if not target:target=next(iter(edges(c['id']).get(k,{})),None)
    expected=target or v['pv'][0]
    answer=data.get('move','')
    if answer:as_uci(b,answer)
    side=1 if b.turn else -1
    def cost(uci):
        if uci==v['pv'][0]:return 0
        alt=v.get('alt',{})
        if not alt.get('pv') or alt['pv'][0]!=uci:
            alt=server.examine(fen,engine.OPEN,only=uci)
        return max(0,side*(v['cp']-alt['cp']))
    costs={}
    def measure(u):
        if u not in costs:costs[u]=cost(u)
        return costs[u]
    # A weak personal pin or a trap from a study must not become the recommended move.
    if chosen is None and expected!=v['pv'][0] and measure(expected)>50:
        expected=v['pv'][0]
    if data.get('hintOnly'):return {'square':expected[:2]}
    played=measure(answer) if answer else None
    match=bool(answer and answer==expected)
    acceptable=played!=None and played<=(2 if abs(v['cp'])>90000 else 35)
    # A repertoire match is distinct from a sound engine move, especially for imported traps.
    correct=match if chosen is not None else (match and played<=50) or acceptable
    rec=None
    if data.get('record',True):
        rec=scheduled('opening',k,correct and not data.get('hint'),answer,dict(course=c['id'],moves=moves,line=chosen),c['name'])
    explained=answer if correct and not match else expected
    mistakes=[(g,i,m,r) for g,i,m,r in p.nodes.get((c['side'],k),[]) if r and r.get('error',r['loss']>=5)]
    history=None
    if mistakes:
        g,i,m,r=mistakes[0]
        after=g['moves'][i+1]['fen'] if i+1<len(g['moves']) else g['final']
        refutation=server.ev.get(key(after),{}).get('san',[])
        history=dict(n=len(mistakes),move=m['san'],loss=r['loss'],reply=refutation[:3],opp=g['b' if c['side']=='w' else 'w'])
    return dict(correct=correct,match=match,acceptable=acceptable,cost=played,expected=expected,
      expectedSan=b.san(as_uci(b,expected)),why=study.idea(fen,explained),engine=v,memory=rec,
      warning=bool(match and played!=None and played>60),historical=details['n'],past=history)

def opponent(server,p,c,data):
    b=resolve(c,data.get('moves',[]))
    check(turn(b)!=c['side'],'It is your move.')
    if b.is_game_over():return {'over':True}
    k=key(b.fen());mode=data.get('mode','adaptive')
    personal,_=p.counts(c['side'],k)
    pools={'history':personal,'rapid':reference('rapid').get(k,{}),'strong':reference('strong').get(k,{})}
    if mode=='adaptive':
        weights=Counter()
        for source,factor in [('history',5),('rapid',2),('strong',1)]:
            total=sum(sum(n) for n in pools[source].values())
            for u,n in pools[source].items():
                weights[u]+=factor*sum(n)/max(1,total)
        with engine.connect() as db:
            progress={k:(lvl,due) for k,lvl,due in db.execute("select k,level,due from memory where kind='opening'")}
        for u in edges(c['id']).get(k,{}):weights[u]+=1.5
        for u in weights:
            fork=b.copy(stack=False);fork.push_uci(u)
            q=key(fork.fen())
            bad=sum(1 for g,i,m,r in p.nodes.get((c['side'],q),[]) if r and r.get('error',r['loss']>=5))
            lvl,due=progress.get(q,(0,0))
            weights[u]*=(1+min(3,bad*.6))*(2 if due and due<=time.time() else 1)/(1+.5*lvl)
        source='adaptive'
    else:
        source=next((s for s in dict.fromkeys([mode,'rapid','strong','history']) if pools.get(s)),None)
        weights={u:sum(counts) for u,counts in pools.get(source,{}).items()}
    if weights:
        u=random.choices(list(weights),weights=list(weights.values()))[0]
    else:
        source='engine'
        u=eval_position(server,b)['pv'][0]
    return dict(move=u,san=b.san(as_uci(b,u)),source=source)

def tutor(server,c,data,p):
    moves=data['moves']
    d=info(c,moves,p,server.ev);b=resolve(c,moves)
    check(not b.is_game_over())
    v=eval_position(server,b)
    side='White' if b.turn else 'Black'
    u=v['pv'][0]
    choices=dict(engine=f"Stockfish suggests {v['san'][0]} for {side}. "+study.idea(d['fen'],u),
        plan=c['plan'],calculation='Before moving, find every check and capture for both sides. Which reply would spoil your plan?',
        variation="One engine line is "+' '.join(v['san'][:6])+'.')
    if d['n']:
        most=max(d['options'],key=lambda o:sum(o['mine'] or []))
        action='you chose' if d['turn']==c['side'] else 'your opponents chose'
        choices['history']=f"In your archive, {action} {most['san']} in {sum(most['mine'])} of {d['n']} games here."
    if c['source']=='Tempo':
        largest=max(edges(c['id']).get(key(d['fen']),{}).items(),key=lambda kv:len(kv[1]),default=None)
        if largest:
            line=c['lines'][largest[1][0][0]]
            choices['lesson']=line['why']
    msg,fall=coach.select(choices,'Explain this opening for a 900 rapid player. '+str(data.get('question',''))[:250],[],['engine'])
    return dict(message=msg,fallback=fall)

MOTIFS={'fork':'Fork','pin':'Pin','skewer':'Skewer','discoveredAttack':'Discovered attack','hangingPiece':'Loose piece',
        'defensiveMove':'Defence','backRankMate':'Back-rank mate','mateIn2':'Mate in two','mateIn1':'Mate in one',
        'pawnEndgame':'Pawn ending','rookEndgame':'Rook ending'}
LESSONS={'fork':'Look for one landing square that attacks two targets. Checks buy time to collect the second target.',
'pin':'Trace the line through a defender. Would moving it expose a king or a more valuable piece?',
'skewer':'Attack the front piece along a line. What comes into reach when it moves?',
'discoveredAttack':'Look behind your own pieces. Which move uncovers a second attack?',
'hangingPiece':'Count attackers and defenders again after each capture. Which piece has no safe recapture?',
'defensiveMove':'Imagine passing. What is the strongest enemy threat, and can you stop it with tempo?',
'backRankMate':'Check the escape squares along the king’s back rank and the files leading there.',
'mateIn2':'Test every forcing check and calculate the king’s best escape before committing.',
'mateIn1':'Find a check that cannot be met by moving the king, blocking or capturing.',
'pawnEndgame':'Count tempi to promotion. Can your king stop the other pawn in time?',
'rookEndgame':'Consider active checks, cutting off the king and getting behind a passed pawn.'}

@cache
def tasks():return {a[0]:a for a in reference('tactics')}
def tactic_set(p,grades,mode='',family=''):
    with engine.connect() as db:
        past={k:(l,due) for k,l,due in db.execute("select k,level,due from memory where kind='puzzle'")}
        results=db.execute("select topic,ok from study_log where kind='puzzle' order by t desc limit 50").fetchall()
    tags=Counter(r['theme'] for g in p.recent[:30] for r in grades.get(g['id']) or [] if r.get('error',r['loss']>=5))
    weights=Counter(hangingPiece=tags['Allowing a capture']+tags['Missed capture'],defensiveMove=tags['King safety']+tags['Allowing a capture']//2,
        mateIn1=tags['Mate in one']+tags['Missed mate'],fork=tags['Candidate moves']//2,pawnEndgame=tags['Endgame technique'])
    for theme,ok in results:
        if not ok:weights[theme]+=8
    rating=min(1700,max(600,950+sum(25 if ok else -45 for _,ok in results)))
    items=[];pools=Counter();fams=Counter();now=time.time()
    for pid,fen,moves,tag,r,fam in tasks().values():
        if fam:fams[fam]+=1
        pools[tag]+=1
        if mode and mode!='due' and tag!=mode or family and family!=fam:continue
        lvl,due=past.get(pid,(0,0))
        if due>now or mode=='due' and not due:continue
        rank=1e6-due/1e6 if due else -abs(r-rating)+random.random()*110+min(70,weights[tag])
        items.append((rank,pid))
    items.sort(reverse=True)
    selected=[];used=Counter()
    for cut in (2,10):
        for score,pid in items:
            if len(selected)>=10:break
            if pid in selected:continue
            tag=tasks()[pid][3]
            if not mode and used[tag]>=cut and score<10000:continue
            selected.append(pid);used[tag]+=1
    return dict(ids=selected,rating=rating,focus=MOTIFS[weights.most_common(1)[0][0]],families=fams,counts=pools,
      total=len(tasks()),due=sum(1 for _,due in past.values() if due<=now),labels=MOTIFS,tries=len(results),correct=sum(r[1] for r in results))

def tactic(data):
    pid=data.get('id')
    check(pid in tasks(),'Puzzle not found.')
    _,fen,line,theme,rating,fam=tasks()[pid]
    b=chess.Board(fen);step=int(data.get('step',0))
    check(step>=0 and 1+2*step<len(line))
    for u in line[1:1+2*step]:b.push_uci(u)
    expected=line[1+step*2]
    if 'move' not in data:
        return dict(fen=b.fen(),last=line[step*2],rating=rating,**(dict(square=expected[:2],hint=LESSONS[theme]) if data.get('hint') else {}))
    u=data['move']
    if u:as_uci(b,u)
    original=b.copy(stack=False)
    if u:b.push_uci(u)
    correct=u==expected or bool(u and b.is_checkmate())
    solved=correct and (b.is_checkmate() or 3+step*2>=len(line))
    if correct and not solved:b.push_uci(line[step*2+2])
    rec=None
    if (not correct or solved) and data.get('record',True):
        rec=scheduled('puzzle',pid,solved and not data.get('hint'),u,{},theme)
    shown=original.san(as_uci(original,u if correct else expected))
    result=dict(correct=correct,solved=solved,fen=(b if correct else original).fen(),san=shown,
        last=b.peek().uci() if correct else line[step*2],memory=rec)
    if solved or not u:
        result.update(theme=MOTIFS[theme],why=LESSONS[theme],answer=expected,
           line=chess.Board(fen).variation_san([chess.Move.from_uci(u) for u in line[1:]]))
    return result

def attach(app,server):
    init()
    current=[None,None]
    def personal():
        with LOCK:
            if current[0]!=server.status['version']:
                current[:]=[server.status['version'],Personal(server.games,server.grades)]
            return current[1]
    @app.get('/api/academy')
    def academy():return menu(personal(),server.ev)
    @app.get('/api/course/{cid}')
    def course(cid:str):return book_detail(course_for({'course':cid}),personal(),server.ev)
    @app.get('/api/course/{cid}/pgn')
    def export(cid:str):return export_book(cid)
    @app.post('/api/open/{action}')
    def run(action:str,data:dict):
        if action=='import':return import_book(data)
        if action=='search':return lichess_link.search_studies(data.get('q',''))
        if action=='from-game':
            i=data.get('i')
            check(isinstance(i,int) and 0<=i<44)
            return from_game(server.valid(data['gid'],i),i)
        if action=='connect':return lichess_link.login(server.PORT)
        if action=='disconnect':return lichess_link.disconnect()
        c=course_for(data)
        if action=='save-line':return save_line(c,data)
        p=personal()
        if action=='node':return info(c,data.get('moves',[]),p,server.ev)
        if action=='pick':return save_pick(c,data)
        if action=='grade':return challenge(server,c,data,p)
        if action=='reply':return opponent(server,p,c,data)
        if action=='coach':return tutor(server,c,data,p)
        if action=='live':return lichess_link.live(resolve(c,data['moves']),data['pool'],data.get('refresh',False))
        raise HTTPException(404,'Unknown action')
    @app.get('/api/patterns')
    def patterns(mode:str='',family:str=''):return tactic_set(personal(),server.grades,mode,family)
    @app.post('/api/pattern')
    def pattern(data:dict):return tactic(data)
    app.add_api_route('/lichess/callback',lichess_link.callback,methods=['GET'])
