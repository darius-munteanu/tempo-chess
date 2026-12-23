import {AnalysisText,InlineLine} from './preview'
import {Consequence,Why} from './tryboard'
import React,{useState} from 'react'
import {ArrowLeft,ArrowRight,Lightbulb,Check,Target} from 'lucide-react'
import {Chess} from 'chess.js'
import {Board} from './board'
import {sideName,Dot} from './ui'
import {planKey,Walk} from './teaching'
import {CustomLine,useReplay} from './explore'
import {quizArrows} from './notation'

// Each puzzle starts at an exact lesson position. Both the diagram and the demonstration use the course moves.
const ideas={
 modern:[
 [0,3,'Why put the bishop on g7?',1,['It pins White’s d-pawn to the king.','It pressures d4 while leaving the central pawns flexible.','It wins the e4 pawn immediately.'],'Follow the bishop from g7 through f6 and e5 to d4. The pawn can still move, so this is pressure, not a pin. If White pushes e5, which pawn can challenge it?'],
 [0,5,'What changed when White pushed e5?',2,['The bishop now has a clear path to d4.','Black must castle before doing anything else.','White blocks the diagonal but gives Black a pawn to attack.'],'Play …d6 against the front pawn. If White takes, the bishop’s path to d4 opens. …c5 is another plan because d4 supports e5. Count the defenders before choosing.'],
 [3,9,'This setup appeared in your games. What should you calculate before castling?',0,['Whether …d6 frees the bishop before White gets h4–h5.','Whether the g7 bishop can already take b2.','Whether White’s king is trapped on the queenside.'],'e5 blocks the g7 bishop and controls f6. Castling can give White a target on g6. With …d6 you make White decide what to do with e5 immediately.'],
 [0,7,'After exd6, why is recapturing with the queen worth considering?',1,['A queen can never be chased in the opening.','It restores the pawn and keeps the c-pawn available.','It forces checkmate on h2.'],'The queen is active on d6 and the c-pawn is still free to challenge d4. The trade-off is that the queen can be chased. Compare the time cost with …cxd6.']],
 kia:[
 [0,4,'What is the point of Nd2 rather than putting this knight on c3?',2,['It attacks the king.','It opens the c1 bishop immediately.','It guards e4 and keeps the c-pawn free.'],'From d2 the knight protects e4 and leaves room for c3. There is a price. It blocks the bishop on c1 until the knight moves again.'],
 [0,14,'Both sides have castled. What two jobs does Re1 do?',0,['It supports e4–e5 and clears f1 for a knight.','It attacks the black queen and forces a trade.','It opens the h-file for the queen.'],'The rook stands behind the e-pawn. The knight can travel from d2 to f1, where it can later go to e3 or h2. You are preparing the attack before pushing the wing pawns.'],
 [0,16,'Why can White consider a kingside attack here?',1,['Black’s queenside pawns cannot move.','e5 can displace the f6 knight and make the centre harder to open.','White has already won a piece.'],'Look where the black king lives. The f6 knight shields it. After e5, Black must deal with the attack on that knight. Keep e5 defended and watch Black’s queenside pawns.'],
 [0,18,'Which knight route helps bring another piece towards the king?',2,['Nf3 to g1 and then stay there.','Nd2 to b1 to protect a3.','Nd2 to f1, with e3 or h2 in mind.'],'The rook made f1 available. This manoeuvre also uncovers the c1 bishop. Watch for a central break while you take time to regroup.'],
 [1,20,'Black’s rook faces the d2 knight. Why change the plan?',0,['The knight is in front of my queen on an open file.','The h-pawn has to advance immediately.','Black’s rook cannot move on this file.'],'With the d-pawns gone the d-file matters. Qe2 removes the queen from behind the knight and connects the rooks. The same setup calls for a different plan.'],
 [2,16,'Black has a bishop on g7 and is preparing …b5. Where can White play?',1,['Trade the g2 bishop for no reason.','Use c3 to support d4 and challenge the centre.','Start a race with h4 in every position.'],'If …cxd4, the c-pawn can recapture. A central pair on d4 and e4 can give White activity while the black rook is committed to the queenside.']],
 italian:[[0,4,'What is the bishop doing on c4?',1,['Forcing an immediate win on f7.','Watching f7 and freeing f1 so White can castle.','Protecting the e4 pawn.'],'f7 is a potential target. A bishop alone cannot win it safely. Castle and develop, then look for a central break.']],
 spanish:[[0,4,'Why put pressure on c6?',0,['Its knight helps hold e5.','The bishop wins a rook immediately.','It forces Black to castle.'],'Exchanging the knight changes Black’s pawn structure, but taking e5 after the exchange can allow counterplay against e4. Count both sides’ threats.']],
 indian:[[0,11,'Which central pawn can Black challenge with …e5?',1,['The c4 pawn.','The d4 pawn.','The e4 pawn.'],'The pawn on d6 supports e5. If d4 advances, the centre can close and give you time to consider play on a wing.']],
 scandi:[[0,4,'Why is Nc3 especially useful here?',2,['It protects the queen.','It threatens mate.','It develops while attacking the queen.'],'Black spends another move on the queen. Use that time to develop or occupy d4. Chasing the queen with pawn moves can give the time straight back.']],
 caro:[[0,4,'After exd5, which black piece can recapture while keeping the queen at home?',0,['The c6 pawn.','The f8 bishop.','The b8 knight.'],'Black’s first move prepared this recapture. The exchange opens the c-file, so check which rook can use it later.']],
 sicilian:[[0,6,'Why use a knight to recapture on d4?',2,['It prevents every check.','It blocks the bishop on c1.','It occupies the centre with a piece that can move again with a threat.'],'The knight is active, but on d4 it no longer guards all the squares it did on f3. Expect …Nf6 against e4 and be ready to defend with Nc3.']],
 french:[[1,6,'Black has attacked d4. Why support it with c3?',1,['It attacks the black king.','d4 supports your advanced pawn on e5.','It frees c3 for a knight.'],'c3 lets you recapture with a pawn on d4. Look out for …Qb6, which also puts pressure on b2.']],
 alekhine:[[0,3,'Why does the knight have to move again?',0,['The advancing e-pawn attacks f6.','The knight is pinning the king.','Black is ready to castle.'],'White has gained space. Find an active retreat, then challenge the pawn with …d6 before the centre becomes too strong.']]
}
export function IdeaTest({c,exit}){
 const [index,go]=useState(0),[choice,pick]=useState(null),[score,tally]=useState(0)
 const replay=useReplay()
 const [attempt,play]=useState('')
 const [look,point]=useState(null)
 const questions=ideas[planKey(c)]
 const [j,n,text,answer,options,why]=questions[index]
 const line=c.lines[j],moves=line.moves.slice(0,n),b=new Chess(c.fen)
 for(const u of moves)b.move(u)
 function next(){
   if(index+1>=questions.length)return exit()
   replay.close();play("");point(null);pick(null);go(index+1)
 }
 const view=replay.frame
 const expected=line.moves[n],played=attempt&&new Chess(b.fen()).move(attempt)
 function tryMove(u){
   point(null);play(u)
   if(u===expected&&choice===null){pick(answer);tally(score+1)}
 }
 return <main className="studio drill opening-drill"><div className="board-wrap">
 <div className="player line"><h3><Dot side={c.side}/>{sideName(c.side)} · {c.name}</h3><span>{index+1} / {questions.length}</span></div>
 <Board flip={c.side==='b'} quiz={choice===null} explore={choice!==null?replay.explore:null} onMove={!view&&!attempt?tryMove:choice!==null?u=>replay.explore(u,view?null:{root:b.fen(),moves:[attempt]}):null} fen={replay.ghost?.fen||view?.fen||played?.after||b.fen()} last={replay.ghost?null:view?view.last:attempt||moves.at(-1)} diagram={replay.ghost?.diagram||(look&&!view?look:null)} arrow={!attempt&&!replay.ghost&&choice!==null&&!view&&!look?line.moves[n]:replay.best}/>
 <div className="player line"><button className="link" onClick={exit}><ArrowLeft size={16}/>Back to openings</button><span>{score} correct</span></div></div>
 <section className="card drill-panel idea-test" key={index}>
 <span className="eyebrow"><Lightbulb size={16}/>Test the plan</span><h2><AnalysisText text={text} fen={b.fen()}/></h2>
 <p>Play a move directly on the board as {sideName(b.turn())}, or choose an explanation below.</p>
 {attempt&&<><h3>{attempt===expected?'You found the course move':'Another idea · compare the reply'}</h3>
 {attempt!==expected&&<Consequence fen={b.fen()} move={attempt} peek={replay.peek}/>}
 <button className="link gold" onClick={()=>{replay.close();play('')}}>Try another move</button></>}
 {(!attempt||attempt!==expected)&&options.map((label,i)=>{
  const peek=()=>point(quizArrows(b.fen(),label))
  return <button key={i} className={'idea-option '+(choice===null?'':i===answer?'yes':i===choice?'no':'')} onPointerEnter={peek} onPointerLeave={()=>point(null)} onFocus={peek} onBlur={()=>point(null)} aria-disabled={choice!==null} onClick={()=>{if(choice!==null)return;point(null);pick(i);if(i===answer)tally(score+1)}}><b>{'ABC'[i]}</b><span className="grow">{label}</span>{i===answer&&choice!==null&&<Check size={16}/>}</button>
 })}
 {choice!==null?<><CustomLine replay={replay} ready={!!attempt||!!view}/><div className="move-idea"><Lightbulb size={16}/><p><AnalysisText text={why} fen={b.fen()} moves={line.moves.slice(n,n+5)}/></p></div>
 <Why fen={b.fen()} line={line.moves.slice(n,n+5)} title="Course move" peek={replay.peek} note={line.notes?.[n+1]}/>
 <Walk replay={replay} fen={b.fen()} moves={line.moves.slice(n,n+5)} label="See it on the board" notes={line.notes} initial={n}/>
 <button className="primary" onClick={next}>{index+1<questions.length?'Next idea':'Finish · '+score+' / '+questions.length}<ArrowRight size={16}/></button></>:<button className="secondary" onClick={()=>{play('');pick(-1);point(null)}}>Show the move and why</button>}
 </section></main>
}
export function IdeaStart({c,begin}){
 if(!ideas[planKey(c)])return null
 return <button className="link gold idea-start" onClick={begin}><Target size={16}/>Test the plan <ArrowRight size={15}/></button>
}
