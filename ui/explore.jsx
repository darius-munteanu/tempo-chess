import React,{useEffect,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,MousePointer2,RotateCcw,X} from 'lucide-react'
import {api,cp,chance,sideName,Badge,Loading} from './ui'
import {playFrames} from './strategy'
import {MoveIdea} from './teaching'
import {Rail} from './board'
import {useBoardPreview} from './preview'

const DEEP=520000
const evals=new Map(),pending=new Map()
// The eval bar and the line panel often want the same position at once.
function evaluate(fen,deep){
 const key=deep+fen
 if(!pending.has(key))pending.set(key,api('position',{fen,deep}).then(v=>{evals.set(fen,v)}).finally(()=>pending.delete(key)))
 return pending.get(key)
}
// A quick answer first, then the position before the move (to judge the move),
// then a deeper pass. Moving on skips whatever has not been requested yet.
function useLive(fen,before){
 const [,refresh]=useState(0),[failed,fail]=useState(null)
 useEffect(()=>{
  if(!fen)return
  let alive=true
  fail(null)
  const timer=setTimeout(async()=>{
   for(const [at,deep] of [[fen,false],[before,false],[fen,true]]){
    if(!alive)return
    const known=evals.get(at)
    if(!at||known&&(!deep||known.budget>=DEEP))continue
    try{
     await evaluate(at,deep)
     if(alive)refresh(n=>n+1)
    }catch(e){if(alive&&!evals.has(fen))fail(e.message);return}
   }
  },90)
  return()=>{alive=false;clearTimeout(timer)}
 },[fen,before])
 return {now:evals.get(fen),prior:evals.get(before),failed}
}

export function EvalRail({fen,flip}){
 const pin=useBoardPreview()?.pin
 const {now}=useLive(pin?.fen||fen)
 const last=useRef(null)
 // Hold the previous score while the next one is calculated.
 useEffect(()=>{if(now)last.current=now.cp},[now])
 return <Rail value={now?now.cp:last.current} flip={flip}/>
}

export function useReplay(){
 const [frame,show]=useState(null)
 const [ghost,peek]=useState(null)
 const custom=frame?.custom?frame:null
 const live=useLive(custom?.fen,custom?.before)
 function close(){show(null);peek(null)}
 function open(root,moves,i,fork){
  const frames=playFrames(root,moves)
  if(i<0||i>frames.length)return
  const f=frames[i-1]
  peek(null)
  show({key:'custom',custom:true,root,moves,frames,i,fork,fen:f?.after||root,last:f?.lan,before:f?.before,seek:n=>open(root,moves,n,fork)})
 }
 // Branch from the position on the board. Without a line open, `from` says how
 // that position was reached. Practice attempts are never recorded here.
 function explore(played,from){
  const line=Array.isArray(played)?played:[played]
  const base=from||(frame&&{root:frame.root,moves:frame.moves.slice(0,frame.i)})
  if(!base||!line.length)return
  if(!from&&custom&&line.every((u,j)=>custom.moves[custom.i+j]===u))return custom.seek(custom.i+line.length)
  const n=base.moves.length
  open(base.root,[...base.moves,...line],n+line.length,!from&&custom?Math.min(custom.fork,n):n)
 }
 useEffect(()=>{
  if(!frame)return
  const key=e=>{
    if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return
    if(e.key==='Escape')close()
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();frame.seek(frame.i+(e.key==='ArrowLeft'?-1:1))}
  }
  window.addEventListener('keydown',key)
  return()=>window.removeEventListener('keydown',key)
 },[frame])
 return {frame,show,close,ghost,peek,explore,custom,live,best:custom&&!ghost?live.now?.pv?.[0]:null}
}

function verdict(m,live){
 const {now,prior}=live
 if(!m||!now||!prior?.pv?.length)return null
 if(prior.pv[0]===m.lan)return {grade:'Best'}
 const loss=(chance(prior.cp)-chance(now.cp))*(m.color==='w'?1:-1)
 return {grade:loss<2?'Excellent':loss<5?'Good':loss<10?'Inaccuracy':loss<20?'Mistake':'Blunder',better:prior.san[0]}
}
const number=(m,first)=>m.color==='w'||first?m.before.split(' ')[5]+(m.color==='w'?'.':'…'):''

export function CustomLine({replay,ready=true}){
 const {custom:c,live}=replay
 const box=useRef()
 const on=!!c
 useEffect(()=>{
  const panel=on&&innerWidth>790&&box.current?.closest('.drill-panel')
  if(panel)panel.scrollTop+=box.current.getBoundingClientRect().top-panel.getBoundingClientRect().top-14
 },[on])
 if(!c)return ready?<p className="explore-hint"><MousePointer2 size={15}/>Move any piece on the board to try your own line with Stockfish.</p>:null
 const m=c.frames[c.i-1],v=live.now,judged=verdict(m,live)
 const lines=[v,v?.alt].filter(l=>l?.pv?.length)
 const over=v&&!lines.length
 return <div className="walk selected custom-line" data-line="Your line" ref={box}>
 <div className="line walk-head"><b>Your line</b><button className="link" onClick={replay.close}>Close line <X size={14}/></button></div>
 <div className="walk-strip"><button aria-label="Start of your line" className={c.i===0?'lit':''} onClick={()=>c.seek(0)}><RotateCcw size={13}/></button>
 {c.frames.map((f,k)=><button key={k} className={(c.i===k+1?'lit':'')+(k<c.fork?' given':'')} onClick={()=>c.seek(k+1)}>{number(f,!k)&&<small>{number(f,!k)}</small>}{f.san}</button>)}</div>
 <div className="line walk-controls"><button aria-label="Previous move in your line" disabled={!c.i} onClick={()=>c.seek(c.i-1)}><ChevronLeft size={17}/>Back</button><small>{c.i} / {c.frames.length}</small><button aria-label="Next move in your line" disabled={c.i>=c.frames.length} onClick={()=>c.seek(c.i+1)}>Next <ChevronRight size={17}/></button></div>
 {judged&&<p className="line-verdict"><Badge grade={judged.grade}/><span><b>{m.san}</b> · {judged.grade}{judged.better&&<>. Stockfish preferred <b>{judged.better}</b></>}</span></p>}
 {m&&<MoveIdea fen={m.before} u={m.lan} reply={v?.pv?.[0]} line={v?.pv?.slice(0,3)}/>}
 <div className="live-lines">
 <div className="line"><b>{over?'Game over':'Best moves for '+sideName(c.fen.split(' ')[1])}</b>{v&&!over&&<small>Depth {v.depth}{v.budget<DEEP&&!live.failed?' · checking deeper…':''}</small>}</div>
 {v?<><div className="live-meter" role="img" aria-label={'White evaluation '+cp(v.cp)}><span style={{width:chance(v.cp)+'%'}}/></div>
 {lines.map((l,j)=>{
  const frames=playFrames(c.fen,l.pv.slice(0,8))
  return <div className="pv" key={j}><b>{cp(l.cp)}</b>{frames.map((f,k)=><button key={k} title={'Play '+f.san} className={k?'':'first'} onPointerEnter={e=>{if(e.pointerType==='mouse')replay.peek({fen:f.before,diagram:{arrows:[[f.lan,'#50e5bb']]}})}} onPointerLeave={()=>replay.peek(null)} onClick={()=>replay.explore(l.pv.slice(0,k+1))}>{number(f,!k)&&<small>{number(f,!k)}</small>}{f.san}</button>)}</div>
 })}
 {over&&<p>{v.cp?'Checkmate.':'This position is a draw.'}</p>}</>:live.failed?<p>{live.failed}</p>:<Loading text="Stockfish is thinking…"/>}
 </div>
 <small>Play either side on the board, or click a Stockfish move to follow it. This does not affect your score.</small>
 </div>
}
