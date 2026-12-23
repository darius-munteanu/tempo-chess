import {AnalysisText,InlineLine} from './preview'
import React,{useEffect,useState} from 'react'
import {Chess} from 'chess.js'
import {ArrowLeft,ArrowRight,ArrowUpRight,Check,Clock3,Eye,Lightbulb,Target,Swords,Timer,Focus,RotateCcw,GraduationCap,Sparkles,ShieldCheck} from 'lucide-react'
import {api,useData,Loading,Dot,sideName} from './ui'
import {Board} from './board'
import {Walk} from './teaching'
import {CustomLine,useReplay} from './explore'

function Puzzle({id,index,total,exit,next,toast}){
 const replay=useReplay(),view=replay.frame
 const [node,set]=useState(null),[tip,show]=useState(null),[busy,wait]=useState(false)
 const [feedback,tell]=useState(null),[failed,fail]=useState(false),[step,advance]=useState(0),[err,error]=useState('')
 useEffect(()=>{let alive=true
  api('pattern',{id}).then(pos=>{if(alive)set({...pos,origin:pos.fen})}).catch(e=>error(e.message))
  return ()=>{alive=false}
 },[id])
 if(!node)return <Loading err={err} text="Setting up position…"/>
 const side=new Chess(node.fen).turn()
 const solved=feedback?.solved||!!feedback?.answer
 async function play(move){
  if(solved||busy)return
  wait(true)
  try{
   const r=await api('pattern',{id,step,move,hint:!!tip,record:!failed})
   if(!r.correct){fail(true);tell(r)}
   if(r.solved)tell(r)
   if(r.correct&&!r.solved){set({...node,fen:r.fen,last:r.last});advance(i=>i+1);tell(null);if(tip)show({})}
  }catch(e){toast(e.message)}finally{wait(false)}
 }
 async function hint(){
  wait(true)
  try{show(await api('pattern',{id,step,hint:true}))}
  catch(e){toast(e.message)}finally{wait(false)}
 }
 const clean=feedback?.solved&&!failed&&!tip
 const solution=feedback?.line?.split(/\s+/).filter(s=>s&&!/^\d+\./.test(s))||[]
 if(feedback?.solved&&feedback.san.endsWith('#'))solution.splice(step*2,solution.length,feedback.san)
 return <main className="studio drill opening-drill">
 <div className="board-wrap">
 <div className="player line"><h3><Dot side={side}/>{replay.custom?'Your line':view?'Solution replay':solved?sideName(side)+' · '+feedback.theme:sideName(side)+' to move'}</h3><span>{index+1} of {total}</span></div>
 <Board fen={replay.ghost?.fen||view?.fen||(feedback?.solved?feedback.fen:node.fen)} diagram={replay.ghost?.diagram} flip={side==='b'} last={replay.ghost?null:view?view.last:feedback?.solved?feedback.last:node.last} arrow={!replay.ghost&&!view&&!feedback?.solved?feedback?.answer:replay.best} quiz={!solved} explore={solved?replay.explore:null} onMove={busy?null:solved?u=>replay.explore(u,view?null:{root:feedback.solved?feedback.fen:node.fen,moves:[]}):play} hint={solved?null:tip?.square}/>
 <div className="player line"><button className="link" onClick={exit}><ArrowLeft size={16}/>End set</button><span>Lichess · {node.rating}</span></div></div>
 <section className="card drill-panel">
 <span className="eyebrow"><Focus size={17}/>Pattern training</span>
 <div className="set-meter">{Array.from({length:total},(_,i)=><i key={i} className={i<index?'past':i===index?'now':''}/>)}</div>
 {solved?<><h2>{feedback.solved?(clean?'Solved unaided':'Solved with practice'):'Solution'}</h2>
 <CustomLine replay={replay}/>
 <div className="feedback right"><h3>{feedback.theme}</h3><p><AnalysisText text={feedback.why} fen={node.origin} moves={solution}/></p><Walk replay={replay} fen={node.origin} moves={solution} label="Solution moves" extend/></div>
 <p>{clean?'You’ll see this position again after a longer interval.':'Try it again in ten minutes. Reconstruct the threat before you choose your move.'}</p>
 <button className="primary" onClick={()=>next(!!clean)}>{index+1===total?'See results':'Next puzzle'}<ArrowRight size={16}/></button>
 <a className="link" target="_blank" rel="noreferrer" href={'https://lichess.org/training/'+id}>Original puzzle <ArrowUpRight size={15}/></a></>:<>
 <h2>{step?'Find the follow-up':'What changed?'}</h2>
 <p>{step?'Your opponent has replied. Calculate the rest of the line before moving.':'The last move is highlighted. Look for a threat against you, then compare your checks and captures.'}</p>
 {feedback&&!feedback.correct&&<div className="feedback"><b>Try again</b><p>That move missed the puzzle line. Can you find a more forcing continuation?</p></div>}
 {tip?.hint&&<div className="focus-card">{tip.hint} Start with the piece on {tip.square}.</div>}
 <div className="row"><button className="secondary grow" onClick={hint} disabled={busy||!!tip?.square}><Lightbulb size={16}/>Hint</button><button className="secondary grow" disabled={busy} onClick={()=>play('')}><Eye size={16}/>Reveal</button></div>
 <small>Only the first attempt counts. Complete the entire combination for credit.</small></>}
 </section></main>
}
export function Patterns({go,toast}){
 const [mode,choose]=useState(''),[family,filter]=useState(''),[session,start]=useState(null),[scores,add]=useState([]),[tick,reload]=useState(0)
 const {data:d,err}=useData('patterns?mode='+mode+'&family='+encodeURIComponent(family),tick)
 function exit(){start(null);add([]);reload(x=>x+1);window.scrollTo(0,0)}
 if(session){
  if(scores.length>=session.length)return <main className="page"><div className="card finish"><ShieldCheck size={48}/><h1>Set complete</h1><h2>{scores.filter(Boolean).length} / {scores.length} unaided</h2><p>Look for these same patterns in your next rapid game. Missed positions return in the due queue.</p><div className="row"><button className="secondary" onClick={exit}>Another set</button><button className="primary" onClick={()=>go('practice')}>Back to practice</button></div></div></main>
  const id=session[scores.length]
  return <Puzzle key={id} id={id} index={scores.length} total={session.length} exit={exit} toast={toast} next={ok=>add(a=>[...a,ok])}/>
 }
 if(!d)return <Loading err={err}/>
 return <main className="page pattern-page">
 <button className="link" onClick={()=>go('practice')}><ArrowLeft size={16}/> Practice</button>
 <div className="page-top"><div><h1>Pattern training</h1><p>{d.total.toLocaleString()} offline puzzles · choose a theme or mix them to test recognition</p></div>
 <button className="secondary" onClick={()=>{choose('due');filter('')}}><Clock3 size={16}/>{d.due} due</button></div>
 <div className="practice-top"><section className="session card"><div className="art"><img src="/tempo.svg"/></div>
 <div className="eyebrow"><Target size={17}/>Based on your last 30 rapid games</div>
 <h2>{mode==='due'?'Scheduled retries':d.labels[mode]||'Mixed patterns'}</h2>
 <p>Your current focus is <b>{d.focus.toLowerCase()}</b>. The mixed set favours themes linked to your mistakes, then adjusts as you solve.</p>
 <button className="primary" disabled={!d.ids.length} onClick={()=>{start(d.ids);window.scrollTo(0,0)}}>{d.ids.length?'Start '+d.ids.length+' puzzles':'No puzzles due here'}<ArrowRight size={17}/></button>
 </section><section className="card recent"><div className="line"><h3>Set preferences</h3><small>Local</small></div>
 <select aria-label="Puzzle opening" value={family} onChange={e=>filter(e.target.value)}><option value="">All openings</option>{Object.entries(d.families).sort().map(([f,n])=><option key={f} value={f}>{f} ({n})</option>)}</select>
 <div className="line"><span>Target puzzle difficulty</span><b>~{d.rating}</b></div><div className="line"><span>Last {d.tries||0} puzzles, unaided</span><b>{d.tries?Math.round(d.correct/d.tries*100)+'%':'—'}</b></div></section></div>
 <div className="line"><h3>Pick a theme</h3><button className="link" onClick={()=>{choose('');filter('')}}>Reset filters <RotateCcw size={15}/></button></div>
 <div className="motif-grid">{[['','Mixed patterns'],...Object.entries(d.labels)].map(([k,label],i)=><button className={'card motif '+(mode===k?'active':'')} key={k} onClick={()=>choose(k)}><img src={'/pieces/'+['wN','wN','wB','wR','wB','wQ','wK','wR','wQ','wK','wP','wR'][i]+'.svg'}/><div className="grow"><h4>{label}</h4><p>{(k?d.counts[k]:d.total).toLocaleString()} in library</p></div>{mode===k&&<Check size={16}/>}</button>)}</div>
 <p className="method">Difficulty uses Lichess puzzle ratings. It is separate from your Chess.com rating. Making a wrong move or taking a hint schedules a retry. Any immediate checkmate counts.</p>
 </main>
}
