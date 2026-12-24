"""Answer questions about any position. The question is matched to one thing Stockfish can
check, and every sentence comes from that check and the board. The optional local model only
helps to understand unusual wording, because small models invent chess."""
import json, math, re, threading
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

def does(b,m):
    """What a move does on the board, as "takes the pawn on d5 and attacks the queen on e7". Empty if nothing stands out."""
    me=b.turn
    foe='the '
    noun=chess.piece_name(b.piece_type_at(m.from_square))
    a=b.copy(stack=False);a.push(m)
    if a.is_checkmate():return 'is checkmate'
    if b.is_castling(m):return 'makes the king safer and brings a rook into play'
    parts=[]
    if b.is_capture(m):
        q=m.to_square
        victim='pawn' if b.is_en_passant(m) else chess.piece_name(b.piece_type_at(q))
        parts.append(f"takes {foe}{victim} on {chess.square_name(q)}"+('' if victim=='pawn' or a.attackers(not me,q) else ' for free'))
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
        text=' and '.join(foe+('' if a.attackers(not me,q) or worth(q)>VALUE[mover] else 'undefended ')+at(a,q) for q in targets[:2])
        parts.append(('at the same time ' if a.is_check() else '')+'attacks '+text)
        if safe and (a.is_check() or len(targets)>1):parts.append('so it is a fork')
    if b.is_attacked_by(not me,m.from_square) and not a.is_attacked_by(not me,m.to_square) and noun!='pawn' and not parts:
        parts.append(f"moves the {noun} to safety")
    if safe and not parts:
        # Ganging up on something that is defended too few times.
        press=[q for q in a.attacks(m.to_square) if a.color_at(q)==(not me) and a.piece_type_at(q)!=chess.KING and len(a.attackers(me,q))>max(1,len(a.attackers(not me,q)))]
        if press:parts.append(f"puts more pressure on the {at(a,max(press,key=worth))}")
    for q in a.attacks(m.to_square):
        if len(parts)<2 and a.color_at(q)==me and a.piece_type_at(q)!=chess.KING and b.is_attacked_by(not me,q) and not b.attackers(me,q):
            parts.append(f"protects the {at(a,q)}")
    if not parts:
        centre=[chess.square_name(q) for q in a.attacks(m.to_square) if q in (chess.D4,chess.E4,chess.D5,chess.E5)]
        if noun in ('knight','bishop') and chess.square_rank(m.from_square) in (0,7):parts.append(f"develops the {noun}")
        elif noun=='pawn' and m.to_square in (chess.D4,chess.E4,chess.D5,chess.E5):parts.append('takes space in the centre')
        elif noun=='rook' and not b.pawns&chess.BB_FILES[chess.square_file(m.to_square)]:parts.append(f"puts the rook on the open {chess.FILE_NAMES[chess.square_file(m.to_square)]}-file")
        elif noun=='king' and len(b.piece_map())<14:parts.append('brings the king closer to the action')
        elif noun=='pawn' and not any(abs(chess.square_file(x)-chess.square_file(m.to_square))<=1 and (chess.square_rank(x)>chess.square_rank(m.to_square) if me else chess.square_rank(x)<chess.square_rank(m.to_square)) for x in b.pieces(chess.PAWN,not me)):parts.append('pushes a passed pawn closer to promotion')
        if centre:parts.append('controls '+' and '.join(centre))
    if not parts:return ''
    return (', '.join(parts[:-1])+(' and ' if not parts[-1].startswith('so ') else ', ')+parts[-1] if len(parts)>1 else parts[0])

def why(b,m):
    text=does(b,m)
    return b.san(m)+' '+text+'.' if text else b.san(m)+'.'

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

def opening_up(server,b,side,v):
    turn,found=breaks(b,side)
    if not found:return [f"{up(v.do(side,'have'))} no pawn move that opens the position right now, so improve the pieces first."]
    with server.engine_lock:
        sf=engine.start(2)
        try:
            top=analyse(sf,turn,NODES//2)[0][0]
            rated=[(*analyse(sf,turn,NODES//4,1,m)[0],text) for m,text in found]
        finally:sf.quit()
    sign=1 if side else -1
    rated.sort(key=lambda x:-x[0]*sign)
    facts=['Positions open up when pawns get traded.']
    for score,pv,text in rated[:2]:
        drop=(top-score)*sign
        how='It is a good moment for it' if drop<=40 else 'It is playable but not the best moment' if drop<=100 else 'It is a mistake right now'
        facts.append(f"{text}. {how}.")
    if (top-rated[0][0])*sign>100:facts.insert(1,"It's better to wait and prepare first.")
    return facts


# --- Understanding the question
PIECE=dict(pawn=1,knight=2,horse=2,bishop=3,rook=4,queen=5,king=6)
NOUN=re.compile(r'\b(pawn|knight|horse|bishop|rook|queen|king)s?\b',re.I)
SQUARE=re.compile(r'(?<![a-z0-9])[a-h][1-8](?![a-z0-9])',re.I)
TAKE=re.compile(r"\b(?:takes?|taking|took|captur\w+|grabs?|grabbing|wins?|snatch\w*|eats?)\b",re.I)
WITH=re.compile(r'\bwith\s+(?:my|the|his|her|their|a)?\s*(pawn|knight|horse|bishop|rook|queen|king)\b',re.I)
FROM=re.compile(r'\b(pawn|knight|horse|bishop|rook|queen|king)\s+(?:on|at|from)\s+([a-h][1-8])\b',re.I)
GO=re.compile(r'\b(?:go|goes|going|moves?|moving|plays?|playing|put|putting|to|retreats?|brings?|push\w*|develop)\b',re.I)
CANT=re.compile(r"\b(?:can'?t|cant|cannot|can not|why not|couldn'?t|couldnt|not)\b",re.I)
MINE=re.compile(r"\bi\b|\bi(?:play|take|move|go|push|do)\b|\bmy\b|\bwe\b|\bi'?(?:d|m|ll)\b",re.I)

def wanted(question):
    """The move being asked about in plain English: (piece, from square, to square, piece taken)."""
    q=question.replace('’',"'")
    pieces=[(m.start(),PIECE[m[1].lower()]) for m in NOUN.finditer(q)]
    squares=[(m.start(),chess.parse_square(m[0].lower())) for m in SQUARE.finditer(q)]
    came={m.start():chess.parse_square(m[2].lower()) for m in FROM.finditer(q)}
    take=TAKE.search(q);tool=WITH.search(q)
    if take:
        before=[x for x in pieces if x[0]<take.start()]
        after=[x for x in pieces if x[0]>take.end() and not (tool and tool.start()<=x[0]<tool.end())]
        mover=PIECE[tool[1].lower()] if tool else before[-1][1] if before else None
        to=next((sq for at_,sq in squares if at_>take.end()),None)
        prey=after[0][1] if after else None
        if to is None and prey is None:
            if not tool:return None
            prey=-1  # Any capture with that piece.
        return mover,came.get(before[-1][0]) if before and not tool else None,to,prey
    if pieces and squares and GO.search(q):
        origin=came.get(pieces[0][0])
        to=[sq for _,sq in squares if sq!=origin]
        if to:return pieces[0][1],origin,to[-1],None

def matching(b,want):
    mover,origin,to,prey=want
    out=[]
    for m in b.legal_moves:
        if mover and b.piece_type_at(m.from_square)!=mover:continue
        if origin is not None and m.from_square!=origin:continue
        if to is not None and m.to_square!=to:continue
        if prey==-1 and not b.is_capture(m):continue
        if prey and prey>0 and (chess.PAWN if b.is_en_passant(m) else b.piece_type_at(m.to_square))!=prey:continue
        if m.promotion and m.promotion!=chess.QUEEN:continue
        out.append(m)
    return out

def tokens(question):
    """Moves written in notation, in any case. "on e3" names a square, not a move."""
    out=[]
    for m in ASKED.finditer(question):
        if re.search(r'\b(?:on|at|from|of)\s+$',question[:m.start()],re.I):continue
        t=m[0].replace('0','O') if m[0][0]=='0' else m[0]
        out.append(t)
    if not out and re.search(r'\bcastl',question,re.I):
        out=['O-O-O'] if re.search(r'queen ?side|long',question,re.I) else ['O-O','O-O-O']
    return out

def named(b,question):
    """Legal moves for the side to move that the question names."""
    want=wanted(question)
    if want:
        found=matching(b,want)
        if found:return found
    out=[]
    for t in tokens(question):
        for text in dict.fromkeys((t,t[0].upper()+t[1:])):
            try:m=b.parse_san(text)
            except ValueError:continue
            if m not in out:out.append(m)
            break
    return out[:2]

def goal(question):
    """(piece, square) for a move that turned out to be impossible."""
    want=wanted(question)
    if want and want[0] and want[2] is not None:return want[0],want[2]
    for t in tokens(question):
        if t[0]=='O':return 'castle',None
        sq=SQUARE.search(re.sub(r'^[KQRBNkqrn]?[a-h]?[1-8]?x?(?=[a-h][1-8])','',re.sub(r'(?:=?[QRBN])?[+#]?$','',t)))
        if sq:return chess.PIECE_SYMBOLS.index(t[0].lower()) if t[0] in 'KQRBNkqrn' else chess.PAWN,chess.parse_square(sq[0].lower())

# --- Speaking to the player
class Voice:
    """Says "you" for the player's side and the colour for the other."""
    def __init__(self,me):self.me=me
    def who(self,c):return 'you' if c==self.me else name(c)
    def own(self,c):return 'your' if c==self.me else name(c)+"'s"
    def do(self,c,verb):
        if verb=='are' and c==self.me:return "you're"
        return self.who(c)+' '+(verb if c==self.me else 'has' if verb=='have' else 'is' if verb=='are' else verb+'s')
    def state(self,cp,would=False):
        s=cp if self.me else -cp
        if abs(s)>90000:return 'you have a forced mate' if s>0 else f'{name(not self.me)} has a forced mate'
        n=abs(s)
        if n<40:return 'the position is about even'
        you="you'd be " if would else "you're "
        return you+(('slightly better' if n<100 else 'clearly better' if n<250 else 'winning') if s>0 else ('slightly worse' if n<100 else 'clearly worse' if n<250 else 'losing'))

def up(text):return text[:1].upper()+text[1:]
def chance(cp):return 100/(1+math.exp(-.00368208*max(-1500,min(1500,cp))))
def cost(top,score,side):return chance(top if side else -top)-chance(score if side else -score)
def which(b,m,join=', which '):
    text=does(b,m)
    return b.san(m)+(join+text if text else '')

def look(server,b,m=None,nodes=NODES//2):
    with server.engine_lock:
        sf=engine.start(2)
        try:return analyse(sf,b,nodes,1,m)[0]
        finally:sf.quit()

def threats(b,best,threat):
    """What the side not to move would do with a free move, and whether it really hurts."""
    if not threat:return None,[]
    sign=1 if b.turn else -1
    free=b.copy(stack=False);free.push(chess.Move.null())
    real=[pv[0] for score,pv in threat if (best[0][0]-score)*sign>=150 and (free.is_capture(pv[0]) or free.gives_check(pv[0]) or pv[0].promotion or 'attacks ' in does(free,pv[0]))]
    return free,real

THEIRS=re.compile(r"\b(?:opponent|enemy|they|he|she|his|her|their)\b",re.I)
def capture(server,b,question,v):
    """Answers "can he take my queen" when no such capture is there to look at."""
    want=wanted(question)
    if not want or not TAKE.search(question) or not (want[3] or 0)>0:return None
    prey=chess.piece_name(want[3])
    mine=re.search(r'\bmy\s+(?:\w+\s+)?'+NOUN.search(question[TAKE.search(question).end():])[1],question,re.I)
    q=question.lower()
    taker=not v.me if mine or THEIRS.search(q) or name(not v.me).lower() in q else v.me
    x=b
    if b.turn!=taker:
        if b.is_check():return None
        x=b.copy(stack=False);x.push(chess.Move.null())
    found=matching(x,want)
    if found:return f"Yes, {which(x,found[0])}. It's {v.own(b.turn)} turn first, though, and {v.own(b.turn)} best move is {which(b,study_position(server,b.fen())[0][0][1][0])}."
    who=f"{v.own(taker)} {chess.piece_name(want[0])}" if want[0] else v.who(taker)
    return f"No, {who} can't take {'your' if taker!=v.me else 'a'} {prey} right now."

def impossible(b,question,v):
    """Why a named move cannot be played."""
    found=goal(question)
    if not found:return None
    kind,to=found
    side=v.me
    if kind=='castle':
        if not b.has_castling_rights(side):return f"{up(v.who(side))} can't castle any more, because the king or rook has already moved."
        return "Castling isn't possible right now. The squares between king and rook must be empty, and the king can't start in, cross or land in check."
    noun=chess.piece_name(kind);where=chess.square_name(to)
    mine=list(b.pieces(kind,side))
    if not mine:return f"You don't have a {noun} left."
    x=b.copy(stack=False);x.turn=side;x.ep_square=None if side!=b.turn else b.ep_square
    text=f"No {noun} of yours can reach {where} in one move."
    pseudo=[m for m in x.pseudo_legal_moves if m.to_square==to and x.piece_type_at(m.from_square)==kind]
    if pseudo:
        if x.is_check():return f"You're in check, and moving the {noun} to {where} doesn't stop it."
        return f"The {noun} is pinned. Moving it to {where} would leave your king in check."
    if x.color_at(to)==side:text=f"Your own {chess.piece_name(x.piece_type_at(to))} is on {where}, so the {noun} can't go there."
    elif kind in (chess.BISHOP,chess.ROOK,chess.QUEEN):
        for q in mine:
            line=chess.BB_DIAG_ATTACKS[q][0] if kind==chess.BISHOP else chess.BB_RANK_ATTACKS[q][0]|chess.BB_FILE_ATTACKS[q][0] if kind==chess.ROOK else chess.BB_DIAG_ATTACKS[q][0]|chess.BB_RANK_ATTACKS[q][0]|chess.BB_FILE_ATTACKS[q][0]
            block=[c for c in chess.SquareSet(chess.between(q,to)) if x.piece_at(c)]
            if line&chess.BB_SQUARES[to] and block:text=f"The {at(x,block[0])} is in the way, so the {noun} can't get to {where}.";break
    spots=sorted({chess.square_name(m.to_square) for m in x.legal_moves if x.piece_type_at(m.from_square)==kind})
    if spots and kind!=chess.PAWN:text+=f" Your {noun}{'s' if len(mine)>1 else ''} can go to {', '.join(spots[:-1])+' or '+spots[-1] if len(spots)>1 else spots[0]}."
    return text

def about_move(server,b,m,v,question='',lead=''):
    best,_=study_position(server,b.fen())
    me=b.turn;top,first=best[0]
    score,pv=next(((s,p) for s,p in best if p[0]==m),None) or look(server,b,m)
    san=b.san(m);lost=cost(top,score,me)
    after=b.copy(stack=False);after.push(m)
    if after.is_checkmate():return lead+f"{san} is checkmate!"
    good=lost<5 or m==first[0]
    grade='the best move' if m==first[0] else 'just as good as '+b.san(first[0]) if lost<2 else 'playable' if lost<5 else 'a bit worse' if lost<10 else 'a mistake' if lost<20 else 'a blunder'
    out=[]
    if CANT.search(question):out.append(f"{'You' if me==v.me else name(me)} can, and {san} is {grade}." if good else f"{'You' if me==v.me else name(me)} can, but {san} is {grade}.")
    else:
        yes='' if not re.match(r'\s*(?:can|could|is|may)\b',question,re.I) else 'Yes, ' if good else 'You can, but ' if me==v.me else name(me)+' can, but '
        out.append(f"{yes}{san} is {grade}"+(f": it {does(b,m)}." if good and does(b,m) else '.'))
    if len(pv)>1:
        reply=pv[1];foe=not me
        piece=after.piece_type_at(m.to_square)
        taken=1 if b.is_en_passant(m) else VALUE.get(b.piece_type_at(m.to_square),0)
        back=len(pv)>2 and pv[2].to_square==m.to_square
        x=after.copy(stack=False);x.push(reply)
        if x.is_checkmate():out.append(f"{up(v.do(foe,'have'))} {after.san(reply)}, which is checkmate.")
        elif reply.to_square==m.to_square and not back and VALUE[piece]-taken>=2:
            prize=f"{v.own(me)} {chess.piece_name(piece)}"
            out.append(f"{up(v.do(foe,'play'))} {after.san(reply)} and wins {prize}".replace(' and wins',' and win' if foe==v.me else ' and wins')+(f" for {'a pawn' if taken==1 else 'a '+chess.piece_name(b.piece_type_at(m.to_square))}." if taken else '.'))
        else:out.append(f"{up(v.own(foe))} best reply is {which(after,reply)}.")
    if not good:out.append(f"Better is {which(b,first[0])}.")
    if v.state(score)!=v.state(top):out.append(up(v.state(score,True))+f" after {san}.")
    return lead+' '.join(out)

def best_plan(server,b,v,side):
    """What this side should do now, or next if it is the other side's turn."""
    best,threat=study_position(server,b.fen())
    top,first=best[0];me=b.turn
    free,real=threats(b,best,threat)
    out=[]
    if side==me:
        out.append(f"{'Play' if side==v.me else name(side)+' should play'} {b.san(first[0])}."+(f" It {does(b,first[0])}." if does(b,first[0]) else ''))
        if real:out.insert(0,f"Watch out for {which(free,real[0])}.")
        if len(first)>1:
            after=b.copy(stack=False);after.push(first[0])
            out.append(f"Then expect {which(after,first[1])}.")
        if 'offers a trade' in does(b,first[0]) and trades(b,top,v,side)and ((top>0)!=me):
            after=b.copy(stack=False);after.push(first[0])
            swap=next((m for m in after.legal_moves if m.to_square==first[0].to_square),None)
            if swap:out.append(f"{up(v.do(not me,'are'))} ahead, so {after.san(swap)} suits {'you' if not me==v.me else 'them'} too.")
        near=[pv[0] for s,pv in best[1:] if cost(top,s,me)<4]
        if near:out.append(' and '.join(b.san(m) for m in near)+(' are' if len(near)>1 else ' is')+' about as good.')
        elif len(best)>1 and cost(top,best[1][0],me)>=12:out.append('Everything else is much worse.')
    else:
        if real:out.append(f"{up(v.do(side,'are'))} threatening {which(free,real[0])}.")
        out.append(f"It's {v.own(me)} turn, and {v.own(me)} best move is {which(b,first[0])}.")
        after=b.copy(stack=False);after.push(first[0])
        if len(first)>1:out.append(f"Then {v.do(side,'play')} {which(after,first[1])}.")
        elif threat and not real:out.append(f"{up(v.who(side))} would like to play {which(free,threat[0][1][0])}.")
    return ' '.join(out+trades(b,top,v,side))

def trades(b,top,v,side):
    """Advice for lopsided positions. Swapping pieces helps whoever has more of them."""
    gap=sum(VALUE[p.piece_type]*(1 if p.color==side else -1) for p in b.piece_map().values())
    if abs(top)<250 or abs(top)>90000 or abs(gap)<2 or (top>0)!=((gap>0)==side):return []
    count=f"{abs(gap)} points"
    if gap>0:return [f"{up(v.do(side,'are'))} {count} of material ahead, so swapping pieces helps {v.who(side)}."]
    return [f"{up(v.do(side,'are'))} {count} of material behind, so keep pieces on and look for tricks." if side==v.me else f"{up(v.do(side,'are'))} {count} of material behind, so swapping pieces helps you."]

def danger(server,b,v):
    """What the opponent is threatening."""
    best,threat=study_position(server,b.fen())
    top,first=best[0];foe=not v.me
    free,real=threats(b,best,threat)
    if b.turn==v.me:
        if b.is_check():return f"You're in check. {best_plan(server,b,v,v.me)}"
        if real:
            out=[f"{name(foe)} is threatening {which(free,real[0])}."]
            if len(real)>1:out.append(f"Another threat is {which(free,real[1])}.")
            return ' '.join(out)+f" Your best answer is {which(b,first[0])}."
        return f"Nothing urgent. {name(foe)} would like to play {which(free,threat[0][1][0])}." if threat else 'Nothing urgent.'
    # The opponent is about to move, so their best move is the threat.
    out=[f"It's {name(foe)}'s turn, and the move to expect is {which(b,first[0])}."]
    if len(first)>1:
        after=b.copy(stack=False);after.push(first[0]);out.append(f"You answer with {which(after,first[1])}.")
    if real:out.append(f"You're the one with the big threat here: {which(free,real[0])}.")
    return ' '.join(out)+' '+up(v.state(top))+'.'

def balance(server,b,v):
    """Who is better, and the plainest reasons."""
    best,threat=study_position(server,b.fen())
    top=best[0][0];me=v.me;out=[up(v.state(top))+'.']
    gap=sum(VALUE[p.piece_type]*(1 if p.color==me else -1) for p in b.piece_map().values())
    out.append('Material is level.' if not gap else f"{up(v.do(me if gap>0 else not me,'are'))} {abs(gap)} point{'s' if abs(gap)>1 else ''} of material ahead.")
    free,real=threats(b,best,threat)
    if real:out.append(f"{up(v.do(not b.turn,'are'))} threatening {which(free,real[0])}.")
    for c in ((not me,me) if (top>0)==me else (me,not me)):
        king=b.king(c);home=chess.BB_RANK_1 if c else chess.BB_RANK_8
        idle=len(chess.SquareSet((b.knights|b.bishops)&b.occupied_co[c]&home))
        if b.queens and b.fullmove_number<30 and chess.square_file(king) in (3,4) and b.fullmove_number>7:out.append(f"{up(v.own(c))} king is still in the centre.")
        elif idle>=2 and b.fullmove_number>7:out.append(f"{up(v.do(c,'have'))} {idle} pieces still undeveloped.")
        if len(out)>3:break
    out.append(f"The key move is {which(b,best[0][1][0])}.")
    return ' '.join(out)

def with_piece(server,b,kind,v):
    """The best thing to do with one kind of piece."""
    noun=chess.piece_name(kind)
    if not b.pieces(kind,v.me):return f"You don't have a {noun} left."
    if b.turn!=v.me:return None
    moves=[m for m in b.legal_moves if b.piece_type_at(m.from_square)==kind]
    if not moves:return f"Your {noun} has no legal moves right now. {best_plan(server,b,v,v.me)}"
    with server.engine_lock:
        sf=engine.start(2)
        try:
            i=sf.analyse(b,chess.engine.Limit(nodes=NODES//2),root_moves=moves)
        finally:sf.quit()
    return about_move(server,b,i['pv'][0],v)

INTENTS=dict(best='what to play, a plan, ideas, or help',threat='what the opponent threatens or wants',balance='who is better, or why someone is winning or losing',open='how to open the position or use pawn breaks',move='a specific move')
def ask_model(question,b):
    """Turn unusual wording into something Stockfish can check. None without the model."""
    options='\n'.join(f'{k}: {t}' for k,t in INTENTS.items())
    try:reply=coach.write([dict(role='system',content='Sort a chess question. Reply with one word from the list. If it is about a specific move, reply "move" and the move in notation, such as "move Nxe5".\n'+options),
        dict(role='user',content=f"Legal moves: {' '.join(b.san(m) for m in b.legal_moves)}\nQuestion: {question}")],0,12)
    except Exception as e:
        print('Coach fallback',type(e).__name__,flush=True);return None,None
    word=re.match(r'\W*(\w+)\s*(\S*)',reply)
    return (word[1].lower(),word[2]) if word and word[1].lower() in INTENTS else (None,None)

def reply(server,b,question,before,v,history=()):
    """(answer, board its moves belong to)"""
    q=question.lower().replace('’',"'")
    said=re.sub(r"\b(?:instead of|rather than)\b.*",'',question,flags=re.I)
    boards=[b]
    if before and before.turn==v.me!=b.turn:boards=[before,b] if MINE.search(q) else [b,before]
    for x in boards:
        found=named(x,said)
        if not found:continue
        played=''
        if x is before:
            real=next((m for m in x.legal_moves if key(after_move(x,m))==key(b.fen())),None)
            if real and real not in found:played=f"Instead of {x.san(real)}: "
        if len(found)==2 and not wanted(said):
            scores=[look(server,x,m)[0] for m in found]
            gap=cost(*scores,x.turn)
            good,other=found if gap>=0 else found[::-1]
            if abs(gap)<3:return f"{x.san(found[0])} and {x.san(found[1])} are about equal. "+about_move(server,x,good,v),x
            return f"{x.san(good)} is better than {x.san(other)}. "+about_move(server,x,other,v),x
        if len(found)>1:found.sort(key=lambda m:look(server,x,m,NODES//6)[0],reverse=x.turn)
        return about_move(server,x,found[0],v,question,played),x
    if b.turn!=v.me and wanted(said) and not b.is_check():
        # Something the player could do if it were their turn.
        free=b.copy(stack=False);free.push(chess.Move.null())
        hope=named(free,said) if free.is_valid() else []
        if hope:
            best=study_position(server,b.fen())[0][0][1][0]
            nxt=b.copy(stack=False);nxt.push(best)
            still=named(nxt,said)
            if not still:return f"That's your idea: {which(free,hope[0])}. But it's {name(b.turn)}'s turn first, and {which(b,best)}, stops it.",b
    text=capture(server,b,said,v)
    if text:return text,b
    if goal(said):
        if b.turn!=v.me:
            # The player's move would come after the opponent's reply.
            best=study_position(server,b.fen())[0][0][1][0]
            nxt=b.copy(stack=False);nxt.push(best)
            found=named(nxt,said)
            if found:return about_move(server,nxt,found[0],v,question,f"It's {name(b.turn)}'s turn first. After {b.san(best)}: "),nxt
        text=impossible(before if before and before.turn==v.me else b,said,v)
        if text:return text,b
    colour=chess.WHITE if 'white' in q and 'black' not in q else chess.BLACK if 'black' in q and 'white' not in q else None
    foe=re.search(r"\b(?:opponent|enemy|they|he|she|them|him)\b",q)
    if OPENS.search(q):return ' '.join(opening_up(server,b,v.me if colour is None else colour,v)[:3]),b
    if re.search(r"\bthreat|\bworr|\bcareful|\bdanger|\btrap|\bscar|they want|(?:he|she|opponent) wants?\b",q) and colour in (None,not v.me):return danger(server,b,v),b
    if re.search(r"\b(?:winning|losing|lost|better|worse|ahead|behind|equal|even|evaluation|eval|score)\b",q) and not re.search(r'better move|anything better|something better',q):return balance(server,b,v),b
    kind=NOUN.search(q)
    if kind and colour is None and not foe and re.search(r'\bmy\b|\bwhere\b|\bdo with\b|\bactivate\b|\bimprove\b',q):
        text=with_piece(server,b,PIECE[kind[1].lower()],v)
        if text:return text,b
    last=next((str(h.get('content',''))[:300] for h in reversed(history) if isinstance(h,dict) and h.get('role')=='user'),'')
    if last and len(q.split())<=6 and re.search(r"\bwhy\b|\bthen\b|\bnext\b|\bafter\b|\bexplain\b|\bhow\b",q):
        # A follow-up, so carry the last line further.
        m=next(iter(named(b,last)),None)
        _,pv=look(server,b,m) if m else study_position(server,b.fen())[0][0]
        return 'It goes '+numbered(b,pv[:5])+'. '+' '.join(up(why(*step)) for step in steps(b,pv[:3]) if does(*step)),b
    if re.search(r"\bshould\b|\bbest\b|\bplan|\bidea|\bwhat (?:do|now|next|can)\b|\bhelp\b|\bhint\b|\bmove\b|\bplay\b|\bdo\b",q):
        side=colour if colour is not None else (not v.me if foe else v.me)
        return best_plan(server,b,v,side),b
    intent,move=ask_model(question,b)
    if intent=='move' and named(b,move):return about_move(server,b,named(b,move)[0],v,question),b
    if intent=='threat':return danger(server,b,v),b
    if intent=='balance':return balance(server,b,v),b
    if intent=='open' and re.search(r'open|pawn|cramp|stuck|space|room|squash|tight',q):return ' '.join(opening_up(server,b,v.me,v)[:3]),b
    return best_plan(server,b,v,v.me),b

def after_move(b,m):
    x=b.copy(stack=False);x.push(m);return x.fen()
def steps(b,pv):
    x=b.copy(stack=False)
    for m in pv:yield x.copy(stack=False),m;x.push(m)

def answer(server,fen,question,history=(),student='w',before=''):
    b=chess.Board(fen)
    if b.is_game_over():
        return dict(message='Checkmate. '+name(not b.turn)+' won.' if b.is_checkmate() else 'The game is over. This position is a draw.',fen=fen)
    text,on=reply(server,b,question,chess.Board(before) if before else None,Voice(student!='b'),history)
    return dict(message=text,fen=on.fen())
