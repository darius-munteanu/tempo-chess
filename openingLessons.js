// Teaching notes for common opening positions.
export function openingLessons(green,red,gold,blue){return [
 {fen:'rnbqkbnr/pppp1ppp/4p3/8/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq -',title:'Recognise the London setup',topic:'Opening plans',prompt:'Which square lets your knight guard both e4 and h5?',
 cards:[
 {side:'b',label:'Develop',title:'Give the knight two jobs',text:'Nf6 controls e4 in the centre and h5 on the wing. Add …d5 to restrain e4. Then …Bd6 challenges White’s active bishop while clearing the way to castle. You can play this plan even if White swaps the order of e3 and Nf3.',
 line:'Nf6 e3 d5 Nf3 Bd6 Bxd6 cxd6',arrows:[['g8f6',green],['f6e4',blue,true],['f6h5',blue,true]],marks:[['f4',gold]],
 notes:['The knight can now fight for e4 and defend h7 once you castle.','White supports d4 without blocking the bishop on f4.','Your pawn takes space and helps keep e4 under control.','The knight can jump to e5 with support from d4.','Ask the f4 bishop to retreat or exchange.','White trades the active bishop. Decide which kind of centre you want.','This recapture controls e5 and leaves the c-file half-open for a rook. You accept doubled d-pawns.']},
 {side:'w',label:'White’s idea',title:'Why put the bishop on f4 first?',text:'White wants e3 to support d4. Developing the bishop first keeps it outside the pawn chain. White can then develop the other bishop to d3, eyeing h7. Each time you think about castling, trace that diagonal.',
 line:'Ne7 Nf3 g6 e3 Bg7 c3 O-O Bd3',arrows:[['e2e3',red,true],['f1d3',red,true],['d3h7',gold,true]],marks:[['f4',gold],['h7',red]],
 notes:['A knight on e7 controls d5 but leaves h5 free.','White prepares e5 for the knight.','Your g-pawn gives White a target for h4 and h5.','White secures d4 and frees the other bishop.','Your bishop takes the long diagonal.','The pawn on c3 adds support to d4.','Your king is now on the same wing as the g6 pawn.','White can combine the bishop with an h-pawn push against g6.']}
 ]}
]}
