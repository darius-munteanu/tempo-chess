"""Position-aware grades, opening reports and evidence for the coach."""
import math, time, statistics, json, chess, functools
from collections import Counter, defaultdict
from library import key
from engine import BASE,OPEN,DEEP,connect

def chance(cp):
    return 100/(1+math.exp(-0.00368208*cp))
def mean(xs):
    vals=list(xs)
    return round(statistics.fmean(vals),1) if vals else None
def win(g):
    return {g['side']=='w' and '1-0' or '0-1':1, '1/2-1/2':.5,'*':None}.get(g['result'],0)
def side(i):return 'b' if i%2 else 'w'
def title(i,san):return str(i//2+1)+('...' if i%2 else '. ')+san
def summary(g):
    d={k:v for k,v in g.items() if k not in ('pgn','moves','final')}
    return dict(**d,count=len(g['moves']),resultForMe=win(g))
def phase(i,fen):
    pos=fen.split(' ')[0].lower()
    if sum(pos.count(c)*v for c,v in zip('qrbn',[9,5,3,3]))<=22: return 'Endgame'
    return 'Opening' if i<24 else 'Middlegame'
ERRORS=('Inaccuracy','Mistake','Miss','Blunder')
def grade(i,g,v,a):
    m=g['moves'][i]
    before=chance(v['cp'])
    after=chance(a['cp'])
    exact=bool(v['pv']) and v['pv'][0]==m['uci']
    delta=(before-after)*(1 if i%2==0 else -1)
    alt=v.get('alt')
    gap=(v['cp']-alt['cp'])*(-1 if i%2 else 1) if alt else 0
    loss=0 if exact else max(0,delta)
    pct=round(max(0,103.1668*math.exp(-.04354*loss)-3.1669),1)
    p=phase(i,m['fen'])
    start=before if i%2==0 else 100-before
    if i<g['book'] and loss<5: label='Book'
    elif loss>=20:label='Blunder'
    elif loss>=10:label='Miss' if start>=68 and start-loss<=56 else 'Mistake'
    elif loss>=5:label='Inaccuracy'
    elif exact and gap>=120 and start>=39 and abs(v['cp'])<1000:
        label='Great'
        # Only flag a sacrifice if the principal variation gives up material.
        if len(v['pv'])>=2:
            b=chess.Board(m['fen'])
            x,y=[chess.Move.from_uci(u) for u in v['pv'][:2]]
            values=[0,1,3,3,5,9,0]
            cost=values[b.piece_type_at(x.from_square)]-values[b.piece_type_at(x.to_square) or 0]
            if cost>=2 and y.to_square==x.to_square and not b.is_castling(x):label='Brilliant'
    elif exact:label='Best'
    elif loss<1.5:label='Excellent'
    else:label='Good'
    return dict(i=i,grade=label,error=label in ERRORS,loss=round(loss,1),acc=pct,phase=p,prior=round(start,1),after=round(100-after if i%2 else after,1),gap=gap)
def theme(m,r,v,a):
    if a.get("san") and a["san"][0].endswith("#"):return "Mate in one"
    if abs(v['cp'])>90000 and r["prior"]>99 and r['error']:return "Missed mate"
    if abs(a['cp'])>90000 and r['after']<1:return "King safety"
    if a['san'] and 'x' in a['san'][0] and r['error']:
        return "Allowing a capture"
    if v['san'] and 'x' in v['san'][0] and r['error']:return "Missed capture"
    if v['san'] and '+' in v['san'][0]:return "Forcing checks"
    if r['phase']=='Opening':
        best=v['san'][0] if v['san'] else ''
        if best.startswith('O-O'):return 'King safety'
        if best[:1] in ['d','e','c','f']:return 'Central breaks'
        if best[:1] in ['N','B']:return 'Piece development'
        return 'Opening plans'
    if r['prior']>75: return 'Conversion'
    if r['phase']=='Endgame':return 'Endgame technique'
    return 'Candidate moves'
def idea(fen,uci):
    b=chess.Board(fen)
    mv=b.parse_uci(uci)
    san=b.san(mv)
    noun=chess.piece_name(b.piece_type_at(mv.from_square))
    if san.endswith('#'): return f"{san} is checkmate."
    if b.is_castling(mv):return f"{san} brings the king out of the centre and activates a rook."
    victim=b.piece_type_at(mv.to_square)
    if victim or b.is_en_passant(mv):
        b.push(mv)
        targets=[q for q in b.attacks(mv.to_square) if b.color_at(q)==b.turn and b.piece_type_at(q) in [4,5]]
        extra=" with check" if san.endswith("+") else ""
        if targets:
            q=max(targets,key=b.piece_type_at)
            extra+=f" and attacks the {chess.piece_name(b.piece_type_at(q))} on {chess.square_name(q)}"
        return f"{san} takes the {chess.piece_name(victim or 1)} on {chess.square_name(mv.to_square)}{extra}."
    if san.endswith('+'):return f"{san} gives check, so the opponent has to answer it."
    us=b.turn
    b.push(mv)
    targets=sorted((q for q in b.attacks(mv.to_square) if b.color_at(q)==b.turn),key=lambda q: -b.piece_type_at(q))
    if targets:
        def desc(q):return f"the {chess.piece_name(b.piece_type_at(q))} on {chess.square_name(q)}"
        return f"{san} attacks "+' and '.join(desc(x) for x in targets[:2])+"."
    if noun in ('bishop','knight') and chess.square_rank(mv.from_square) in [0,7]:
        return f"{san} develops the {noun} from its back rank."
    centre=[chess.square_name(q) for q in b.attacks(mv.to_square) if q in [chess.E4,chess.D4,chess.E5,chess.D5]]
    if centre:return f"After {san}, the {noun} covers {' and '.join(centre)}."
    return f"Compare {san} with the move you played. Look at the opponent’s strongest reply in each line."
def explain(m,r,v,a):
    if not v['pv']:return "The game has ended."
    best=idea(m['fen'],v['pv'][0])
    if r['error'] and r['phase']=='Opening' and v.get('alt',{}).get('pv'):
        # Two independent pawn levers attacking the same advanced pawn.
        board=chess.Board(m['fen'])
        choices=[v['pv'][0],v['alt']['pv'][0]]
        def lever(u):
            temp=board.copy(stack=False)
            x=temp.parse_uci(u)
            if temp.piece_type_at(x.from_square)!=chess.PAWN or temp.is_capture(x):return set()
            temp.push(x)
            return {q for q in temp.attacks(x.to_square) if temp.piece_at(q)==chess.Piece(chess.PAWN,temp.turn)}
        shared=lever(choices[0]) & lever(choices[1])
        if shared and abs(v['alt']['cp']-v['cp'])<=35:
            sq=chess.square_name(min(shared))
            return f"Challenge the pawn on {sq} before it cramps your pieces. Both {v['san'][0]} and {v['alt']['san'][0]} attack it immediately."
    if r['grade']=='Book':return "This position is in the opening book. "+idea(m['fen'],m['uci'])
    if not r['error']:return ("Stockfish’s first choice. " if m['uci']==v['pv'][0] else "A playable alternative. ")+best
    b=chess.Board(m['fen'])
    b.push_uci(m['uci'])
    reply=idea(b.fen(),a['pv'][0]) if a['pv'] else ''
    if reply.startswith("Compare") or not reply:reply=f"The critical reply is {a['san'][0]}." if a['san'] else ''
    if reply.startswith('The critical'):reply='t'+reply[1:]
    if reply.startswith('After '):reply=f"{a['san'][0]} is a strong reply."
    return f"{best} After {m['san']}, {reply}" if reply else best
def practical_threat(m,previous,r,v,a):
    """A local difficulty tag. Preserve the measured grade and training schedule."""
    if r['grade'] not in ('Good','Inaccuracy') or not v['pv'] or not a['pv']:return
    second=a.get('alt')
    if not second or not second.get('san'):return
    # Compare two replies from the defender's perspective, after the played move.
    sign=1 if r['i']%2 else -1
    gap=(chance(a['cp'])-chance(second['cp']))*sign
    if gap<6:return
    b=chess.Board(m['fen'])
    mv=b.parse_uci(m['uci'])
    if previous and 'x' in previous['san'] and b.is_capture(mv) and previous['uci'][2:4]==m['uci'][2:4]:return
    if (chess.square_rank(mv.to_square)-chess.square_rank(mv.from_square))*(1 if b.turn else -1)<0:return
    def threat(move):
        pos=b.copy(stack=False)
        us=pos.turn
        cost=[0,1,3,3,5,9,0]
        gain=cost[pos.piece_type_at(move.to_square) or 0]
        pos.push(move)
        square=move.to_square
        piece=pos.piece_type_at(square)
        high=[q for q in pos.attacks(square) if pos.color_at(q)==pos.turn and
              (pos.piece_type_at(q)==chess.KING or cost[pos.piece_type_at(q)]>=3)]
        if len(high)>1:return 'fork',high
        if piece!=chess.KING and high and pos.piece_type_at(high[0])!=chess.KING and cost[pos.piece_type_at(high[0])]>cost[piece]:
            return 'attack',high
        if cost[piece]-gain>=2 and any(x.to_square==square for x in pos.generate_legal_captures()):
            return 'offer',[square]
        if not pos.is_check():
            pos.push(chess.Move.null())
            for check in pos.generate_legal_moves(from_mask=chess.BB_SQUARES[square]):
                if not pos.gives_check(check):continue
                san=pos.san(check)
                if san.endswith('#'):return 'mate',[check.to_square]
        return None,[]
    kind,targets=threat(mv)
    if not kind or kind==threat(b.parse_uci(v['pv'][0]))[0]:return
    return dict(kind=kind,targets=[chess.square_name(q) for q in targets],
                reply=a['san'][0],other=second['san'][0],gap=round(gap,1))

def line_item(g,i,ev):
    m=g['moves'][i]
    a=ev.get(key(g['moves'][i+1]['fen'] if i+1<len(g['moves']) else g['final']))
    v=ev.get(key(m['fen']))
    if not (a and v):return None
    r=grade(i,g,v,a)
    r.update(theme=theme(m,r,v,a),engine=v,reply=a['san'][:8],nextCp=a['cp'],why=explain(m,r,v,a))
    tricky=practical_threat(m,g['moves'][i-1] if i else None,r,v,a)
    if tricky:r['tricky']=tricky
    return r
def stats(rows,elo):
    if not rows:return {}
    accuracy=mean(r['acc'] for r in rows)
    rating=round(max(100,min(3000,(elo or 1000)+(accuracy-75)*30))/25)*25
    return dict(accuracy=accuracy,estimate=rating,labels=Counter(r['grade'] for r in rows),
                phases={p:mean(r['acc'] for r in rows if r['phase']==p) for p in ['Opening','Middlegame','Endgame']},
                tactics=mean(r['acc'] for r in rows if r['gap']>100 and 15<=r['prior']<=98),
                conversion=mean(r['acc'] for r in rows if r['prior']>=75),
                fast=sum(1 for r in rows if r['error'] and r['spent'] is not None and r['spent']<4),
                lost=round(sum(r['loss'] for r in rows),1))
def report(g,ev):
    rows=[]
    for i,m in enumerate(g['moves']):
        r=line_item(g,i,ev)
        rows.append(dict(m,**(r or {'i':i,'grade':'Pending'})))
    rated=[r for r in rows if 'acc' in r]
    return dict(summary(g),moves=rows,final=g['final'],pgn=g['pgn'],
                stats={s:stats([m for m in rated if side(m['i'])==s],g[s+'r']) for s in 'wb'},
                ready=len(rated),deep=sum(r['engine']['budget']>=DEEP for r in rated))

def ref(g,i):
    return dict(gid=g['id'],i=i,opp=g['w' if g['side']=='b' else 'b'],san=g['moves'][i]['san'],
                side=g['side'],name=g['name'],ts=g['ts'],score=win(g))
def walk(gs):
    for g in gs:
        seen=set()
        for i in range(int(g['side']=='b'),len(g['moves']),2):
            m=g['moves'][i]; k=key(m['fen'])
            if k not in seen:yield g,i,m,k
            seen.add(k)

def recurring(g,games,ev):
    wanted={key(m['fen']):i for i,m in enumerate(g['moves'][:24]) if side(i)==g['side']}
    groups=defaultdict(list)
    for oth in games:
        if oth['kind']=='pgn' and oth!=g: continue
        for i in range(int(oth['side']=='b'),min(len(oth['moves']),32),2):
            k=key(oth['moves'][i]['fen'])
            if k in wanted and (not groups[k] or groups[k][-1]['gid']!=oth['id']):
                groups[k].append(ref(oth,i))
    return {wanted[k]:v for k,v in groups.items() if len(v)>1}
def grade_game(g,ev):
    f=[ev.get(key(m['fen'])) for m in g['moves']]+[ev.get(key(g['final']))]
    if not all(f):return None
    rows=[]
    for i in range(int(g['side']=='b'),len(g['moves']),2):
        m=g['moves'][i]
        r=grade(i,g,f[i],f[i+1])
        r.update(theme=theme(m,r,f[i],f[i+1]),spent=m['spent'])
        rows.append(r)
    return rows

def compact(g,rows):
    o=summary(g)
    if rows:
        o.update(acc=mean(r['acc'] for r in rows),blunders=sum(r['grade']=='Blunder' for r in rows))
    return o

def position(grp,ev,rows):
    k=grp[0][3]
    v=ev.get(k,{})
    options=defaultdict(list)
    samples=[]
    for g,i,m,_ in grp:
        r=rows.get((g['id'],i))
        item=ref(g,i)
        item['loss']=r['loss'] if r else None
        item['spent']=m['spent']
        item['error']=bool(r and r['error'])
        if m['spent']!=None and g['kind'] in ('bullet','blitz','rapid'):
            try:
                vals=g['tc'].split('+')
                budget=int(vals[0])+(40*int(vals[1]) if len(vals)>1 else 0)
                if budget>0:item['share']=100*m['spent']/budget
            except ValueError:pass
        samples.append(item)
        options[m['san']].append(item)
    rated=[s for s in samples if s['loss']!=None]
    recent=next((s for s in rated if s['error']),samples[0])
    loss=sum(s['loss'] for s in rated)
    bad=sum(s['error'] for s in rated)
    lines=[]
    for san,played in options.items():
        lines.append(dict(move=san,n=len(played),wins=sum(s['score']==1 for s in played),loss=mean(s['loss'] for s in played if s['loss']!=None)))
    times=[s['spent'] for s in samples if s['spent']!=None]
    shares=[s['share'] for s in samples if 'share' in s]
    g,i,m,_=next(p for p in grp if p[0]['id']==recent['gid'])
    return {**recent,'fen':m['fen'],'n':len(grp),'wins':sum(s['score']==1 for s in samples),'bad':bad,'rated':len(rated),
            'avg':round(loss/max(1,len(rated)),1),'rank':round(loss*(bad+1)/(bad+3),2),
             'median':round(statistics.median(times),1) if times else None,'slow':round(statistics.median(shares),2) if len(shares)>=2 else None,
            'history':sorted(lines,key=lambda x:-x['n']),'examples':samples,
            'best':v['san'][0] if v.get('san') else None,'lead':[m['san'] for m in g['moves'][:i]]}

def varied(examples):
    # Prefer costly decisions from different games and distinct boards.
    seen=set(); games=set(); first=[]; extra=[]
    for row in sorted(examples,key=lambda x:-x['loss']):
        if row['position'] in seen:continue
        seen.add(row['position'])
        (extra if row['gid'] in games else first).append(row)
        games.add(row['gid'])
        if len(first)==10:break
    return (first+extra)[:10]

def insight(gs,grades,ev):
    rows={}; total=[]; groups=defaultdict(list); themes=defaultdict(list); names=defaultdict(list)
    for g in gs:
        gr=grades.get(g['id'])
        if gr is not None:
            total.append(gr)
            for r in gr:
                i=r['i']
                rows[g['id'],i]=r
                if r['error']:themes[r['theme']].append({**ref(g,i),'position':key(g['moves'][i]['fen']),'loss':r['loss'],'phase':r['phase']})
        names[(g['side'],g['name'].split(':')[0])].append(g)
    for g,i,m,k in walk(gs):
        if i>=3 and i<24:groups[k].append((g,i,m,k))
    shared=[position(v,ev,rows) for v in groups.values() if len(v)>1]
    shared.sort(key=lambda s:(-s['rank'],-s['n']))
    problems=sorted([dict(theme=t,n=len(v),impact=round(sum(a['loss'] for a in v)),examples=v[:24],drill=varied(v)) for t,v in themes.items()],key=lambda a:-a['impact'])
    families=[]
    for (s,name),games in names.items():
        rated=[r for g in games for r in (grades.get(g['id']) or []) if r['phase']=='Opening']
        families.append(dict(name=name,side=s,n=len(games),wins=sum(win(g)==1 for g in games),
          accu=mean(r['acc'] for r in rated),bad=sum(r['error'] for r in rated),gid=games[0]['id']))
    families.sort(key=lambda a:-a['n'])
    def breakdown(seq):
        rr=[r for group in seq for r in group]
        return dict(n=len(seq),accuracy=mean(r['acc'] for r in rr),
          blunders=mean(sum(r['loss']>=20 for r in gr) for gr in seq),
          opening=mean(r['acc'] for r in rr if r['phase']=='Opening'),
          fast=sum(1 for r in rr if r['error'] and r['spent']!=None and r['spent']<4),
          errors=sum(1 for r in rr if r['error']),
          tactics=mean(r['acc'] for r in rr if r['gap']>=100 and 15<=r['prior']<=98),
          conversion=mean(r['acc'] for r in rr if r['prior']>=75),
          middle=mean(r['acc'] for r in rr if r['phase']=='Middlegame'),
          end=mean(r['acc'] for r in rr if r['phase']=='Endgame'))
    return dict(n=len(gs),overall=breakdown(total),recent=breakdown(total[:30]),prior=breakdown(total[30:60]),
                families=families,shared=shared,problems=problems,wins=sum(win(g)==1 for g in gs))
