"""Talk through any position. Every sentence comes from Stockfish and the board. The local
model only picks the ones that answer the question, because small models invent chess."""
import re, threading
from collections import OrderedDict
import chess, chess.engine
import coach, engine
from library import key

NODES=350000
ASKED=re.compile(r'(?<![A-Za-z0-9])(?:O-O-O|O-O|0-0-0|0-0|[KQRBNkqrn]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?)[+#]?(?![A-Za-z0-9])')
VALUE={1:1,2:3,3:3,4:5,5:9,6:0}
cache=OrderedDict()
guard=threading.Lock()
name=lambda c:'White' if c else 'Black'
at=lambda b,q:f"{chess.piece_name(b.piece_type_at(q))} on {chess.square_name(q)}"

def numbered(board,moves):
    b=board.copy(stack=False);out=[]
    for i,m in enumerate(moves):
        if b.turn:out.append(f'{b.fullmove_number}.')
        elif not i:out.append(f'{b.fullmove_number}...')
        out.append(b.san(m));b.push(m)
    return ' '.join(out)

def verdict(cp):
    if abs(cp)>90000:return f"{name(cp>0)} has a forced mate"
    n=abs(cp)/100
    if n<.4:return 'The position is about equal'
    how='slightly better' if n<1 else 'clearly better' if n<2.5 else 'winning'
    return f"{name(cp>0)} is {how} ({cp/100:+.1f})"

def analyse(sf,board,nodes,lines=1,only=None):
    args={'root_moves':[only]} if only else {}
    res=sf.analyse(board,chess.engine.Limit(nodes=nodes),multipv=lines,**args)
    return [(i['score'].white().score(mate_score=100000),i['pv'][:7]) for i in res if i.get('pv')]

def study_position(server,fen):
    """Best lines for the side to move, and what the other side would do with a free move."""
    k=key(fen)
    with guard:
        if k in cache:cache.move_to_end(k);return cache[k]
    b=chess.Board(fen)
    with server.engine_lock:
        sf=engine.start(2)
        try:
            best=analyse(sf,b,NODES,3)
            threat=[]
            if not b.is_check():
                other=b.copy(stack=False);other.push(chess.Move.null())
                other=chess.Board(other.fen())
                if other.is_valid():threat=analyse(sf,other,NODES//3,2)
        finally:sf.quit()
    with guard:
        cache[k]=(best,threat)
        if len(cache)>200:cache.popitem(last=False)
    return best,threat

def loose(b,side):
    """Pieces that can be won by simple counting, or are attacked and undefended."""
    out=[]
    for q,p in b.piece_map().items():
        if p.color!=side or p.piece_type==chess.KING:continue
        attackers=[a for a in b.attackers(not side,q)]
        if not attackers:continue
        cheapest=min(VALUE[b.piece_type_at(a)] or 10 for a in attackers)
        if not b.attackers(side,q) or cheapest<VALUE[p.piece_type]:out.append(at(b,q))
    return out

def why(b,m):
    """What a move does on the board, naming the owner of every piece."""
    san,me=b.san(m),b.turn
    foe=name(not me)+"'s "
    noun=chess.piece_name(b.piece_type_at(m.from_square))
    a=b.copy(stack=False);a.push(m)
    if a.is_checkmate():return f"{san} is checkmate."
    if b.is_castling(m):return f"{san} castles, which makes {name(me)}'s king safer and brings a rook into play."
    parts=[]
    if b.is_capture(m):
        q=m.to_square
        victim='pawn' if b.is_en_passant(m) else chess.piece_name(b.piece_type_at(q))
        parts.append(f"takes {foe}{victim} on {chess.square_name(q)}"+('' if a.attackers(not me,q) else ' for free, because nothing can recapture'))
    if a.is_check():parts.append('gives check')
    def worth(q):return VALUE[a.piece_type_at(q)]
    targets=[q for q in a.attacks(m.to_square) if a.color_at(q)==(not me) and a.piece_type_at(q)!=chess.KING
             and (worth(q)>VALUE[a.piece_type_at(m.to_square)] or not a.attackers(not me,q))]
    safe=not a.attackers(not me,m.to_square) or bool(a.attackers(me,m.to_square))
    # Two equal pieces attacking each other is an offer to trade. A piece that can simply be taken threatens nothing.
    mover=a.piece_type_at(m.to_square)
    swaps=[q for q in a.attackers(not me,m.to_square) if VALUE[a.piece_type_at(q)]==VALUE[mover]>=3 and q in a.attacks(m.to_square)]
    if swaps and safe and not b.is_capture(m):parts.append(f"offers a trade of {chess.piece_name(mover)}s" if a.piece_type_at(swaps[0])==mover else f"offers to trade the {chess.piece_name(mover)} for {foe}{chess.piece_name(a.piece_type_at(swaps[0]))}")
    targets=[q for q in targets if q not in swaps] if safe else []
    targets.sort(key=worth,reverse=True)
    if targets:
        text=' and '.join(foe+at(a,q)+('' if a.attackers(not me,q) or worth(q)>VALUE[mover] else ', which is undefended') for q in targets[:2])
        parts.append(('at the same time ' if a.is_check() else '')+'attacks '+text)
        if safe and (a.is_check() or len(targets)>1):parts.append('so it is a fork')
    if b.is_attacked_by(not me,m.from_square) and not a.is_attacked_by(not me,m.to_square) and noun!='pawn' and not parts:
        parts.append(f"moves the {noun} away from an attack")
    for q in a.attacks(m.to_square):
        if len(parts)<2 and a.color_at(q)==me and a.piece_type_at(q)!=chess.KING and b.is_attacked_by(not me,q) and not b.attackers(me,q):
            parts.append(f"defends {name(me)}'s {at(a,q)}")
    if not parts:
        centre=[chess.square_name(q) for q in a.attacks(m.to_square) if q in (chess.D4,chess.E4,chess.D5,chess.E5)]
        if noun in ('knight','bishop') and chess.square_rank(m.from_square) in (0,7):parts.append(f"develops the {noun}")
        elif noun=='pawn' and m.to_square in (chess.D4,chess.E4,chess.D5,chess.E5):parts.append('takes space in the centre')
        elif noun=='rook' and not b.pawns&chess.BB_FILES[chess.square_file(m.to_square)]:parts.append(f"puts the rook on the open {chess.FILE_NAMES[chess.square_file(m.to_square)]}-file")
        elif noun=='king' and len(b.piece_map())<14:parts.append(f"brings {name(me)}'s king closer to the action, which matters in an endgame")
        elif noun=='pawn' and not any(abs(chess.square_file(x)-chess.square_file(m.to_square))<=1 and (chess.square_rank(x)>chess.square_rank(m.to_square) if me else chess.square_rank(x)<chess.square_rank(m.to_square)) for x in b.pieces(chess.PAWN,not me)):parts.append('pushes a passed pawn closer to promotion')
        else:parts.append(f"moves the {noun} to {chess.square_name(m.to_square)}")
        if centre:parts.append('controls '+' and '.join(centre))
    return san+' '+(', '.join(parts[:-1])+(' and ' if not parts[-1].startswith('so ') else ', ')+parts[-1] if len(parts)>1 else parts[0])+'.'

def walk(b,pv,n=3):
    x=b.copy(stack=False);out=[]
    for m in pv[:n]:out.append(name(x.turn)+': '+why(x,m));x.push(m)
    return ' Then '.join(out)

def standing(b,top):
    """Who is winning and what that means for trades. The model gets this wrong unless it is told."""
    if abs(top)<250:return []
    ahead=chess.WHITE if top>0 else chess.BLACK
    up,down=name(ahead),name(not ahead)
    gap=sum(VALUE[p.piece_type]*(1 if p.color==ahead else -1) for p in b.piece_map().values())
    if gap<2:return [f"{down} is in serious trouble because of {up}'s threats, not material."]
    pieces=any(p.piece_type not in (chess.PAWN,chess.KING) and p.color!=ahead for p in b.piece_map().values())
    return [f"{down} is {gap} points of material behind"+(f", so trades help {up}. {down} should avoid swaps and set problems." if pieces else '.')]

def trade_offer(server,b,first,top):
    """What happens if the reply to the best move is simply to accept the trade."""
    m=first[0];x=b.copy(stack=False);kind=b.piece_type_at(m.from_square);x.push(m)
    if kind in (chess.PAWN,chess.KING) or b.is_capture(m):return []
    take=next((c for c in x.legal_moves if c.to_square==m.to_square and x.piece_type_at(c.from_square)==kind),None)
    if not take or not x.attackers(b.turn,m.to_square):return []
    with server.engine_lock:
        sf=engine.start(2)
        try:score,_=analyse(sf,x,NODES//3,1,take)[0]
        finally:sf.quit()
    me,other=name(b.turn),name(not b.turn)
    lost=(top-score)*(1 if x.turn else -1)
    how='and that is fine for '+other if lost<=120 else 'but that is worse for '+other
    return [f"{other} can accept the {chess.piece_name(kind)} trade with {x.san(take)}, {how}. After the trade: {verdict(score)}."]

def features(b):
    facts=[]
    total={c:sum(VALUE[p.piece_type] for p in b.piece_map().values() if p.color==c) for c in (True,False)}
    gap=total[True]-total[False]
    facts.append('Material is level.' if not gap else f"{name(gap>0)} is ahead by {abs(gap)} point{'s' if abs(gap)>1 else ''} of material.")
    for c in (True,False):
        if weak:=loose(b,c):facts.append(f"{name(c)}'s {', '.join(weak[:3])} can be attacked or won by {name(not c)} right now.")
        home=chess.BB_RANK_1 if c else chess.BB_RANK_8
        idle=[at(b,q) for q in chess.SquareSet((b.knights|b.bishops)&b.occupied_co[c]&home)]
        if idle and b.fullmove_number<20:facts.append(f"{name(c)} has undeveloped pieces: {', '.join(idle)}.")
        king=b.king(c)
        if b.has_castling_rights(c):facts.append(f"{name(c)} has not castled yet.")
        elif chess.square_file(king) in (3,4) and b.queens and b.fullmove_number<30:facts.append(f"{name(c)}'s king on {chess.square_name(king)} is stuck in the centre.")
        passed=[]
        for q in b.pieces(chess.PAWN,c):
            f,r=chess.square_file(q),chess.square_rank(q)
            if not any(abs(chess.square_file(x)-f)<=1 and (chess.square_rank(x)>r if c else chess.square_rank(x)<r) for x in b.pieces(chess.PAWN,not c)) and (r if c else 7-r)>=3:passed.append(chess.square_name(q))
        if passed:facts.append(f"{name(c)} has a passed pawn on {' and '.join(passed)}.")
    files=[chess.FILE_NAMES[f] for f in range(8) if not b.pawns&chess.BB_FILES[f]]
    if files and b.rooks:facts.append(f"Open files: {', '.join(files)}.")
    return facts

def asked_moves(b,question):
    """Legal moves named in the question, for either side to move."""
    out=[]
    for token in ASKED.findall(question):
        t=token.replace('0','O') if token[0]=='0' else token
        for s in dict.fromkeys((t,t[0].upper()+t[1:])):
            try:m=b.parse_san(s)
            except ValueError:continue
            if m not in out:out.append(m)
            break
    return out[:2]

OPENS=re.compile(r'\bopen(?:ing)?\s+(?:up\s+)?(?:this|the|my|up|it|lines|things)\b|\bpawn breaks?\b|\bbreak (?:through|open)\b',re.I)

def breaks(b,side):
    """Pawn moves that take a pawn or challenge one, which is how a position opens."""
    turn=b.copy(stack=False)
    if turn.turn!=side:
        if turn.is_check():return turn,[]
        turn.push(chess.Move.null());turn=chess.Board(turn.fen())
        if not turn.is_valid():return turn,[]
    found=[]
    enemy=turn.pieces(chess.PAWN,not side)
    for m in turn.legal_moves:
        if turn.piece_type_at(m.from_square)!=chess.PAWN or m.promotion:continue
        if turn.is_capture(m):
            if turn.is_en_passant(m) or m.to_square in enemy:found.append((m,f"{turn.san(m)} trades a pawn on {chess.square_name(m.to_square)}"))
            continue
        hit=[chess.square_name(q) for q in chess.SquareSet(chess.BB_PAWN_ATTACKS[side][m.to_square])&enemy]
        if hit:found.append((m,f"{turn.san(m)} challenges the pawn on {' and '.join(hit)}"))
    # Central files matter most.
    return turn,sorted(found,key=lambda x:abs(chess.square_file(x[0].to_square)-3.5))[:5]

def opening_up(server,b,side):
    turn,found=breaks(b,side)
    if not found:return [f"{name(side)} has no pawn move that opens the position right now, so improving the pieces comes first."]
    with server.engine_lock:
        sf=engine.start(2)
        try:
            top=analyse(sf,turn,NODES//2)[0][0]
            rated=[(*analyse(sf,turn,NODES//4,1,m)[0],text) for m,text in found]
        finally:sf.quit()
    sign=1 if side else -1
    rated.sort(key=lambda x:-x[0]*sign)
    facts=[f"A position opens when pawns are traded. These are {name(side)}'s pawn breaks{'' if b.turn==side else ' once it is their turn'}, best first."]
    for score,pv,text in rated[:3]:
        drop=(top-score)*sign
        how='It is a good moment for it' if drop<=40 else 'It is playable but not the best moment' if drop<=100 else 'It is a mistake right now'
        facts.append(f"{text}. {how}. Line: {numbered(turn,pv[:4])}.")
    if (top-rated[0][0])*sign>100:facts.insert(1,f"{name(side)} should not open the position yet. Prepare first.")
    return facts

def gather(server,fen,question,student='w'):
    b=chess.Board(fen)
    best,threat=study_position(server,fen)
    me,other=name(b.turn),name(not b.turn)
    sign=1 if b.turn else -1
    top=best[0][0]
    turn=f"It is {me}'s turn. {verdict(top)}."
    first=best[0][1]
    main=[f"The best move is {b.san(first[0])}. Step by step: {walk(b,first)} Full line: {numbered(b,first)}."]
    for score,pv in best[1:]:
        drop=(top-score)*sign
        if drop<=60:
            reason=why(b,pv[0])
            main.append(f"{me} can also play {b.san(pv[0])}."+('' if VAGUE.match(reason) else ' '+reason))
        elif drop>=200:main.append(f"Every other move for {me} is much weaker.");break
    plans=[];danger=[]
    if threat:
        free=b.copy(stack=False);free.push(chess.Move.null())
        # Compare the score with and without a free move, to tell a real threat from a normal plan.
        # A quiet move only gains from the lost turn, so it is not a threat.
        real=[pv for score,pv in threat if (top-score)*sign>=150 and (free.is_capture(pv[0]) or free.gives_check(pv[0]) or pv[0].promotion or ' attacks ' in why(free,pv[0]))]
        if real:
            danger=[f"Watch out: {other} is threatening {free.san(real[0][0])}. {why(free,real[0][0])} {me} has to deal with this now."]
            main[0]=main[0].replace(' Step by step:',f" It deals with the threat of {free.san(real[0][0])}. Step by step:",1)
            plans=[*danger]+[f"{other} also has this idea: {why(free,pv[0])}" for _,pv in threat[1:]]
        else:plans=[f"{other} has no immediate threat. {other}'s ideas for the next turn: "+' '.join(why(free,pv[0]) for _,pv in threat)]
    if len(first)>1:
        after=b.copy(stack=False);after.push(first[0])
        plans.append(f"If {me} plays {b.san(first[0])}, {other}'s best answer is {after.san(first[1])}. {why(after,first[1])}")
    asked=[]
    for m in asked_moves(b,question):
        found=next(((s,pv) for s,pv in best if pv[0]==m),None)
        if not found:
            with server.engine_lock:
                sf=engine.start(2)
                try:found=analyse(sf,b,NODES//2,1,m)[0]
                finally:sf.quit()
        score,pv=found
        drop=max(0,(top-score)*sign)
        how='as good as the best move' if drop<25 else 'playable but a little worse' if drop<80 else 'a mistake' if drop<250 else 'a serious mistake'
        asked.append(f"The student asks about {b.san(m)}. It is {how}. After it: {verdict(score)}. Step by step: {walk(b,pv)}")
    board=features(b)
    state=standing(b,top)
    if state:board=board[1:]  # It already says how much material is missing.
    offer=trade_offer(server,b,first,top)
    # Lead with what was asked. A small model answers from the top of the list.
    q=question.lower()
    side=chess.WHITE if 'white' in q and 'black' not in q else chess.BLACK if 'black' in q and 'white' not in q else None
    threats=re.search(r'threat|opponent|they want|worried|careful',q)
    if OPENS.search(q) and not asked:
        opened=opening_up(server,b,student!='b' if side is None else side)
        must,rest=[turn,*state,*opened[:2]],[*opened[2:],main[0]]
    elif asked:must,rest=[turn,*state,*asked,*(offer if best[0][1][0] in asked_moves(b,question) else [])],[main[0],*plans[:1]]
    elif side==(not b.turn) or (side is None and threats):must,rest=[turn,*state,*plans[:1]],[*plans[1:],*board,main[0],*offer]
    else:must,rest=[turn,*state,*danger,main[0],*offer],[*main[1:],*([] if danger else plans),*board]
    rest=[f for f in rest if f not in must]
    return must+rest,len(must)

VAGUE=re.compile(r'^\S+ moves the \w+ to \S+\.$')

def notes(facts):
    """Facts as short sentences for the player. The first ones answer the question best."""
    out=[]
    for f in facts:
        f=re.sub(r'Step by step: (?:White|Black): (.*?)(?: Then (?:White|Black): .*?)?(?= Full line:| It is | [A-Z][a-z]+ can |$)',r'\1',f)
        f=re.sub(r' Full line: ([^.]*(?:\.+ ?[^.]*)*)\.$',lambda m:' Line: '+re.sub(r'(?: \d+\.+)+$','',' '.join(m[1].split()[:6]))+'.',f)
        f=f.replace('The student asks about','You asked about')
        # "The best move is g6. g6 attacks" reads better as "The best move is g6. It attacks".
        f=re.sub(r'(\S+)\. (It deals with the threat of \S+\.) \1 ',r'\1. \2 It also ',f)
        f=re.sub(r'(\S+)\. \1 ',r'\1. It ',f)
        if f not in out:out.append(f)
    return out

def pick(question,found,before=''):
    """Ask the model which notes to show. None if it is missing or its reply is unusable."""
    listed='\n'.join(f'{i}. {n}' for i,n in enumerate(found,1))
    earlier=f'Earlier question: {before}\n' if before else ''
    try:reply=coach.write([dict(role='system',content='You help a chess coach choose notes. Reply with the numbers of the 1 or 2 notes that best answer the question, most useful first, separated by commas. Reply with numbers only.'),
        dict(role='user',content=f'Notes:\n{listed}\n\n{earlier}Question: {question}')],0,16)
    except Exception as e:
        print('Coach fallback',type(e).__name__,flush=True);return None
    chosen=list(dict.fromkeys(int(n)-1 for n in re.findall(r'\d+',reply) if 0<int(n)<=len(found)))[:2]
    return chosen or None

def answer(server,fen,question,history=(),student='w'):
    b=chess.Board(fen)
    if b.is_game_over():
        return dict(message='Checkmate. '+name(not b.turn)+' won.' if b.is_checkmate() else 'The game is over. This position is a draw.',fallback=False)
    facts,lead=gather(server,fen,question,student)
    found=notes(facts)
    earlier=[str(h.get('content',''))[:300] for h in history if isinstance(h,dict) and h.get('role')=='user']
    chosen=pick(question,found[lead:],earlier[-1] if earlier else '')
    # Who is winning, real threats and the move that was asked about are always worth saying.
    shown=found[:lead]+([found[lead+i] for i in sorted(chosen)] if chosen else found[lead:lead+2])
    return dict(message='\n\n'.join([' '.join(shown[:2]),*shown[2:]]) if len(shown)>3 else ' '.join(shown),fallback=chosen is None)
