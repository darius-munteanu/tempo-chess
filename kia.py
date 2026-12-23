"""An annotated study in the same format as an imported Lichess lesson."""
import chess,chess.pgn,sys
from pathlib import Path
from library import ROOT

NAME='King’s Indian Attack'
FRENCH='e4 e6 d3 d5 Nd2 Nf6 Ngf3 c5 g3 Nc6 Bg2 Be7 O-O O-O Re1'
LINES=[
('When to attack the king', FRENCH+' b5 e5 Nd7 Nf1 a5 h4 b4 Bf4',
'White often attacks on the kingside, the half with the e, f, g and h files. Here both kings have castled short. The e5 pawn closes part of the centre and takes f6 from a defending knight. Ask whether you have time to bring another piece to the king before Black breaks through on the other wing.'),
('What if the centre opens?', 'e4 e6 d3 d5 Nd2 Nf6 Ngf3 c5 g3 Nc6 Bg2 Be7 O-O O-O Re1 dxe4 dxe4 Qc7 c3 Rd8 Qe2',
'When Black exchanges on e4, the pawn you wanted to push has disappeared. Look at the open d-file and the d2 knight before moving a wing pawn. Develop, contest the file and check which central pawn is loose.'),
('A different plan against the Sicilian','e4 c5 d3 Nc6 g3 g6 Bg2 Bg7 Nf3 d6 O-O Nf6 c3 O-O Re1 Rb8 d4',
'Here Black has a bishop guarding the king on g7 and pressure on the centre from c5. Build c3 and d4 to take space while Black spends time on the queenside. An attack on the h-file would take several moves and leave d4 to Black.')]
NOTES={
'e4':'This pawn stakes out d5 and f5 and frees the bishop. Keeping it safe will be the first job of the setup.',
'e6':'Black wants to play d5 and attack your e4 pawn. Decide now how you want to meet that challenge.',
'd3':'Support e4 with a pawn. The bishop on c1 can now come out, but the f1 bishop needs another route. That is why g3 fits.',
'd5':'Black has made contact with e4. Count defenders before you develop. Trading immediately would change the pawn structure.',
'Nd2':'From d2 the knight reinforces e4 and leaves the c-pawn free. The cost is that your c1 bishop must wait for this knight to move.',
'Nf6':'The knight attacks e4. Count the attackers again. A later e5 can make it move, but only if that pawn can survive.',
'Ngf3':'Both knights could go to f3. Move the g-knight so the other knight keeps defending e4. This also clears a square for castling.',
'c5':'Black claims d4 and can gain more space on the queenside. Watch that side while assembling your pieces.',
'g3':'Make a home for the bishop on g2. This is a fianchetto. It lets the bishop support central play from beside your king.',
'Nc6':'This knight increases the pressure on d4. Think about c3 if you later want to put a pawn there.',
'Bg2':'The bishop helps guard the king. Your own f3 knight can block its diagonal for now. When that knight moves, look again towards e4 and d5.',
'Be7':'Black is clearing the way to castle. You will soon know which wing contains the target.',
'Re1':'The rook backs the e-pawn and vacates f1. Check both ideas on the board. Can e5 gain time, and can the d2 knight reach f1?',
'b5':'Black is starting a race on the queenside. You have time for a central advance if the e5 pawn has enough defenders.',
'e5':'Attack the knight on f6 with tempo. The pawn on e5 also controls d6. The blocked e5–e6 pawns buy time to move pieces towards the king.',
'Nd7':'A king defender has left f6. Count what can join your attack now and watch for a later break with the f-pawn.',
'Nf1':'The rook moved off f1 for this knight. From f1 it can seek e3 or h2, and the bishop on c1 can finally develop.',
'a5':'Black is reinforcing b4. Estimate how many moves remain before your queenside pawns are attacked.',
'h4':'Claim space and prepare h5. A move to h5 can loosen the pawns in front of the king. First check that the centre is stable enough to afford it.',
'b4':'Black gains ground on the other wing. Check what b3 or a4 would attack before committing another piece.',
'Bf4':'The bishop reinforces e5, the pawn that buys time for your attack. Bring several pieces before looking for a sacrifice.',
'dxe4':'The pawn exchange changes the job. Look down the d-file now. Which piece could become exposed there?',
'Qc7':'Black is taking the queen off the d-file, leaving room for a rook. The e5 square is now under extra pressure.',
'c3':'The pawn covers d4 and b4. It can support a central advance or deny a black knight an active square.',
'Rd8':'The rook lines up with the knight on d2 and the queen behind it. Move the queen off this line to free the knight.',
'Qe2':'Connect the rooks and take your queen off the d-file. The knight can move without uncovering an attack on your queen.',
'g6':'Black wants a bishop of their own on g7. A kingside attack now has an extra defender to account for.',
'Bg7':'Black’s bishop looks down the long diagonal towards d4. Support your central pawn break before you play it.',
'Nf3':'Bring a piece towards d4 and e5. You also clear g1 for your king.',
'd6':'This pawn guards e5 and opens a route for the bishop on c8. Black can now consider a central pawn break.',
'Rb8':'The rook backs a possible b5 push. Before that attack gathers speed, look for play in the centre.',
'd4':'Challenge c5 with support from c3. If Black captures on d4, the c-pawn can recapture, leaving you two pawns in the centre.'}
def build():
    chapters=[]
    for j,(title,seq,plan) in enumerate(LINES):
        g=chess.pgn.Game()
        g.headers['Event']=NAME+': '+title
        g.headers['ChapterName']=NAME+': '+title if not j else title
        g.headers['Site']='Tempo'
        g.comments=[plan]
        board=chess.Board();node=g
        for token in seq.split():
            m=board.parse_san(token)
            why=NOTES.get(token)
            if token=='O-O':
                why='Tuck the king away and bring the rook to f1. Now a rook move to e1 can support e5.' if board.turn else 'The king has committed to the kingside. Check whether the centre is closed before treating it as a target.'
            if j==1 and token=='dxe4' and board.turn:why='Recapture the pawn and restore material. Both d-pawns have disappeared. The d-file now matters more than a quick h-pawn push.'
            if j==2 and token=='Re1':why='Support e4 while you prepare d4. If the centre opens, the rook will already be on the right file.'
            assert why,token
            node=node.add_variation(m,comment=why)
            board.push(m)
        chapters.append(str(g))
    return '\n\n'.join(chapters)
if __name__=='__main__':
    text=build()
    (ROOT/'assets'/'kia.pgn').write_text(text,encoding='utf8')
    if '--check' in sys.argv:
        import engine
        sf=engine.start(1)
        try:
            for j,(_,seq,_) in enumerate(LINES):
                b=chess.Board()
                for token in seq.split():
                    m=b.parse_san(token)
                    v=engine.search(sf,b.fen(),120000)
                    if v['pv'][0]!=m.uci():
                        alt=engine.search(sf,b.fen(),45000,only=m.uci())
                        loss=(v['cp']-alt['cp'])*(1 if b.turn else -1)
                        if loss>50:print(j,b.fullmove_number,token,'cost',loss,'alternative',v['san'][:3])
                    b.push(m)
        finally:sf.quit()
