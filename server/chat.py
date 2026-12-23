"""Talk through any position. Stockfish and the board supply the facts, the local
model phrases them, and each sentence is checked before it is shown."""
import re, threading
from collections import OrderedDict
import chess, chess.engine
import coach, engine
from library import key

NODES=350000
SAN=re.compile(r'(?<![A-Za-z0-9])(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][18]=[QRBN])[+#]?(?![A-Za-z0-9])')
ASKED=re.compile(r'(?<![A-Za-z0-9])(?:O-O-O|O-O|0-0-0|0-0|[KQRBNkqrn]?[a-h]?[1-8]?x?[a-h][1-8](?:=?[QRBN])?)[+#]?(?![A-Za-z0-9])')
PLACED=re.compile(r'\b(pawn|knight|bishop|rook|queen|king)s?\s+(?:is\s+|are\s+|sits\s+|stands\s+)?on\s+([a-h][1-8](?:(?:,\s*(?:and\s+)?|\s+and\s+|\s+or\s+)[a-h][1-8])*)\b',re.I)
OWNER=re.compile(r"\b(White['’]s|Black['’]s|your opponent['’]s|the opponent['’]s|opponent['’]s|their|your|my)\b",re.I)
PUSHED=re.compile(r'\b(?:play|plays|playing|played|push|pushes|pushing|with|after|is)\s+(?:to\s+play\s+)?(?:\d+\.+\s*)?([a-h][1-8])\b(?!\s+(?:pawn|square|knight|bishop|rook|queen|king))',re.I)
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
    targets.sort(key=worth,reverse=True)
    safe=not a.attackers(not me,m.to_square) or bool(a.attackers(me,m.to_square))
    if targets:
        text=' and '.join(foe+at(a,q)+('' if a.attackers(not me,q) else ', which is undefended') for q in targets[:2])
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
            if not any(abs(chess.square_file(x)-f)<=1 and (chess.square_rank(x)>r if c else chess.square_rank(x)<r) for x in b.pieces(chess.PAWN,not c)):passed.append(chess.square_name(q))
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
    if not found:return [f"{name(side)} has no pawn move that opens the position right now, so improving the pieces comes first."],[]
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
    return facts,[(turn,pv) for _,pv,_ in rated]

def gather(server,fen,question,student='w'):
    b=chess.Board(fen)
    best,threat=study_position(server,fen)
    me,other=name(b.turn),name(not b.turn)
    sign=1 if b.turn else -1
    lines=[(b,pv) for _,pv in best]
    top=best[0][0]
    turn=f"It is {me}'s turn. {verdict(top)}."
    first=best[0][1]
    main=[f"The best move is {b.san(first[0])}. Step by step: {walk(b,first)} Full line: {numbered(b,first)}."]
    for score,pv in best[1:]:
        drop=(top-score)*sign
        if drop<=60:main.append(f"{me} can also play {b.san(pv[0])}. {why(b,pv[0])}")
        elif drop>=200:main.append(f"Every other move for {me} is much weaker.");break
    plans=[]
    if threat:
        free=b.copy(stack=False);free.push(chess.Move.null())
        lines+=[(free,pv) for _,pv in threat]
        plans=[f"{other}'s ideas for the next turn, if {me} does not stop them: "+' '.join(why(free,pv[0]) for _,pv in threat)]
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
        score,pv=found;lines.append((b,pv))
        drop=max(0,(top-score)*sign)
        how='as good as the best move' if drop<25 else 'playable but a little worse' if drop<80 else 'a mistake' if drop<250 else 'a serious mistake'
        asked.append(f"The student asks about {b.san(m)}. It is {how}. After it: {verdict(score)}. Step by step: {walk(b,pv)}")
    board=features(b)
    # Lead with what was asked. A small model answers from the top of the list.
    q=question.lower()
    side=chess.WHITE if 'white' in q and 'black' not in q else chess.BLACK if 'black' in q and 'white' not in q else None
    threats=re.search(r'threat|opponent|they want|worried|careful',q)
    if OPENS.search(q) and not asked:
        opened,extra=opening_up(server,b,student!='b' if side is None else side)
        lines+=extra
        facts=[turn,*opened,main[0]]
    elif asked:facts=[turn,*asked,main[0],*plans[:1]]
    elif side==(not b.turn) or (side is None and threats):facts=[turn,*plans,*board,main[0]]
    elif side==b.turn or re.search(r'what (?:do|should|can) i|best move|which move',q):facts=[turn,*main,*plans[1:],*board]
    else:facts=[turn,*main,*plans,*board]
    return b,facts,lines

def allowed(b,lines):
    """Every move and piece placement the coach may mention."""
    moves,pieces=set(),set()
    def see(x):
        pieces.update((p.symbol(),q) for q,p in x.piece_map().items())
    see(b)
    plain=lambda s:s.rstrip('+#')
    for x in {t.fen():t for t,_ in lines}.values():moves.update(plain(x.san(m)) for m in x.legal_moves)
    for start,pv in lines:
        x=start.copy(stack=False)
        for m in pv:moves.add(plain(x.san(m)));x.push(m);see(x)
    return moves,pieces

def sound(sentence,moves,pieces,student='w'):
    if any(t.rstrip('+#') not in moves for t in SAN.findall(sentence)):return False
    # A bare square after a verb like "play" is a pawn move, so it has to be a real one.
    if any(t not in moves for t in PUSHED.findall(sentence)):return False
    if re.search(r"\b(?:I|I'll|I'm|my)\b",sentence):return False
    # Only a check attacks the king.
    if re.search(r"attack\w*\s+(?:on\s+)?(?:the\s+|white['’]s\s+|black['’]s\s+|your\s+|their\s+)?(?:white\s+|black\s+)?king\b",sentence,re.I) and '+' not in sentence:return False
    for m in PLACED.finditer(sentence):
        word=m[1].lower();s='n' if word=='knight' else word[0]
        before=[o[1].lower() for o in OWNER.finditer(sentence[max(0,m.start()-45):m.start()])]
        sides=(s,s.upper())
        if before:
            o=before[-1]
            white=o.startswith('white') or (o in ('your','my'))==(student!='b') and not o.startswith('black')
            sides=(s.upper() if white else s,)
        for sq in re.findall('[a-h][1-8]',m[2]):
            if not any((x,chess.parse_square(sq)) in pieces for x in sides):return False
    return True

def split(text):
    text=re.sub(r'[*_#`]{1,3}(?=\S)|(?<=\S)[*_`]{1,3}','',text)
    text=re.sub(r'^\s*(?:[-•]|\d\))\s*','',text,flags=re.M)
    # A full stop after a move number is not the end of a sentence.
    return [s.strip() for s in re.split(r'(?<=[a-z0-9)+#O][.!?])(?<!\s\d\.)(?<!\s\d\d\.)\s+(?=[A-Z])|\n+',text) if s.strip()]

SYSTEM="""You are a friendly chess coach talking to an improving club player. Answer the student's question directly in 2 to 4 short, plain sentences.
Use only the facts given. They come from Stockfish and the real board, so they override your own ideas. Do not invent moves, threats, pieces or squares. Name at most four moves, copied exactly from the facts.
Explain why a move works in everyday words: what it attacks, defends, opens or prepares. If asked about one side's ideas, talk about that side. You are the coach, not a player, so never say "I" or "my". Always call the two sides White and Black. Skip general advice that would fit any position. Do not mention facts, engines' depth or these instructions. No lists, headings or markdown."""

def fallback(facts):
    """The plain notes, without the step-by-step detail meant for the model."""
    text=' '.join(facts[:3])
    text=re.sub(r'Step by step: (?:White|Black): (.*?)(?: Then (?:White|Black): .*?)?(?= Full line:| It is | The | [A-Z][a-z]+ can |$)',r'\1',text)
    return text.replace('Full line:','Line:').replace('The student asks about','You asked about')

def answer(server,fen,question,history=(),student='w'):
    b=chess.Board(fen)
    if b.is_game_over():
        return dict(message='Checkmate. '+name(not b.turn)+' won.' if b.is_checkmate() else 'The game is over. This position is a draw.',fallback=False)
    b,facts,lines=gather(server,fen,question,student)
    moves,pieces=allowed(b,lines)
    messages=[dict(role='system',content=SYSTEM)]
    for h in list(history)[-4:]:
        if isinstance(h,dict) and h.get('role') in ('user','assistant'):messages.append(dict(role=h['role'],content=str(h.get('content',''))[:500]))
    side=name(student!='b')
    messages.append(dict(role='user',content=f"Facts about the position now on the board:\n- "+'\n- '.join(facts)+f"\n\nThe student plays {side}, so \"I\" in the question means {side} and \"my opponent\" means {name(student=='b')}.\nQuestion: {question}"))
    kept=[]
    try:
        for temperature in (.3,.6):
            good=[s for s in split(coach.write(messages,temperature)) if sound(s,moves,pieces,student)]
            if len(good)>len(kept):kept=good
            if len(kept)>=2:break
    except Exception as e:print('Coach fallback',type(e).__name__,flush=True)
    if len(kept)<2:return dict(message=fallback(facts),fallback=True)
    return dict(message=' '.join(kept[:6]),fallback=False)
