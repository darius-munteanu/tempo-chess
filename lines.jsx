import {AnalysisText,InlineLine} from './preview'
import React,{useEffect,useState,useMemo} from 'react'
import {Chess} from 'chess.js'
import {Shuffle,ArrowRight,Play,Pause,ChevronsLeft,ChevronLeft,ChevronRight,Target,GitBranch} from 'lucide-react'
import {previewMove} from './notation'
import {MoveIdea} from './teaching'
import {playFrames} from './strategy'
import {Dot,sideName} from './ui'

const sum=a=>(a||[]).reduce((x,y)=>x+y,0)
const begins=(path,start)=>start.length<=path.length&&start.every((u,i)=>path[i]===u)
function build(lines){
 const tree={items:[],edges:new Map(),path:[]}
 lines.forEach((l,j)=>{
  let node=tree
  node.items.push(j)
  for(let i=0;i<l.moves.length;i++){
    const u=l.moves[i]
    if(!node.edges.has(u))node.edges.set(u,{u,items:[],san:l.san[i],edges:new Map(),path:l.moves.slice(0,i+1)})
    node=node.edges.get(u);node.items.push(j)
  }
 })
 return tree
}
const ply0=c=>(+c.fen.split(' ')[5]-1)*2+(c.fen.split(' ')[1]==='b'?1:0)
function Move({node,c,moves,go,peek,small=false}){
 const k=node.path.length-1
 const n=ply0(c)+k
 const active=moves.length===node.path.length&&begins(moves,node.path)
 const seen=begins(moves,node.path)
 const view=()=>peek(previewMove(c.fen,node.path,k))
 return <button className={'tree-move '+(active?'here':seen?'passed':'')} aria-label={'Explore '+node.san+' on move '+(1+Math.floor(n/2))} onPointerEnter={view} onPointerLeave={()=>peek(null)} onFocus={view} onBlur={()=>peek(null)} onClick={()=>go(node.path)}>
 {(!small||n%2===0)&&<small>{Math.floor(n/2)+1}{n%2?'…':'.'}</small>}{node.san}</button>
}
function Branch({node,c,moves,go,peek,depth=0}){
 const sequence=[]
 let tail=node
 for(;;){
   sequence.push(tail)
   if(tail.edges.size!==1)break
   tail=tail.edges.values().next().value
 }
 const leaf=!tail.edges.size
 const [expanded,open]=useState(false)
 const outside=!begins(moves,node.path)&&!begins(node.path,moves)
 const collapse=depth>=3&&outside&&!expanded&&!leaf
 const [limit,more]=useState(12)
 return <div className={'line-branch '+(begins(moves,node.path)?'current':'')}>
 <div className="line-run">{sequence.map((x,i)=><Move key={x.path.length} {...{c,moves,go,peek}} node={x} small={i>0}/>)}
 {leaf&&<span>{c.lines[tail.items[0]].title}</span>}
 {collapse&&<button onClick={()=>open(true)}>+{tail.items.length} lines</button>}</div>
 {!leaf&&!collapse&&<div className={'line-forks '+(depth>3?'flat':'')}>
 {[...tail.edges.values()].slice(0,limit).map(next=><Branch key={next.u} {...{c,moves,go,peek}} node={next} depth={depth+1}/>)}
 {tail.edges.size>limit&&<button className="link" onClick={()=>more(n=>n+16)}>Show more branches</button>}
 </div>}
 </div>
}
export function Lines({c,moves,set,d,peek,train,chosen,select}){
 const tree=useMemo(()=>build(c.lines),[c.lines])
 const [auto,run]=useState(false)
 const [pace,time]=useState(3200)
 let node=tree
 for(const u of moves){if(!node.edges.has(u))break;node=node.edges.get(u)}
 const same=node.path.length===moves.length
 const selected=node.items.includes(chosen)?chosen:node.items[0]
 const line=c.lines[selected]
 const path=line?.moves||[]
 const frames=useMemo(()=>playFrames(c.fen,path),[c,path])
 const count=moves.length
 const here=frames[count-1]
 const end=count>=path.length
 const choose=ms=>{
   run(false);peek(null)
   const idx=c.lines.findIndex(l=>begins(l.moves,ms))
   if(idx>=0&&!begins(path,ms))select(idx)
   set(ms)
 }
 useEffect(()=>{
   if(!auto)return
   if(!same||end){run(false);return}
   const timer=setTimeout(()=>{peek(null);set(path.slice(0,count+1))},pace)
   return()=>clearTimeout(timer)
 },[auto,same,end,pace,count,path])
 if(!line)return <p>Save a line in Explorer to begin.</p>
 const branches=[...node.edges.values()].map(n=>{
   const option=d?.options.find(o=>o.uci===n.u)
   return {...n,mine:sum(option?.mine),rapid:sum(option?.rapid)}
 }).sort((a,b)=>b.mine-a.mine||b.rapid-a.rapid)
 return <div className="line-reader">
 <div className="line"><span className="eyebrow"><GitBranch size={15}/> Learn a line</span><select aria-label="Replay speed" value={pace} onChange={e=>time(+e.target.value)}><option value={5500}>Slow · 5.5s</option><option value={3200}>Study · 3.2s</option><option value={1400}>Quick · 1.4s</option></select></div>
 <select value={selected} aria-label="Study variation" onChange={e=>{const j=+e.target.value;run(false);peek(null);select(j);const p=c.lines[j].moves;let i=0;while(i<Math.min(moves.length,p.length)&&moves[i]===p[i])i++;set(p.slice(0,i))}}>
 {c.lines.map((l,i)=><option value={i} key={i}>{i+1}. {l.title}</option>)}</select>
 <div className="reader-controls"><button aria-label="Rewind line" onClick={()=>choose([])}><ChevronsLeft size={18}/></button><button aria-label="Previous line move" disabled={!count} onClick={()=>choose(moves.slice(0,-1))}><ChevronLeft size={20}/></button>
 <button className="play-line" onClick={()=>{peek(null);if(end||!same)set([]);run(!auto)}}>{auto?<Pause size={16}/>:<Play size={16}/>}{auto?'Pause':end?'Replay line':'Play line'}</button>
 <button aria-label="Next line move" title="Next line move" disabled={!same||end} onClick={()=>choose(path.slice(0,count+1))}><ChevronRight size={20}/></button><b>{same?count:'–'} / {path.length}</b></div>
 {!same?<div className="rep-alert">You’ve left this course line. <button className="link gold" onClick={()=>choose(node.path)}>Return to the last branch</button></div>:<>
 <div className="reader-note">{here?<><h4><Dot side={here.color}/>{sideName(here.color)} played <InlineLine fen={here.before} moves={[here.lan,...path.slice(count)]} count={1}/></h4><MoveIdea fen={here.before} u={here.lan} note={line.notes[count]} reply={frames[count]?.lan} line={path.slice(count,count+3)}/></>:<p><AnalysisText text={line.why} fen={c.fen} moves={path}/></p>}</div>
 {branches.length>0&&<section className="next-choices">
 <div className="line"><b>{sideName(new Chess(d?.fen||here?.after||c.fen).turn())} to play</b><small>Your games · Rapid sample</small></div>
 {branches.map(n=><button key={n.u} className={n.u===path[count]?'preferred':''} onPointerEnter={()=>peek(previewMove(c.fen,n.path,count))} onPointerLeave={()=>peek(null)} onClick={()=>choose(n.path)}>
 <b>{n.san}</b><span className="grow">{n.items.length>1?n.items.length+' branches':c.lines[n.items[0]].title}</span><small>{n.mine||'—'} · {n.rapid?n.rapid.toLocaleString():'—'}</small><ChevronRight size={14}/></button>)}
 </section>}
 </>}
 <button className="secondary full" disabled={!line.marks.length} onClick={()=>train({line:selected,moves:path.slice(0,line.start)})}><Target size={16}/>Test this variation</button>
 <h3>Variation tree</h3>
 <p className="micro">Follow a shared sequence, then choose a branch. Hover a move to preview it. Click to jump there.</p>
 <div className="tree">{[...tree.edges.values()].map(n=><Branch key={n.u} {...{c,moves,peek}} go={choose} node={n}/>)}</div>
 </div>
}
