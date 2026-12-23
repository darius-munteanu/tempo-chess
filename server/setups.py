"""Repeated shapes survive different move orders and transpositions."""
from collections import Counter
from functools import lru_cache
from library import key
from study import ref

# Pieces in the first group are Black. Every label describes observable features.
SHAPES = {
 'hpush': ('The h-pawn against your king', 'White has h4 or h5 against your g6 pawn, g7 bishop and king on g8.',
    'Find the route to your king. If the h-pawn captures on g6, which pawn can take back? Trace the h-file from White’s rook. Compare blocking the pawn, challenging a supporting piece and opening the centre.'),
 'london': ('London setup', 'White has a pawn on d4 and a bishop on f4 by move 8.',
    'White got the bishop out before closing the diagonal with e3. Look for …Nf6 to cover e4 and h5. Compare …c5 against d4 and …Bd6 to question the bishop. Check which idea is legal and timely here.'),
 'bishops': ('Two bishops pointing kingside', 'White has d4 and bishops on d3 and f4 by move 12.',
    'Trace d3–h7 for a possible sacrifice and f4–c7 for pressure on the other wing. Which squares are blocked? Can you trade one bishop or attack d4 before White brings up the queen?'),
 'wedge': ('The e5 wedge', 'White has a pawn on e5 against your bishop on g7.',
    'That pawn takes f6 away from your knight. Count its defenders, then compare …d6 against e5 and …c5 against a supporting d4 pawn. Look for a check before opening lines.'),
 'queen': ('Queen on the h-file', 'White’s queen is on the h-file near your king on g8.',
    'Start with White’s checks. Trace the queen’s path to h7 or h8 and look for a second attacker. Try a trade or a move that covers the entry square.'),
 'italian': ('Pressure on f7', 'Your bishop is on c4 and Black still has the f7 pawn.',
    'Trace c4–d5–e6–f7. A pawn can block this diagonal. If it is clear, count the defenders and name the follow-up before giving up a bishop with check.'),
 'kia': ('Your kingside fianchetto', 'You have Kg1, Bg2 and pawns on g3 and e4.',
    'Compare a central break with a kingside attack. If e5 chases a knight, where can it land? If the d-file opens, check for threats to your queen before moving flank pawns.'),
 'pin': ('Bishop facing your knight', 'Black has a bishop on g4 facing your knight on f3.',
    'Trace g4–f3–e2–d1. What sits behind the knight? If the queen is exposed, look for a way to break the pin before counting the knight as a defender.'),
 'double': ('Opposing pawn centres', 'You have White pawns on e4 and d4 against a black pawn on d5.',
    'Look at what changes after exchanging on d5, advancing e5 or defending e4. Can you gain time against a piece, and which file would open for a rook?'),
}

@lru_cache(maxsize=32000)
def shapes(placement,black):
    board=''.join('.'*int(c) if c.isdigit() else c for c in placement.replace('/',''))
    def at(s):return board[(8-int(s[1]))*8+ord(s[0])-97]
    tags=[]
    if black:
        if at('g8')=='k':
            if at('g6')=='p' and at('g7')=='b' and 'P' in (at('h4'),at('h5')):tags.append('hpush')
            if any(at('h'+n)=='Q' for n in '234567'):tags.append('queen')
        if at('d4')=='P' and at('f4')=='B':
            tags.append('london')
            if at('d3')=='B':tags.append('bishops')
        if at('g7')=='b' and at('e5')=='P':tags.append('wedge')
    else:
        if at('c4')=='B' and at('f7')=='p':tags.append('italian')
        if at('g1')=='K' and at('g2')=='B' and at('g3')=='P' and at('e4')=='P':tags.append('kia')
        if at('f3')=='N' and at('g4')=='b':tags.append('pin')
        if at('e4')=='P' and at('d4')=='P' and at('d5')=='p':tags.append('double')
    return tuple(tags)

def matches(g):
    black=g['side']=='b'
    seen={}
    for i in range(int(black),min(46,len(g['moves'])),2):
        for tag in shapes(g['moves'][i]['fen'].split(' ',1)[0],black):
            if tag=='london' and i>=16 or tag=='bishops' and i>=24:continue
            seen.setdefault(tag,i)
    return seen

def pauses(g):
    return [i for i in range(int(g['side']=='b'),len(g['moves']),2)
            if g['kind'] in ('rapid','blitz','bullet') and (g['moves'][i]['spent'] or 0)>=30]

def highlights(g,gs):
    found=matches(g)
    counts=Counter()
    if found:
        for other in gs:
            if other['side']==g['side'] and other['kind']!='pgn':counts.update(matches(other).keys())
    return [dict(tag=t,i=i,title=SHAPES[t][0],count=counts[t]) for t,i in found.items() if counts[t]>=2]

def report(gs,grades,ev):
    groups={t:dict(tag=t,title=x[0],cue=x[1],plan=x[2],rows=[]) for t,x in SHAPES.items()}
    slow=[]
    for g in gs:
        rated={m['i']:m for m in (grades.get(g['id']) or [])}
        def row(i):
            m=g['moves'][i]; r=rated.get(i,{})
            pv=ev.get(key(m['fen']),{}).get('san')
            return dict(**ref(g,i),spent=m['spent'],error=r.get('error',False),grade=r.get('grade','Pending'),loss=r.get('loss'),
                        fen=m['fen'],best=pv[0] if pv else '',prev=g['moves'][i-1]['san'] if i else '')
        for tag,i in matches(g).items():groups[tag]['rows'].append(row(i))
        slow.extend(row(i) for i in pauses(g))
    return dict(groups=[group for group in groups.values() if len(group['rows'])>=2],pauses=slow)
