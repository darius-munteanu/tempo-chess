import React,{useState,useRef,useMemo,useLayoutEffect} from 'react'
import {DEFAULT_POSITION} from 'chess.js'
import {Search,ChevronDown,ChevronRight,Target,ArrowRight,ArrowUpRight,ScanSearch} from 'lucide-react'
import {Dot,Modal,Seg,fmtDate,notation,sideName} from './ui'
import {Board} from './board'
import {TryBoard} from './tryboard'
import {InlineLine} from './preview'
import './lab.css'

const lead=moves=>moves.map((m,i)=>i%2?m:notation(i,m)).join(' ')
const count=n=>n+(n===1?' line':' lines')
const normalise=s=>s.toLowerCase().trim().replaceAll('defence','defense').replace(/(\d+)\.\s*/g,'$1.').replace(/\s+/g,' ')

function groupPositions(positions,q,sort){
 const term=normalise(q)
 const exact=term&&positions.some(p=>normalise(p.name.split(':')[0])===term)
 const rows=positions.filter(p=>{
  if(sort==='time'&&p.slow==null)return false
  if(exact)return normalise(p.name.split(':')[0])===term
  return !term||normalise([p.name,lead(p.lead),p.lead.join(' '),...p.examples.map(e=>e.opp)].join(' ')).includes(term)
 })
 if(sort==='time')rows.sort((a,b)=>b.slow-a.slow||b.n-a.n)
 if(sort==='frequency')rows.sort((a,b)=>b.n-a.n)
 if(sort==='recent')rows.sort((a,b)=>(b.bad>0)-(a.bad>0)||b.ts-a.ts||b.rank-a.rank)
 // A transposition already has one representative game and move order in insights.
 // Keep that same example for the heading, board, rehearsal and practice queue.
 const groups=new Map()
 for(const p of rows){
  const name=p.name.split(':')[0]
  if(!groups.has(name))groups.set(name,{name,lines:[],errors:0,white:0,black:0,cover:p})
  const group=groups.get(name)
  group.lines.push(p)
  if(p.bad)group.errors++
  if(p.side==='b')group.black++
  else group.white++
  if(p.n>group.cover.n)group.cover=p
 }
 return Array.from(groups.values())
}

function Colours({group,side,choose}){
 if(!group.white||!group.black)return <span className="lab-colour"><Dot side={group.white?'w':'b'}/>As {group.white?'White':'Black'}</span>
 return <Seg active={side} onChange={choose} options={[['','Both'],['w','White · '+group.white],['b','Black · '+group.black]]}/>
}

function pickSet(lines,n){
 // Sample without replacement, trying distinct games before a second position from one game.
 const pool=lines.slice()
 for(let i=pool.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1))
  ;[pool[i],pool[j]]=[pool[j],pool[i]]
 }
 const games=new Set(),first=[],rest=[]
 for(const line of pool){
  if(games.has(line.gid))rest.push(line)
  else {games.add(line.gid);first.push(line)}
 }
 return first.concat(rest).slice(0,n)
}

function OpeningPractice({group,initialSide,close,start}){
 const [side,choose]=useState(initialSide)
 const [onlyErrors,restrict]=useState(false),[size,resize]=useState(5)
 const [rehearse,setRehearse]=useState(false)
 const rows=group.lines.filter(p=>!side||p.side===side)
 const errors=rows.filter(p=>p.bad>0)
 const useErrors=onlyErrors&&errors.length>0
 const lines=useErrors?errors:rows
 const n=Math.min(size,lines.length)
 return <Modal title={'Practise '+group.name} close={close}>
  <div className="lab-options">
   <div><b>Play as</b><Colours {...{group,side,choose}}/></div>
   <div><b>Which lines?</b>
    <div className="seg">
     <button className={!useErrors?'on':''} aria-pressed={!useErrors} onClick={()=>restrict(false)}>All · {rows.length}</button>
     <button className={useErrors?'on':''} aria-pressed={useErrors} disabled={!errors.length} onClick={()=>restrict(true)}>With errors · {errors.length}</button>
    </div>
   </div>
   {lines.length>5&&<div><b>Session length</b>
    <Seg active={size>=lines.length?Infinity:size} onChange={resize} options={[...[5,10].filter(k=>k<lines.length).map(k=>[k,count(k)]),[Infinity,'All '+lines.length]]}/>
   </div>}
   <div>
    <label className="lab-replay"><input type="checkbox" checked={rehearse} onChange={e=>setRehearse(e.target.checked)}/>Replay each line from move one</label>
    <p>{rehearse?'Recreate the moves from your game, then try the decision against Stockfish.':'Jump to one decision per line. Stockfish checks your move.'} {n>1&&'Lines are shuffled.'}</p>
   </div>
   <button className="primary full" disabled={!n} onClick={()=>start(pickSet(lines,n).map(p=>({...p,rehearse})))}>Start {count(n)} <ArrowRight size={17}/></button>
  </div>
 </Modal>
}

function LineRow({p,active,sort,onClick}){
 const last=p.lead.length-1
 return <button className="lab-line" aria-pressed={active} onClick={onClick}>
  <span className="grow">
   <span className="lab-moves">{lead(p.lead.slice(0,last))} <b>{last%2?p.lead[last]:notation(last,p.lead[last])}</b></span>
   <span className="lab-meta"><span><Dot side={p.side}/>{sideName(p.side)}</span> · {p.n} games · <b className={p.bad?'negative':''}>{p.bad} {p.bad===1?'error':'errors'}</b> · {sort==='time'?p.slow+'% of clock':p.avg+' pts lost / game'}</span>
  </span><ChevronRight size={15}/>
 </button>
}

export function OpeningLab({positions,lab,setLab,reset,open,train,exploreGame,detail,showDetail}){
 const {q='',sort='recent',expanded,selected,colour='',visible=12,lineLimit=5}=lab
 const [practice,setPractice]=useState('')
 const list=useRef(null)
 const groups=useMemo(()=>groupPositions(positions,q,sort),[positions,q,sort])
 const opened=expanded??(groups.length===1?groups[0].name:'')
 const index=groups.findIndex(g=>g.name===opened)
 const group=groups[index]
 const shown=Math.max(visible,index+1)
 const side=group?.white&&group.black?colour:''
 const lines=(group||groups[0])?.lines.filter(p=>!side||p.side===side)||[]
 const active=lines.find(p=>p.fen===selected)||lines[0]
 const pair=active?.history.slice().sort((a,b)=>b.loss*b.n-a.loss*a.n)[0]
 const target=groups.find(g=>g.name===practice)
 const update=patch=>setLab({...lab,...patch})
 useLayoutEffect(()=>{
  // Restore the previous line after returning from a full-screen drill.
  if(history.state?.labScroll){
   const {page,inner}=history.state.labScroll
   window.scrollTo(0,page)
   list.current.scrollTop=inner
   history.replaceState({...history.state,labScroll:null},'')
  }else if(new URLSearchParams(location.search).has('opening')&&lab.q){
   list.current.closest('.split').scrollIntoView({block:'start'})
  }
 },[])
 function start(set){
  history.replaceState({...history.state,labScroll:{page:window.scrollY,inner:list.current.scrollTop}},'')
  train(set.map(({gid,i,rehearse})=>({gid,i,rehearse})),'lab')
 }
 function toggle(name,button){
  const opening=name!==opened
  update({expanded:opening?name:'',selected:'',colour:'',lineLimit:5})
  requestAnimationFrame(()=>{
   if(!button.isConnected)return
   const box=button.getBoundingClientRect(),container=list.current
   if(container.scrollHeight>container.clientHeight){
    const top=container.getBoundingClientRect().top+container.querySelector('.search-row').offsetHeight
    container.scrollTop+=box.top-top
   }else if(box.top<0||opening&&box.bottom+160>window.innerHeight){
    button.scrollIntoView({block:'start'})
   }
  })
 }
 return <div className="split lab-split">
 <section ref={list} className="card list-card lab-list">
  <div className="search-row">
   <label className="search"><Search size={16}/><input aria-label="Find repeated positions" type="search" title="Search by opening, opponent or line" placeholder="Find openings" value={q} onChange={e=>{setLab({q:e.target.value,sort});list.current.scrollTop=0}}/></label>
   <select value={sort} aria-label="Rank positions" onChange={e=>{setLab({q,sort:e.target.value,expanded:group?.name,colour:side});list.current.scrollTop=0}}>
    <option value="recent">Most recent errors</option><option value="impact">Biggest impact</option><option value="frequency">Most played</option><option value="time">Most time spent</option>
   </select>
  </div>
  {groups.slice(0,shown).map(g=>{
   const expanded=g===group
   return <div className={'lab-family'+(expanded?' expanded':'')} key={g.name}>
    <div className="lab-heading">
     <button className="lab-toggle" aria-expanded={expanded} onClick={e=>toggle(g.name,e.currentTarget)}>
      {expanded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}
      <span className="lab-cover" aria-hidden="true"><Board mini fen={g.cover.fen} flip={g.cover.side==='b'}/></span>
      <span className="grow"><strong>{g.name}</strong>
       <span className="lab-meta">{count(g.lines.length)}{g.errors>0&&<> · <span className="lab-errors">{g.errors} with errors</span></>}</span>
      </span>
     </button>
     <button className="secondary lab-practise" aria-label={'Practise '+g.name} onClick={()=>setPractice(g.name)}><Target size={15}/>Practise</button>
    </div>
    {expanded&&<div className="lab-lines">
     <div className="lab-tools"><Colours group={g} side={side} choose={colour=>update({colour,selected:'',lineLimit:5})}/>
      <small>{count(lines.length)}</small></div>
     {lines.slice(0,lineLimit).map(p=><LineRow key={p.fen} p={p} active={active===p} sort={sort} onClick={()=>{update({selected:p.fen});showDetail()}}/>)}
     {lineLimit<lines.length&&<button className="link gold lab-more" onClick={()=>update({lineLimit:lineLimit+10})}>Show {Math.min(10,lines.length-lineLimit)} more {lines.length-lineLimit===1?'line':'lines'} <ChevronDown size={15}/></button>}
    </div>}
   </div>
  })}
  {!active&&<div className="empty">No matching repeated positions.<button className="secondary" onClick={reset}>Clear filters</button></div>}
  {shown<groups.length&&<button className="full link pad" onClick={()=>update({visible:shown+20})}>More openings <ChevronDown size={16}/></button>}
 </section>
 {target&&<OpeningPractice group={target} initialSide={target===group?side:''} close={()=>setPractice('')} start={start}/>}
 {active&&<section ref={detail} className="card position-detail" key={active.fen}>
 <div className="line position-stats"><span className="eyebrow"><ScanSearch size={16}/>{active.n} games · {active.wins} {active.wins===1?'win':'wins'}</span>
 {active.median!=null&&<small>Median think time {active.median}s</small>}</div>
 <div><h2>{active.name}</h2><p className="lead-moves"><InlineLine fen={DEFAULT_POSITION} moves={active.lead} numbered/></p></div>
 <TryBoard row={active} key={active.fen}><div>
 {active.best&&<p>{pair.loss>=5&&<>Your <InlineLine fen={active.fen} moves={[pair.move]}/> cost an average of <b>{pair.loss} points</b> of win chance.</>}</p>}</div></TryBoard>
 <div className="history"><div><span>Your move</span><span>Played</span><span>Wins</span><span>Avg loss</span></div>
 {active.history.map(x=><div key={x.move}><b className={x.move===active.best?'positive':''}><InlineLine fen={active.fen} moves={[x.move]}/></b><span>{x.n}</span><span>{x.wins}</span><span className={x.loss>=5?'negative':''}>{x.loss??'—'} pp</span></div>)}</div>
 <div className="row"><button className="primary grow" onClick={()=>start([active])}><Target size={17}/>Drill this position</button><button className="secondary" onClick={()=>start([{...active,rehearse:true}])}>From start</button></div>
 <button className="link gold" onClick={()=>exploreGame(active.gid,active.i)}>Study in Openings <ArrowUpRight size={15}/></button>
 <button className="link" onClick={()=>open(active.gid,active.i)}>Review this game <ArrowUpRight size={15}/></button><details><summary>Games from this position ({active.n})</summary>{active.examples.map(e=><button className="match-row" key={e.gid} onClick={()=>open(e.gid,e.i)}><span>{e.opp}</span><span>{notation(e.i,e.san)} · {e.spent==null?'':e.spent+'s · '}{fmtDate(e.ts)}</span><ArrowUpRight size={15}/></button>)}</details>
 </section>}</div>
}
