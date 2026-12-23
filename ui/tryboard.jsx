import {AnalysisText,InlineLine} from './preview'
import React,{useState,useEffect} from 'react'
import {Chess} from 'chess.js'
import {Board} from './board'
import {api,useData,sideName} from './ui'
import {explain,Walk} from './teaching'
import {CustomLine,useReplay} from './explore'
import {caseStudy,playFrames} from './strategy'
import {RotateCcw,Lightbulb} from 'lucide-react'
const piece={p:'pawn',n:'knight',b:'bishop',q:'queen',r:'rook',k:'king'}
export function describe(m){
 if(m.san.startsWith('O-O'))return m.san.startsWith('O-O-O')?'Castle queenside':'Castle kingside'
 return piece[m.piece]+' from '+m.from+' to '+m.to+(m.captured?' takes the '+piece[m.captured]:'')
}
export function Why({fen,line,title,peek,note}){
 const f=playFrames(fen,line||[]),m=f[0],reply=f[1]
 if(!m)return null
 const known=caseStudy(fen)?.cards.find(c=>c.moves[0]===m.san)
 const why=note||known?.text||explain(fen,m.lan,reply?.lan,f.slice(1,4).map(x=>x.lan))
 const response=reply&&explain(reply.before,reply.lan,f[2]?.lan,f.slice(2,5).map(x=>x.lan))
 function word(x){
   return <InlineLine fen={fen} moves={line} start={x===m?0:1} count={1} className="wordmove">{x.san} · {describe(x)}</InlineLine>
 }
 return <div className="move-reason"><strong>{title}</strong> {word(m)}
 <p><AnalysisText text={why} fen={fen} moves={line} anchor={1}/></p>
 {reply&&<><strong>{sideName(reply.color)} can reply</strong> {word(reply)}{!known&&<p><AnalysisText text={response} fen={fen} moves={line} anchor={2}/></p>}</>}
 </div>
}
export function Consequence({fen,move,peek}){
 const m=playFrames(fen,[move])[0]
 const [state,set]=useState(null)
 useEffect(()=>{let live=true
 if(m)api('position',{fen:m.after}).then(v=>{if(live)set({move,v})}).catch(()=>{if(live)set({move,error:true})})
 return()=>{live=false}},[fen,move])
 if(!m)return null
 if(!state||state.move!==move)return <small>Checking the reply…</small>
 return <><Why fen={fen} line={[move,...state.v?.pv||[]]} title="Your move" peek={peek}/>{state.error&&<small>Stockfish couldn’t check the reply.</small>}</>
}
export function TryBoard({row,children}){
 const {data:g}=useData('game/'+row.gid)
 const original=g?.moves[row.i],fen=row.fen,side=row.side
 const replay=useReplay()
 const [move,set]=useState(''),[reveal,show]=useState(false),[busy,wait]=useState(false),[error,warn]=useState('')
 const [v,engine]=useState(null)
 const frame=replay.ghost||replay.frame
 const candidate=move&&new Chess(fen).move(move)
 const best=original?.engine?.pv||[row.best]
 const match=!!move&&(move===best[0]||candidate?.san===row.best)
 async function play(u){
  replay.close();set(u);engine(null);wait(true);warn('')
  try{engine(await api('position',{fen:new Chess(fen).move(u).after,deep:true}))}
  catch{warn('Could not check the reply. Try again.')}finally{wait(false)}
 }
 function reset(){replay.close();set('');engine(null);show(false);warn('')}
 return <div className="try-position">
 <div className="line"><b>{sideName(side)} to play</b><button className="link gold" disabled={busy} onClick={reset}><RotateCcw size={14}/>Reset</button></div>
 <Board fen={frame?.fen||candidate?.after||fen} flip={side==='b'} last={frame?.last||candidate?.lan} diagram={frame?.diagram} arrow={!frame&&!move&&reveal?original?.engine?.pv[0]:replay.best} quiz={!move&&!reveal} explore={(move||reveal)&&!busy?replay.explore:null} onMove={busy?null:frame||move?u=>replay.explore(u,frame?null:{root:fen,moves:[move]}):play}/>
 <div className="line"><span>{move?busy?'Checking the reply…':match?'You found the engine move.':'Compare the two plans.':'Move a piece or drag it to a square.'}</span>
 {!move&&!reveal&&<button className="link gold" onClick={()=>show(true)}><Lightbulb size={15}/>Show why</button>}
 {move&&<button className="link gold" disabled={busy} onClick={reset}>Try another move</button>}</div>
 {error&&<p>{error}</p>}
 <CustomLine replay={replay} ready={!!move&&!busy}/>
 {move&&v&&<><Why title="You played" fen={fen} line={[move,...v.pv]} peek={replay.peek}/><Walk fen={fen} moves={[move,...v.pv.slice(0,5)]} label="Play out your move" replay={replay}/></>}
 {(reveal||move&&!busy)&&!match&&original?.engine&&<><Why title="Stockfish suggests" fen={fen} line={best} peek={replay.peek}/><Walk replay={replay} fen={fen} moves={best.slice(0,6)} label="Play out the suggestion"/></>}
 {(reveal||move)&&children}
 </div>
}
