"""Short, original repertoire lessons. The moves are teaching examples, not forced lines."""
import chess
from library import key

# Colour, title, entry, plan, then one tab-separated challenge per line.
SYLLABUS = [
('modern','b','Modern Defence','e4 g6',
 'Let White show their centre. Bring the bishop to g7, then look for a pawn break before playing another setup move.',"""
The early e5 push|d4 Bg7 e5 d6 exd6 Qxd6 Nf3 Nf6|Hit e5 immediately with the d-pawn. If White takes, count your recaptures. The queen can come out because White has spent time moving the same pawn twice.
Attack the base|d4 Bg7 e5 c5 c3 cxd4 cxd4 d6|An alternative is to attack d4, the pawn that supports e5. Watch the diagonal from g7 to d4 when the centre opens.
Two knights|Nf3 Bg7 Nc3 d6 d4 Nf6 Be2 O-O O-O c5|The d-pawn controls e5 before the knight goes to f6. Once your king is safe, use the c-pawn to challenge d4.
Knights before the break|Nf3 Bg7 Nc3 e6 d4 Ne7 e5 d6 exd6 cxd6|Pause before castling. The pawn on e5 takes space and restricts your knights. Challenge it while you have several ways to recapture.
The classical centre|d4 Bg7 Nc3 d6 Nf3 Nf6 Be2 O-O O-O c6|The knight on f6 attacks e4. With the king safe, prepare queenside space and keep an eye on the e5 advance.
The bishop comes out early|Nf3 Bg7 Bc4 d6 d4 Nf6 Nc3 O-O|The bishop looks at f7. Develop with pressure on e4 and get the king away from the centre before opening files.
A quiet setup|Nf3 Bg7 d3 d6 g3 Nf6 Bg2 O-O O-O e5|White has delayed d4. Use that time to claim e5 and leave the c-pawn flexible.
White takes more space|d4 Bg7 c4 d6 Nc3 Nf6 Nf3 O-O Be2 e5|This can transpose to the King’s Indian. If White closes with d5, look for a route for the f6 knight so you can challenge e4.
Fianchetto against you|Nf3 Bg7 g3 d6 Bg2 Nf6 d3 O-O O-O c5|Both bishops face the centre. Control d4 before White can build a broad pawn centre.
Bishop first|Bc4 Bg7 d4 d6 Nf3 Nf6 Nc3 O-O|White has several routes to the same position. Scan f7 and ask whether e4 is defended.
"""),
('italian','w','Italian Game','e4 e5',
 'Develop with a threat, protect e4 and prepare d4. Check what changed after each opposing move, especially around f2 and f7.',"""
The quiet Italian|Nf3 Nc6 Bc4 Bc5 d3 Nf6 O-O d6 c3 O-O Re1|The bishop on c4 pressures f7. Support the centre with d3 and c3, castle and add a rook to the e-file before opening the centre.
Two Knights Defence|Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O d6 c3 O-O Re1|Black attacks e4. Defend it with a developing pawn move that also frees your c1 bishop.
A fast central break|Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2|The c-pawn makes a second central pawn possible. Expect a check on b4 and meet it by developing a piece.
A passive bishop|Nf3 Nc6 Bc4 Be7 d4 exd4 Nxd4 Nf6 Nc3|Black has less pressure on the centre, so take space with d4 and develop the other knight.
Philidor Defence|Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7 Bf4|Open the d-file while Black’s bishop on f8 is still boxed in. Develop with pressure on the centre.
Petrov Defence|Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3|After the mirrored knight moves, use d4 to secure space. Develop the bishop to d3 to challenge the e4 knight.
"""),
('spanish','w','Ruy Lopez','e4 e5 Nf3 Nc6',
 'Put pressure on the defender of e5. Keep your own e4 pawn safe and prepare c3 and d4.',"""
Morphy Defence|Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3|Retreat the bishop along the a4–b3 diagonal. The rook protects e4 and c3 prepares d4.
Berlin, quiet line|Bb5 Nf6 d3 Bc5 c3 O-O O-O d6 Re1|Add support to e4 before Black can take it. Keep a future d4 break in mind.
Exchange|Bb5 a6 Bxc6 dxc6 O-O f6 d4|Black has doubled c-pawns and the bishop pair. Castle before using d4 to test the centre.
"""),
('indian','b','Indian defences','d4 Nf6',
 'Keep e4 under control. Against c4 prepare a central challenge. Against a London setup test the d4 pawn early.',"""
King’s Indian|c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5|The d6 pawn supports e5. If the centre closes, plan a pawn break on the wing where your pieces can support it.
London System|Bf4 d5 e3 c5 c3 Nc6 Nd2 Bf5|Pressure d4 with the c-pawn and knight. Get the light-squared bishop outside the pawn chain before playing e6.
A quiet queen’s pawn|e3 d5 Nf3 c5 c3 e6 Bd3 Nc6|Use the space White gives you. The c-pawn attacks d4 and the knight on c6 adds pressure.
Early knight|Nc3 d5 Bf4 c5 e3 cxd4 exd4 Bg4|Occupy d5 before White builds a two-pawn centre. Exchange on d4, then bring out the bishop with an attack on the queen.
Fianchetto|Nf3 g6 g3 Bg7 Bg2 O-O O-O d6 c4 Nbd7|Both kings are safe. Prepare e5 and calculate what happens if White captures on e5.
"""),
('scandi','w','Scandinavian Defence','e4 d5',
 'Trade the central pawns and develop with tempo on the queen. Use the lead in development to take d4 and castle.',"""
Queen to a5|exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4|After attacking the queen with Nc3, take d4. Notice the pin on the c3 knight along the a5–e1 diagonal.
Queen to d6|exd5 Qxd5 Nc3 Qd6 d4 Nf6 Nf3 c6 Bd3|Develop without chasing the queen at any cost. The bishop on d3 eyes h7.
Queen retreats|exd5 Qxd5 Nc3 Qd8 d4 Nf6 Nf3 c6 Bc4|The queen went home. Turn the extra time into active pieces and a safe king.
Black delays the capture|exd5 Nf6 d4 Nxd5 Nf3 g6 c4 Nb6 Nc3|Once the knight recaptures, c4 gains space with tempo. Finish developing before advancing again.
"""),
('caro','w','Caro-Kann Defence','e4 c6',
 'Choose a clear pawn structure. The exchange opens a diagonal for your bishop. Develop quickly and watch the attack on d4.',"""
Exchange structure|d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4|The bishop belongs on d3 before the other knight blocks it. Support d4 with c3 and watch for a bishop on g4.
Knight first|Nf3 d5 Nc3 Bg4 h3 Bxf3 Qxf3 e6 d3|Challenge the pin before committing the d-pawn. The queen recapture keeps your kingside pawns intact.
Advance structure|d4 d5 e5 Bf5 Nf3 e6 Be2 c5 O-O|You have space. Keep an eye on d4 as Black attacks the base of the pawn chain.
"""),
('sicilian','w','Sicilian Defence','e4 c5',
 'Fight for d4 and bring out the queenside knight. Look at how Black attacks e4 before choosing where the bishops belong.',"""
Open Sicilian|Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2|The knight on c3 defends e4. Develop the light bishop and prepare to castle before attacking.
Early Nc6|Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5|Black gains time against the knight but leaves d5 vulnerable. Look for a way to occupy that square.
Alapin|c3 d5 exd5 Qxd5 d4 Nf6 Nf3|Your c-pawn supports d4 but occupies the knight’s natural square. Develop the kingside first.
"""),
('french','w','French Defence','e4 e6',
 'Expect a direct challenge to e4. Choose an open centre for easy development or hold the e5–d4 chain.',"""
Exchange|d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O|Symmetry leaves time for useful development. The bishop points towards h7 and the rook can use the open e-file.
Advance|d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3|Black attacks d4 and b2. Keep the centre supported and prepare b4 when it is safe.
Tarrasch|d4 d5 Nd2 Nf6 e5 Nfd7 Bd3|Keep the c-pawn free to support d4. Gain time against the f6 knight, then develop a bishop.
"""),
('alekhine','b','Alekhine Defence','e4 Nf6',
 'Invite White’s centre forward, then attack it. Decide whether the e5 pawn can be challenged before playing another slow move.',"""
Modern variation|e5 Nd5 d4 d6 Nf3 Bg4 Be2 e6 O-O Be7|Strike at the front of the pawn chain. The pin on f3 makes the e5 pawn harder to support.
Exchange variation|e5 Nd5 d4 d6 c4 Nb6 exd6 cxd6 Nc3 g6|Retreat from the c-pawn. The c-pawn recapture opens the c-file and keeps a central pawn on d6.
Two knights|Nc3 e5 Nf3 Nc6 Bc4 Bc5 d3 d6|Recognise the Four Knights position. Both sides have developed their knights. Use the bishops to put pressure on the centre.
""")]
def builtins():
    result={}
    for cid,side,name,entry,plan,raw in SYLLABUS:
        lines=[]
        for item in raw.strip().splitlines():
            title,moves,why=item.split('|')
            b=chess.Board()
            for san in (entry+' '+moves).split():b.push_san(san)
            lines.append(dict(title=title,why=why,moves=[m.uci() for m in b.move_stack],notes={},start=9 if title=="Knights before the break" else len(entry.split())))
        result[cid]=dict(id=cid,side=side,name=name,plan=plan,fen=chess.STARTING_FEN,root=lines[0]['moves'][:len(entry.split())],lines=lines,source='Tempo')
    return result
if __name__=='__main__':
    import engine,json
    with engine.connect() as db:
        cached={k:json.loads(v) for k,v in db.execute('select k,payload from evals where budget>=?',(engine.OPEN,))}
    sf=engine.start(2)
    try:
        for c in builtins().values():
            for line in c['lines']:
                b=chess.Board()
                for i,u in enumerate(line['moves']):
                    fen=b.fen();k=key(fen)
                    if b.turn==(c['side']=='w') and i>=line['start']:
                        if k not in cached:
                            cached[k]=engine.search(sf,fen,engine.OPEN)
                            engine.save(db,[(k,cached[k])])
                        v=cached[k]
                        if v['pv'][0]!=u:
                            a=engine.search(sf,fen,engine.OPEN,only=u)
                            loss=(1 if b.turn else -1)*(v['cp']-a['cp'])
                            if loss>45:print(c['id'],line['title'],i,b.san(b.parse_uci(u)),loss,v['san'][:3],flush=True)
                    b.push_uci(u)
        print("Validated")
    finally:sf.quit()
