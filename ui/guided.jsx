import React from 'react'
import {Chess} from 'chess.js'
import {ArrowRight,ScanSearch,GraduationCap,Target} from 'lucide-react'
import {Board} from './board'
import {Dot,sideName,opp,fmtDate,useData} from './ui'
import './guided.css'

const advice={
 'Allowing a capture':'After your move, what can your opponent take?',
 'Missed capture':'Check every capture before playing a quiet move.',
 'Candidate moves':'Compare two moves and predict the strongest reply to each.',
 'King safety':'Which checks can your opponent give?',
 'Central breaks':'Look for a pawn move that challenges the centre.',
 'Missed mate':'Calculate forcing checks before taking material.',
 'Mate in one':'Check every route to your king before moving.',
 'Conversion':'When ahead, check for counterplay before trading.',
 'Endgame technique':'Count the moves to promotion for both sides.'
}
export const cue=theme=>advice[theme]||'What is the strongest reply to your intended move?'
export const dayKey=()=>new Date().toLocaleDateString('en-CA')
export function savedRun(id){
 try{return JSON.parse(localStorage.getItem('run:'+id))}catch{return null}
}
export function remember(id,value){
 try{localStorage.setItem('run:'+id,JSON.stringify(value))}catch{}
}
export function reviewSet(g){
 const mine=g.moves.filter(m=>m.i%2===Number(g.side==='b')&&m.engine?.pv?.length)
 const errors=mine.filter(m=>m.error).sort((a,b)=>b.loss-a.loss)
 const set=[]
 function add(candidates){
  const found=candidates.find(m=>set.every(p=>Math.abs(m.i-p.i)>=6&&p.fen.split(' ')[0]!==m.fen.split(' ')[0]))
  if(found)set.push(found)
 }
 add(errors)
 add(errors.filter(m=>g.recurring[m.i]?.length>1))
 add(errors.filter(m=>set.every(p=>p.theme!==m.theme)))
 while(set.length<3){const n=set.length;add(errors);if(set.length===n)break}
 if(!set.length)add(mine.sort((a,b)=>b.gap-a.gap))
 return set.map(m=>({gid:g.id,i:m.i,theme:m.theme,run:'game-'+g.id}))
}
export function Guided({g,analyse,train,practice,status}){
 const run='game-'+g.id
 const saved=savedRun(run)
 const ready=g.ready===g.moves.length
 const queue=saved?.queue||reviewSet(g)
 const idx=saved?.idx||0
 const m=g.moves[queue[idx]?.i]
 const start=move=>train(queue.map((c,j)=>({...c,firstMove:j===idx?move:null})))
 const {data:d}=useData('plan',status.version)
 const showDaily=!!(saved?.complete&&d?.plan.length)
 const daily=savedRun('daily-'+dayKey())
 const next=daily?.queue||d?.plan
 const item=next?.[daily?.idx||0]
 const fen=showDaily?item.fen:m?.fen||g.moves[0]?.fen||g.final
 const side=fen.split(' ')[1]
 const play=move=>showDaily?startDay(train,next,move):start(move)
 const label=queue.length===1?'Try 1 key move':'Try '+queue.length+' key moves'
 return <main className="studio drill review-start">
 <div className="board-wrap">
 <div className="player line"><h3><Dot side={side}/> {sideName(side)} to play</h3><span>{showDaily?'Today’s training':m?'Move '+(1+Math.floor(m.i/2)):''}</span></div>
 <Board quiz={!!(showDaily||m)} fen={fen} flip={side==='b'} onMove={ready&&(showDaily||m)?play:null}/>
 <div className="player line"><span>{showDaily?'From your games':'vs '+g[opp(g.side)]}</span><span>{!showDaily&&fmtDate(g.ts)}</span></div>
 </div>
 <section className="card drill-panel guide-panel">
 <span className="eyebrow"><Target size={17}/>{showDaily?'Today’s training':'Game review · '+g.kind}</span>
 <h1>{showDaily?'Ready for another position?':g.name}</h1>
 {ready&&(showDaily||m)?<>
 <p className="guide-question">What would you play? Picture your opponent’s best reply.</p>
 <p>{showDaily?'A mix of reviews and new decisions from your games.':'Play directly on the board. You’ll see the game move and Stockfish’s reply after you try.'}</p>
 <button className="primary full" onClick={()=>play(null)}>{showDaily?daily?.idx?'Resume training':'Start training':idx?'Resume · '+idx+' of '+queue.length:label}<ArrowRight size={17}/></button>
 </>:<p role="status">{ready?'No decisions available for this side.':'Analysing your game · '+g.ready+' of '+g.moves.length+' moves. You can browse while Stockfish finishes.'}</p>}
 <button className="secondary full" onClick={analyse}><ScanSearch size={16}/>Full analysis</button>
 {showDaily&&<button className="link gold" onClick={()=>start(null)}>{label} again</button>}
 {showDaily&&d.progress?.theme&&<p>{d.progress.theme} · {d.progress.recent.affected} of your last {d.progress.recent.n} rapid games included a blunder in this pattern.</p>}
 <button className="link" onClick={practice}><GraduationCap size={17}/>Today’s training {d?.due.length>0?'· '+d.due.length+' due':''}</button>
 </section></main>
}
export function startDay(train,plan,move=null){
 const run='daily-'+dayKey(), saved=savedRun(run)
 train((saved?.queue||plan).map((c,j)=>({...c,run,firstMove:j===(saved?.idx||0)?move:null})),'daily')
}
export function Progress({stats}){
 if(!stats?.theme)return null
 const {recent,prior,theme,tested,passed}=stats
 const block=(x,title)=><div><small>{title} {x.n} rapid games</small><h3>{x.affected} of {x.n} games</h3>
 <p>{x.hits} blunders in this pattern · {(100*x.hits/x.moves).toFixed(2)} per 100 moves</p>
 <small>{x.moves} moves · {x.blunders} total blunders</small></div>
 return <section className="card progress-report"><div><span className="eyebrow">Rapid · {theme}</span><h3>{cue(theme)}</h3></div>
 <div className="trend-grid">{block(recent,'Latest')}{prior.n>0&&block(prior,'Previous')}
 <div><small>New positions · {theme}</small><h3>{tested?passed+' / '+tested+' unaided':'No delayed tests yet'}</h3><p>First tries on different positions at least a day after first practising this pattern.</p></div></div></section>
}

const names={q:'queen',r:'rook',b:'bishop',n:'knight',p:'pawn',k:'king'}
export function consequence(m,actual){
 if(!m?.reply?.length)return null
 try{
  const before=new Chess(m.fen),after=new Chess(m.fen)
  const played=after.move(m.uci),position=after.fen(),reply=after.move(m.reply[0])
  const piece=names[reply.piece],target=names[reply.captured]
  const marks=[[played.from,'#ffcb59'],[reply.to,'#ff8379']]
  const arrows=[[reply.from+reply.to,'#ff8379']]
  let text=m.san+' lets the '+piece+' move to '+reply.to+'.'
  if(reply.captured){
   const line=before.get(played.from)&&['b','r','q'].includes(reply.piece)&&!before.attackers(reply.to,reply.color).includes(reply.from)&&played.to!==reply.to
   const defenders=before.attackers(reply.to,played.color)
   const lost=defenders.includes(played.from)&&!new Chess(position).attackers(reply.to,played.color).includes(played.to)
   const reason=reply.isEnPassant()?'The pawn can be taken en passant. ':line?'Moving from '+played.from+' opens the '+piece+'’s path. ':played.to===reply.to?'The '+names[played.piece]+' lands on an attacked square. ':lost?'The '+names[played.piece]+' no longer guards '+reply.to+'. ':''
   text=reason+'The '+piece+' on '+reply.from+' can take your '+target+' on '+reply.to+'.'
   if(lost)arrows.push([played.from+reply.to,'#ffcb59',true])
  }
  return {fen:position,text,diagram:{marks,arrows},played:m.san,reply:reply.san,actual:actual?.san}
 }catch{return null}
}
