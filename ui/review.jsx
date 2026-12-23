import {Guided} from './guided'
import {AnalysisText,InlineLine} from './preview'
import {GameClues} from './familiar'
import React,{useState,useEffect,useRef} from 'react'
import {Chess} from 'chess.js'
import {BookOpen,ChartNoAxesCombined,ChevronRight,List,ScanSearch,ArrowRight,Sparkles,ArrowUpRight,Send,RotateCcw,Target,Clock3,Download,ChevronDown,BarChart3,Lightbulb,ArrowLeft,RefreshCw,Flag,ChevronLeft,Ellipsis,ArrowUp,ExternalLink,Clock,Waypoints,Swords,Focus,GraduationCap,Check,Eye,Layers,Play,CheckCheck,Info} from 'lucide-react'
import {api,Loading,Avatar,Badge,gradeStyle,tc,notation,cp,chance,color,opp,sideName,fmtDate,pct,result,Dot} from './ui'
import {TacticsPanel} from './tactics'
import {CoachText,planAnswer,previewMove} from './notation'
import {MoveIdea} from './teaching'
import {decision,frameFor,BoardText,GradeReason,DecisionLines,BestIdea,PreviewBar} from './decision'
import {ReviewBoard} from './board'

function Chart({g,ply,jump}){
 const [hover,set]=useState(null)
 const values=[g.moves[0]?.engine?.cp,...g.moves.map(r=>r.nextCp)]
 const x=i=>5+i/(values.length-1)*590,y=v=>92-.84*chance(v||0)
 const d=values.map((v,i)=>(i?'L':'M')+x(i)+' '+y(v)).join(' ')
 const n=hover??ply
 const at=e=>{const box=e.currentTarget.getBoundingClientRect();return Math.max(0,Math.min(g.moves.length,Math.round(((e.clientX-box.left)/box.width*600-5)/590*g.moves.length)))}
 return <div className="chart" onPointerMove={e=>set(at(e))} onPointerLeave={()=>set(null)} onClick={e=>jump(at(e))}>
 <svg viewBox="0 0 600 100" preserveAspectRatio="none"><defs><linearGradient id="graph" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#ffca61" stopOpacity=".28"/><stop offset="1" stopColor="#ffc450" stopOpacity=".01"/></linearGradient></defs>
 <path d="M0 50H600" stroke="#51545c" strokeDasharray="4 5"/>
 <path d={d+'V100H5 Z'} fill="url(#graph)"/><path d={d} fill="none" stroke="#ffca61" strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
 <path d={'M'+x(n)+' 0V100'} stroke="#f5ebd9" opacity=".6" strokeDasharray="4 3"/></svg>
 {g.moves.map((m,i)=>m.loss>=10&&<b key={i} style={{background:gradeStyle[m.grade][0],left:x(i+1)/6+'%',top:y(m.nextCp)+'%'}}/>)}
 <b className="focus-dot" style={{left:x(n)/6+'%',top:y(values[n])+'%'}}/>
 {hover!==null&&<div className="tooltip" style={{left:Math.max(17,Math.min(83,x(n)/6))+'%'}}>{n?notation(n-1,g.moves[n-1].san):'Start'} &nbsp; {cp(values[n])}</div>}
 </div>
}
function KeyMoves({view,g,ply,jump,go,train,principles,arrow,setArrow}){
 const bad=g.moves.filter(m=>color(m.i)===g.side&&m.error)
 const biggest=bad.reduce((best,m)=>!best||m.loss>best.loss?m:best,null)
 const m=g.moves[ply-1],mine=m&&color(m.i)===g.side
 const current=useRef(),strip=useRef()
 const [edges,setEdges]=useState({left:false,right:false})
 function measure(){
   const row=strip.current
   if(row)setEdges({left:row.scrollLeft>1,right:row.scrollLeft+row.clientWidth<row.scrollWidth-1})
 }
 useEffect(()=>{
   if(!strip.current)return
   const observer=new ResizeObserver(measure)
   observer.observe(strip.current)
   return()=>observer.disconnect()
 },[bad.length])
 useEffect(()=>{
   const el=current.current
   if(!el)return
   const row=el.parentElement
   row.scrollLeft=el.offsetLeft-(row.clientWidth-el.offsetWidth)/2
 },[ply,bad.length])
 const repeated=g.recurring[m?.i]||[]
 const best=m?.engine?.san?.[0]
 const first=bad[0]?.i??0
 const start=m?m.i:first
 return <section className="key-moves">
 <div className="line moment-heading">
 <h3>{bad.length?'Your key moves':'Move review'} {bad.length>0&&<small>{bad.length}</small>}</h3>
 {biggest&&<button className="link" onClick={()=>jump(biggest.i+1)} title="Show your biggest drop in estimated win chance">Biggest drop · {notation(biggest.i,biggest.san)}<ArrowUpRight size={14}/></button>}
 </div>
 {bad.length>0&&<div className="moment-strip">
 {edges.left&&<button className="strip-edge earlier" aria-label="Earlier errors" onClick={()=>strip.current.scrollBy({left:-strip.current.clientWidth*.72})}><ChevronLeft size={17}/></button>}
 <div className="moments" ref={strip} onScroll={measure} aria-label="Your errors in move order">
 {bad.map(r=><button key={r.i} ref={r===m?current:null} aria-pressed={m===r} onClick={()=>jump(r.i+1)} title={r.grade+' · '+r.theme+' · '+r.loss+' points lost'}>
 <Badge grade={r.grade} size={17}/>{notation(r.i,r.san)}</button>)}
 </div>
 {edges.right&&<button className="strip-edge later" aria-label="Later errors" onClick={()=>strip.current.scrollBy({left:strip.current.clientWidth*.72})}><ChevronRight size={17}/></button>}
 </div>}
 <div className="focus-card">
 {m?<><div className="line">
 <button className="moment-move" onClick={()=>go(m.i)}><Badge grade={m.grade}/>{mine?'You':sideName(color(m.i))} played {notation(m.i,m.san)} <ChevronRight size={14}/></button>
 <b style={{color:gradeStyle[m.grade]?.[0]}}>{m.grade}</b>
 </div>
 <div>{m.engine?<BoardText view={view} text={view.d?.summary||m.why}/>:'The engine is reviewing this position.'}</div>
 {mine&&repeated.length>1&&m.error&&<div className="repeat-note">You played <BoardText view={view} text={m.san}/> in {repeated.filter(t=>t.san===m.san).length} of {repeated.length} games from here.</div>}
 {m.engine&&<div className="line moment-score">
 <span>{mine?'Your':sideName(color(m.i))+'’s'} win chance <b>{m.prior}% → {m.after}%</b></span>
 {best&&<button className="link gold" aria-pressed={arrow} onClick={()=>setArrow(!arrow)}><ArrowUpRight size={15}/>{arrow?'Hide arrow':'Show '+best}</button>}
 </div>}</>:<p>Starting position. Use the arrow keys or the controls below the board to step through the game.</p>}
 </div>
 <div className="row action-row">
 <button className="primary grow" onClick={()=>go(start)}>Start review <ArrowRight size={18}/></button>
 <button className="secondary grow" onClick={()=>train((bad.length?bad:[m||g.moves[0]]).map(r=>({gid:g.id,i:r.i})))}><Target size={17}/>Practise {bad.length?bad.length+(bad.length===1?' error':' errors'):'move'}</button>
 </div>
 {bad.length>0&&<button className="link principles-link" onClick={principles}>View principles <ChevronRight size={14}/></button>}
 </section>
}
function Overview({guidedReview,view,g,ply,jump,go,principles,train,tab,deep,status,arrow,setArrow,latest,open}){
 const [all,setAll]=useState(false)
 const [detail,details]=useState(false)
 const rows=Object.keys(gradeStyle).filter(k=>!['Pending','Tricky'].includes(k))
 function find(side,grade){const a=g.moves.find(m=>color(m.i)===side&&m.grade===grade&&m.i>=ply)||g.moves.find(m=>color(m.i)===side&&m.grade===grade);if(a)go(a.i)}
 return <>
 <div className="game-title line">
 <div><h2>{g.name.split(':')[0]} <span className="eco">{g.eco}</span></h2>
 <div className="sub"><Clock size={14}/><span className="cap">{g.kind}</span> {tc(g)} <span>·</span> {fmtDate(g.ts)}
 {latest&&latest.id!==g.id&&<button className="link gold latest-game" title={'Review latest game against '+latest[opp(latest.side)]} onClick={()=>open(latest.id)}>Latest game <ArrowRight size={13}/></button>}
 </div></div>
 <span className={'result '+result(g)} title={g.end}>{result(g)} <span>{g.result}</span></span></div>
 <div className="overview-graph">
 <Chart g={g} ply={ply} jump={jump}/>
 <div className="chart-labels"><span>↑ White advantage</span><span>{ply?notation(ply-1,g.moves[ply-1].san):'Start'}</span><span>↓ Black advantage</span></div>
 </div>
 <KeyMoves {...{view,g,ply,jump,go,train,principles,arrow,setArrow}}/>
 <button className="link gold" onClick={guidedReview}><Target size={15}/>Guided review</button>
 {g.moves.some(m=>m.tricky)&&<div className="tricky-row"><b><Badge grade="Tricky"/>Tricky</b>
 {g.moves.filter(m=>m.tricky).map(m=><button key={m.i} onClick={()=>go(m.i)}>{notation(m.i,m.san)}</button>)}</div>}
 <div className="triple header-score">{['w',null,'b'].map((c,i)=>c?<div key={i}><div className="person" title={g[c]}><Dot side={c}/><span>{c===g.side?'You':g[c]}</span></div><strong>{pct(g.stats[c].accuracy)}</strong></div>:<div key={i} className="grade-toggle">Accuracy<button className="link gold" aria-expanded={all} onClick={()=>setAll(!all)}>{all?'Fewer grades':'All grades'} <ChevronDown size={14} className={all?'invert':''}/></button></div>)}</div>
 {all&&<div className="classifications">{rows.map(label=><div key={label} className="triple grade">
 {['w',null,'b'].map((c,i)=>c?<button key={i} className={g.stats[c].labels?.[label]?'':'zero'} onClick={()=>find(c,label)} disabled={!g.stats[c].labels?.[label]} title={'Find '+sideName(c)+' '+label}>{g.stats[c].labels?.[label]||0}</button>:<span key={i}><Badge grade={label}/>{label}</span>)}</div>)}
 </div>}
 <button className="metric-open" onClick={()=>details(!detail)}><span>Coach review · estimated rating</span><b>{g.stats.w.estimate||'—'} &nbsp; / &nbsp; {g.stats.b.estimate||'—'}</b><ChevronDown size={15} className={detail?'invert':''}/></button>
 {detail&&<div className="breakdown">{[['Opening',x=>x.phases?.Opening],['Middlegame',x=>x.phases?.Middlegame],['Endgame',x=>x.phases?.Endgame],['Tactics',x=>x.tactics],['Conversion',x=>x.conversion],['Quick errors',x=>x.fast]].map(([label,fn])=><div className="triple" key={label}><b>{fn(g.stats.w)??'—'}</b><span>{label}</span><b>{fn(g.stats.b)??'—'}</b></div>)}<p>White / Black. Accuracy out of 100, or quick errors under 4 seconds. A dash means no sample. Rating is an illustrative estimate, not an official Elo.</p></div>}
 <GameClues g={g} show={n=>{jump(n);tab('ideas')}}/>
 <div className="line subtle foot">
 <button onClick={deep} disabled={status.jobs[g.id]!=null||g.deep===g.count}><ScanSearch size={14}/>{status.jobs[g.id]!=null?'Deepening '+status.jobs[g.id]+'%':g.deep===g.count?'Deep scan complete':'Analyse deeper'}</button>
 <a href={'/api/pgn/'+g.id}><Download size={14}/>Download PGN</a></div>
 </>
}
function EngineLines({v,play,fen,hover}){
 return <div className="pv-list">{[v,v?.alt].filter(l=>l?.pv?.length).map((l,j)=><div className="pv" key={j}><b>{cp(l.cp)}</b>{l.san.slice(0,6).map((s,i)=><button title="Explore this line" key={i} onPointerEnter={()=>hover?.(previewMove(fen,l.pv,i))} onPointerLeave={()=>hover?.(null)} onClick={()=>play(l.pv.slice(0,i+1))}>{s}</button>)}</div>)}</div>
}
function Coach({view,g,i,m,hover,plans,chats,setChats}){
 const {msgs=[],draft='',busy=false}=chats[i]||{}
 const log=useRef()
 const [showSuggestions,toggle]=useState(false)
 function edit(patch){
   setChats(all=>({...all,[i]:{...all[i],...patch}}))
 }
 async function send(question){
   if(!question.trim()||busy)return
   toggle(false)
   const pending=[...msgs,{role:'user',content:question}]
   edit({busy:true,draft:'',msgs:pending})
   let response
   try{
     const r=planAnswer(m,question)||await api('ask/'+g.id+'/'+i,{question,history:msgs})
     response={role:'assistant',content:r.message,fallback:r.fallback}
   }catch(e){response={role:'assistant',content:e.message}}
   edit({busy:false,msgs:[...pending,response]})
 }
 React.useLayoutEffect(()=>{
   const list=log.current
   const lastQuestion=[...list.querySelectorAll('.user')].at(-1)
   if(lastQuestion)list.scrollTop=lastQuestion.offsetTop
 },[msgs.length,showSuggestions])
 if(!m.engine)return <Loading text="Analysing move…"/>
 return <div className="coach">
 <div className="line">
 <h3><Sparkles size={19}/> Ask about {notation(i,m.san)}</h3>
 <b className="row" style={{color:gradeStyle[m.grade]?.[0]}}><Badge grade={m.grade}/>{m.grade}</b>
 </div>
 <div className="coach-context">
 <p><BoardText view={view} text={view.d?.summary||m.why}/></p>
 <button className="link gold" onClick={plans}><Lightbulb size={16}/>See both plans before {m.san}<ArrowUpRight size={15}/></button>
 </div>
 {msgs.length>0&&<button className="link suggestion-toggle" aria-expanded={showSuggestions} onClick={()=>toggle(!showSuggestions)}>{showSuggestions?'Hide questions':'Suggested questions'} <ChevronDown size={14} className={showSuggestions?'invert':''}/></button>}
 {(!msgs.length||showSuggestions)&&<div className="suggestions">{['What are the ideas here?','Why was this move graded that way?','What should I practise next time?','Is this a recurring habit?'].map(t=><button disabled={busy} onClick={()=>send(t)} key={t}>{t}</button>)}</div>}
 <div ref={log} className="coach-messages" role="log" aria-label="Conversation about this move">
 {msgs.map((a,j)=><div key={j} className={'bubble '+a.role}>{a.role==='user'?a.content:<CoachText text={a.content} m={m} hover={hover}/>}{a.fallback&&<small>Engine only · local model unavailable</small>}</div>)}
 {busy&&<Loading text="Checking the position…"/>}
 </div>
 <form onSubmit={e=>{e.preventDefault();send(draft)}}><input aria-label="Question about this move" placeholder="Ask a question or suggest another move…" value={draft} onChange={e=>edit({draft:e.target.value})} maxLength={500}/><button aria-label="Ask the coach" className="primary" disabled={busy||!draft.trim()}><ArrowUp size={18}/></button></form>
 <small>Hover or tap a move to see it on the board. Stockfish checks alternatives locally.</small>
 </div>
}
function Moves({g,i,go}){
 const active=useRef()
 useEffect(()=>{const n=active.current;if(n)n.parentElement.parentElement.scrollTop=n.parentElement.offsetTop-70},[i])
 return <div className="movelist">
 {Array.from({length:Math.ceil(g.moves.length/2)},(_,k)=><div key={k}><span>{k+1}.</span>{g.moves.slice(k*2,k*2+2).map(m=><button key={m.i} className={m.i===i?'on':''} ref={m.i===i?active:null} onClick={()=>go(m.i)}>{m.san}<Badge grade={m.grade} size={16}/>{m.tricky&&<Badge grade="Tricky" size={16}/>}<span>{cp(m.nextCp)}</span></button>)}</div>)}
 </div>
}
function MoveDetail({view,g,i,go,train,arrow,setArrow,change,exploreGame,plans}){
 const m=g.moves[i],v=m.engine
 const options=g.moves.filter(r=>r.error&&color(r.i)===g.side)
 const index=options.indexOf(m)
 const next=(dir)=>{
   if(dir===1)go((options.find(r=>r.i>i)||options[0]).i)
   else go((options.reverse().find(r=>r.i<i)||options[0]).i)
 }
 if(!v)return <Loading text="Analysing move…"/>
 return <>
 <div className="line error-step">
 <span>{color(i)!==g.side?'Opponent’s move · '+sideName(color(i)):index<0?'Your move · '+sideName(color(i)):'Your error '+(index+1)+' of '+options.length}</span>
 <div className="row">
 {options.length>1&&<button className="icon" aria-label="Previous error" title="Previous error" onClick={()=>next(-1)}><ChevronLeft size={17}/></button>}
 {(options.length>1||(options.length>0&&index<0))&&<button className="link" title="Go to your next error" onClick={()=>next(1)}>Next error <ChevronRight size={16}/></button>}
 </div></div>
 <div className="move-head line"><h2>{notation(i,m.san)}</h2><span style={{color:gradeStyle[m.grade][0]}}><Badge grade={m.grade}/>{m.grade}</span><small>{m.spent!=null?m.spent+'s · ':''}Depth {v.depth}</small></div>
 <div className="move-why"><BoardText view={view} text={view.d?.summary||m.why}/></div>
 <div className="win-title line"><span>{sideName(color(i))} win chance</span><strong>{m.prior}% → {m.after}%</strong></div>
 <div className="meter"><span style={{width:m.after+'%'}}/><b style={{width:m.loss+'%'}}/></div>
 <GradeReason m={m} view={view}/>
 <div className="line engine-title"><b>Compare lines</b><small>Tap a move to preview</small><button className={'link '+(arrow?'gold':'')} onClick={()=>setArrow(!arrow)}><ArrowUpRight size={15}/>{arrow?'Hide arrow':'Best move'}</button></div>
 {view.d&&<><DecisionLines view={view}/><BestIdea view={view}/></>}
 <div className="row"><button className="primary grow" onClick={()=>train([{gid:g.id,i}])}><RotateCcw size={16}/> Retry move</button>
 <button className="secondary grow" onClick={plans}><Lightbulb size={16}/>See plans</button></div>
 {i<44&&<button className="link gold explore-from-game" onClick={()=>exploreGame(g.id,i)}><BookOpen size={16}/>Study {color(i)===g.side?'this decision':'the reply'} in Openings <ArrowUpRight size={15}/></button>}
 <Moves g={g} i={i} go={go}/>
 <div className="line foot"><button onClick={()=>change('coach')}><Sparkles size={15}/> Ask coach</button><a href={'/api/pgn/'+g.id}><Download size={15}/>Download PGN</a></div>
 </>
}
function Principles({g,go,train}){
 const mine=g.moves.filter(r=>color(r.i)===g.side&&r.error)
 return <div className="principles"><h2>Principles</h2><p>Review your biggest drops in estimated win chance. Each one links to the position that caused it.</p>
 {mine.length===0&&<p>No drops of five points or more in this sample.</p>}
 {mine.map(m=><div className="problem" key={m.i}><Badge grade={m.grade} size={25}/><div><button className="link" onClick={()=>go(m.i)}>{notation(m.i,m.san)} · {m.theme} <ChevronRight size={14}/></button><small><AnalysisText text={decision(g,m.i)?.summary||m.why} fen={m.fen} moves={[m.uci,...m.reply||[]]}/></small></div><strong>−{m.loss}</strong></div>)}
 {mine.length>0&&<button className="primary full" onClick={()=>train(mine.map(m=>({gid:g.id,i:m.i})))}>Practise these positions <ArrowRight size={16}/></button>}</div>
}
export function Review({start,status,train,go:route,open,toast,update,exploreGame,latest}){
 const [guided,guide]=useState(start.guided??(start.i==null&&start.ideas==null&&start.ply==null))
 const [chats,setChats]=useState({})
 const [sketch,draw]=useState(null),[peek,hover]=useState(null)
 const [g,set]=useState(null),[ply,at]=useState(0),[tab,change]=useState('report'),[flip,setFlip]=useState(false),[arrow,setArrow]=useState(false)
 const [variant,vary]=useState(null),[live,calc]=useState(null),[err,error]=useState('')
 const loaded=useRef(false),scroll=useRef()
 const [pinned,pin]=useState(null)
 const d=React.useMemo(()=>ply?decision(g,ply-1):null,[g,ply])
 const chosen=pinned?.d===d&&pinned.tab===tab&&!variant?pinned.frame:null
 function choose(frame){
   hover(null);setArrow(false)
   pin(frame?{d,tab,frame}:null)
   if(frame&&window.matchMedia('(max-width:790px)').matches&&window.scrollY>170)scroll.current?.closest('.studio')?.scrollIntoView()
 }
 function step(dir){
   if(!chosen)return
   const n=chosen.index+dir
   if(chosen.line.frames[n])choose(frameFor(chosen.line,n))
 }
 const view={d,pin:chosen,choose,peek:hover,step}
 function toggleArrow(value){hover(null);pin(null);setArrow(value)}
 useEffect(()=>{let active=true;api('game/'+start.gid).then(d=>{
  if(!active)return
  set(d)
  if(!loaded.current){
    const mine=d.moves.filter(m=>color(m.i)===d.side&&m.error)
    const important=mine.find(m=>d.recurring[m.i]&&m.i>=4)||mine[0]||d.moves[Math.min(7,d.moves.length-1)]
    at(Math.min(start.ply??start.ideas??((start.i??important?.i??0)+1),d.moves.length))
    setFlip(start.flip??(d.side==='b'))
    change(start.tab??(start.ideas!=null?'ideas':start.i!=null?'moves':'report'));loaded.current=true
  }
 }).catch(e=>error(e.message));return()=>{active=false}},[start.gid,status.version])
 useEffect(()=>{
   if(g)history.replaceState({...history.state,review:{gid:g.id,ply,tab,flip,guided}},'')
 },[g,ply,tab,flip,guided])
 function jump(n){pin(null);hover(null);at(Math.max(0,Math.min(g.moves.length,n)));vary(null);setArrow(false)}
 function go(i){
   jump(i+1);change('moves');scroll.current?.scrollTo(0,0)
 }
 useEffect(()=>{
   if(window.matchMedia('(max-width:790px)').matches&&window.scrollY>170)scroll.current?.closest('.studio')?.scrollIntoView()
 },[ply,arrow,tab])
 useEffect(()=>{scroll.current?.scrollTo(0,0)},[tab,!!variant])
 useEffect(()=>{
   const key=e=>{if(guided||!g||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('[role=dialog],input,textarea,select'))return
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const dir=e.key==='ArrowLeft'?-1:1;if(chosen)step(dir);else jump(ply+dir)}
   if(e.key==='Escape'){vary(null);choose(null);if(tab==='principles')change('report')}}
   window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)
 },[g,ply,tab,chosen,guided])
 useEffect(()=>{if(!variant)return
   calc(null);let alive=true
   api('position',{fen:variant.fen}).then(v=>{if(alive)calc(v)}).catch(e=>toast(e.message));return()=>{alive=false}
 },[variant])
 if(!g)return <Loading err={err}/>
 if(guided)return <Guided {...{g,status,train}} analyse={()=>guide(false)} practice={()=>route("practice")}/>
 const i=Math.max(0,ply-1),m=g.moves[i]
 const plans=()=>{jump(i);change('ideas')}
 const posFen=variant?.fen||g.moves[ply]?.fen||g.final
 const origin=ply+'|'+posFen
 const overlay=peek||chosen||(tab==='ideas'&&sketch?.origin===origin?sketch:null)
 function play(line,from){
   pin(null);hover(null)
   const pos=new Chess(from||variant?.fen||g.moves[ply]?.fen||g.final)
   let before
   for(const mv of line){before=pos.fen();pos.move(mv)}
   const root=variant?.root||overlay?.line?.frames[0]?.before||(arrow?m.fen:g.moves[ply]?.fen||g.final)
   vary({root,fen:pos.fen(),before,last:line.at(-1),moves:[...(variant?.moves||[]),...(overlay?.trace||[]),...pos.history()],previous:variant})
 }
 async function save(){
  try{
   const saved=await api('save/'+g.id+'/'+i,{})
   set(prev=>({...prev,saved:saved?[...prev.saved,i]:prev.saved.filter(n=>n!==i)}))
   toast(saved?'Position saved to Practice':'Removed from saved positions')
  }catch(e){toast(e.message)}
 }
 return <main className="studio">
 <ReviewBoard {...{g,ply,jump,flip,setFlip,variant,save,live,toast}} lesson={overlay} clear={()=>{hover(null);vary(null)}} explore={uci=>play([uci],overlay?.fen||(arrow&&!variant?m.fen:undefined))} arrow={arrow?m.engine?.pv?.[0]:null}/>
 <div className="review card">
 <div className="tabs analysis-tabs">{[['report',BarChart3,'Overview'],['moves',List,'Moves'],['ideas',Lightbulb,'Tactics & ideas'],['coach',Sparkles,'AI coach']].map(([v,I,l])=><button key={v} className={(tab==='principles'?'report':tab)===v&&(!variant||tab==='ideas')?'sel':''} onClick={()=>{pin(null);hover(null);change(v);if(v!=='ideas')vary(null);if(v==='ideas'&&arrow&&!variant)at(Math.max(0,ply-1));setArrow(false)}}><I size={17}/>{l}</button>)}</div>
 <PreviewBar view={view}/>
 <div ref={scroll} className="review-body">
 {tab==='ideas'?<TacticsPanel key={origin} fen={posFen} v={variant?live:g.moves[ply]?.engine} {...{draw,ply,g,variant,train,toast}} undo={()=>vary(variant.previous)} back={()=>vary(null)}/>:variant?<div className="variant"><h2>Explore a line</h2><p><InlineLine fen={variant.root} moves={variant.moves}/></p><MoveIdea fen={variant.before} u={variant.last}/>
 <div className="row"><button className="secondary" onClick={()=>vary(variant.previous)}><RotateCcw size={16}/>Undo</button><button className="primary" onClick={()=>vary(null)}>Back to game</button></div>
 {!live?<Loading text="Stockfish is thinking…"/>:<><h3>Stockfish · {cp(live.cp)}</h3><EngineLines v={live} play={play} fen={variant.fen} hover={hover}/>{!live.pv.length&&<p>Game over</p>}</>}
 <p>Play either side on the board to compare moves. Click a line to jump ahead.</p></div>:
 tab==='report'?<Overview guidedReview={()=>guide(true)} tab={v=>{setArrow(false);change(v)}} {...{view,g,ply,jump,go,train,status,arrow,latest,open}} setArrow={toggleArrow} principles={()=>{choose(null);change('principles')}} deep={()=>api('deep/'+g.id,{}).then(update).catch(e=>toast(e.message))}/>:
 tab==='principles'?<Principles {...{g,go,train}}/>:
 ply===0?<><h2>Starting position</h2><p className="move-why">Choose a move to {tab==='coach'?'ask the coach about it.':'see its grade and compare it with Stockfish’s choice.'}</p>
 <Moves g={g} i={-1} go={n=>jump(n+1)}/></>:
 tab==='coach'?<Coach key={i} {...{view,g,i,m,hover,plans,chats,setChats}}/>:
 <MoveDetail {...{view,g,i,go,train,arrow,change,exploreGame,plans}} setArrow={toggleArrow}/>}
 </div></div></main>
}
