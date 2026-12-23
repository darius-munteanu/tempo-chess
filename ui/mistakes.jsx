import React,{useState,useEffect,useMemo} from 'react'
import {ArrowRight,ArrowUpRight,ChevronLeft,ChevronRight,Target,RotateCcw,ListChecks,Check} from 'lucide-react'
import {api,Loading,Badge,Dot,notation,fmtDate,opp,color} from './ui'
import {Session} from './practice'

const defaults={q:'',kind:'',side:'',grade:'',phase:'',theme:'',order:'recent',seen:''}
function read(k,fallback){try{return JSON.parse(localStorage.getItem(k))||fallback}catch{return fallback}}
function Filter({name,values,f,set,label}){
 return <select aria-label={label} value={f[name]} onChange={e=>set(name,e.target.value)}>
 <option value="">{label}</option>
 {values.map(v=>{const [value,text]=typeof v==='string'?[v,v]:v;return <option key={value} value={value}>{text}</option>})}</select>
}
async function load(){
 const [games,groups]=await Promise.all([api('games'),api('mistakes')])
 const rows=[]
 for(const g of games){
   let marks=groups[g.id]
   // A signed-in server may have synced newer games since the upgrade.
   if(!marks&&g.acc!=null){
     const report=await api('game/'+g.id)
     marks=report.moves.filter(m=>color(m.i)===g.side&&['Inaccuracy','Mistake','Miss','Blunder'].includes(m.grade))
   }
   for(const mark of marks||[])rows.push({...mark,gid:g.id,opp:g[opp(g.side)],id:g.id+'-'+mark.i,g})
 }
 return rows
}
export function Mistakes({open,toast,status}){
 const [rows,put]=useState(null),[err,fail]=useState(''),[f,filters]=useState(()=>{
    const game=new URLSearchParams(location.search).get('gameId')
    return game?{...defaults,q:game}:read('tempoFilters',defaults)
 })
 const [expanded,expand]=useState(false)
 const [queue,start]=useState(null),[page,turn]=useState(0),[seen,mark]=useState(()=>read('tempoSeen',{}))
 useEffect(()=>{let alive=true;load().then(data=>{if(alive)put(data)}).catch(e=>{if(alive)fail(e.message)});return()=>{alive=false}},[status.version])
 const groups=useMemo(()=>[...new Set((rows||[]).map(x=>x.theme))].sort(),[rows])
 const result=useMemo(()=>{
   const q=f.q.toLowerCase().trim()
   let r=(rows||[]).filter(x=>(!f.kind||x.g.kind===f.kind)&&(!f.side||x.g.side===f.side)&&(!f.grade||(f.grade==='serious'?x.grade!=='Inaccuracy':x.grade===f.grade))&&(!f.phase||x.phase===f.phase)&&(!f.theme||x.theme===f.theme)&&(!q||[x.g.name,x.g.eco,x.opp,x.theme,x.gid,fmtDate(x.g.ts)].join(' ').toLowerCase().includes(q))&&(!f.seen||(f.seen==='new'?!seen[x.id]:f.seen===seen[x.id])))
   if(f.order==='loss')r.sort((a,b)=>b.loss-a.loss)
   if(f.order==='old')r.sort((a,b)=>a.g.ts-b.g.ts||a.i-b.i)
   return r
 },[rows,f,seen])
 function apply(v){history.replaceState(null,'','/#mistakes');filters(v);localStorage.setItem('tempoFilters',JSON.stringify(v));turn(0)}
 function set(k,v){apply({...f,[k]:v})}
 const previousScroll=React.useRef(0)
 React.useLayoutEffect(()=>{
   if(queue)window.scrollTo(0,0)
   else if(previousScroll.current){window.scrollTo(0,previousScroll.current);previousScroll.current=0}
 },[queue])
 function run(list){if(list)previousScroll.current=window.scrollY;start(list)}
 function rating(card,ok){
   const next={...seen,[card.id]:ok?'clean':'retry'}
   mark(next);localStorage.setItem('tempoSeen',JSON.stringify(next))
 }
 if(queue)return <Session queue={queue} open={open} toast={toast} done={()=>run(null)} onAttempt={rating} archive/>
 if(!rows)return <Loading text="Finding your mistakes…" err={err}/>
 const unseen=result.filter(x=>!seen[x.id])
 const per=25,last=Math.max(0,Math.ceil(result.length/per)-1),p=Math.min(page,last)
 const first=p*per
 const shared={f,set}
 const tags=Object.keys(defaults).filter(k=>k!=='q'&&f[k]!==defaults[k])
 const pool=unseen.length?unseen:result
 function shortSet(){
   const ranked=pool.slice(0,100).sort((a,b)=>b.loss-a.loss)
   const games=new Set(),first=[],rest=[]
   for(const x of ranked){
     if(games.has(x.gid))rest.push(x)
     else {games.add(x.gid);first.push(x)}
   }
   run(first.concat(rest).slice(0,5))
 }
 return <main className="page errors-page">
 <div className="page-top"><div><h1>All mistakes</h1><p>{rows.length.toLocaleString()} decisions across your archive · your moves only</p></div>
 <div className="row"><button className="secondary" onClick={()=>apply(defaults)}><RotateCcw size={15}/>Clear filters</button>
 <button className="secondary" disabled={!result.length} onClick={()=>run(pool)}><Target size={17}/>{unseen.length?(unseen.length<result.length?'Continue':'Work through all'):'Practise again'} </button><button className="primary" disabled={!pool.length} onClick={shortSet}>Practise {Math.min(5,pool.length)} <ArrowRight size={16}/></button></div></div>
 <section className="card error-tools">
 <div className="quick-errors"><input type="search" aria-label="Find mistakes" placeholder="Opening, opponent, date or game…" value={f.q} onChange={e=>set('q',e.target.value)}/>
 <button className="secondary" aria-pressed={f.grade==='Blunder'} onClick={()=>set('grade',f.grade==='Blunder'?'':'Blunder')}>Blunders</button>
 <button className="secondary" aria-expanded={expanded} onClick={()=>expand(!expanded)}>Filters {tags.length||''}</button>
 </div>
 {tags.length>0&&<div className="filter-tags">{tags.map(k=><button key={k} className="link gold" onClick={()=>set(k,defaults[k])}>{({serious:'10+ points lost',clean:'Solved',retry:'Try again',new:'Unseen',w:'White',b:'Black',loss:'Biggest loss',old:'Oldest games'})[f[k]]||f[k]} ×</button>)}</div>}
 {expanded&&<div className="error-filters">
 <Filter {...shared} name="grade" label="All grades" values={[[ 'serious','10+ points lost'],'Blunder','Miss','Mistake','Inaccuracy']}/>
 <Filter {...shared} name="phase" label="All phases" values={['Opening','Middlegame','Endgame']}/>
 <Filter {...shared} name="theme" label="All themes" values={groups}/>
 <Filter {...shared} name="kind" label="All speeds" values={[...new Set(rows.map(x=>x.g.kind))].map(k=>[k,k[0].toUpperCase()+k.slice(1)])}/>
 <Filter {...shared} name="side" label="Both sides" values={[['w','White'],['b','Black']]}/>
 <Filter {...shared} name="seen" label="All progress" values={[['new','Unseen'],['clean','Solved'],['retry','Try again']]}/>
 <select aria-label="Sort mistakes" value={f.order} onChange={e=>set('order',e.target.value)}><option value="recent">Latest games</option><option value="loss">Biggest loss</option><option value="old">Oldest games</option></select></div>}
 <div className="line error-count"><b>{result.length.toLocaleString()} matches</b><span><ListChecks size={16}/>{result.length-unseen.length} attempted in this list · {unseen.length.toLocaleString()} unseen</span></div>
 <div className="metre"><i style={{width:(result.length?100*(1-unseen.length/result.length):0)+'%'}}/></div>
 </section>
 <section className="card error-rows">
 {result.slice(first,first+per).map(x=><div className="error-item" key={x.id}>
 <button className="error-info" onClick={()=>open(x.gid,x.i)}><Badge grade={x.grade} size={25}/><div><b>{notation(x.i,x.san)} · {x.grade}</b><small>{x.theme} · {x.phase}</small></div>
 <div><b><Dot side={x.g.side}/>{x.opp} <ArrowUpRight size={14}/></b><small>{x.g.name.split(':')[0]} · {x.g.kind} · {fmtDate(x.g.ts)}</small></div>
 <strong title="Estimated win chance lost in percentage points">−{x.loss} pp</strong></button>
 <button className="secondary" onClick={()=>run([x])}>{seen[x.id]==='clean'?<Check size={15}/>:<Target size={15}/>}{seen[x.id]?'Retry':'Train'}</button></div>)}
 {!result.length&&<p className="pad">No positions match these filters.</p>}
 <div className="line pad"><small>{result.length?first+1:0}–{Math.min(first+per,result.length)} of {result.length.toLocaleString()}</small><div className="row"><button className="secondary icon" aria-label="Previous page" disabled={!p} onClick={()=>{turn(p-1);window.scrollTo(0,0)}}><ChevronLeft/></button><span>{p+1} / {last+1}</span><button aria-label="Next page" className="secondary icon" disabled={p===last} onClick={()=>{turn(p+1);window.scrollTo(0,0)}}><ChevronRight/></button></div></div>
 </section>
 <p className="method">Each occurrence counts, including repeated positions. A drop of five percentage points in estimated win chance qualifies. Click a row to review the game or Train to retry just that position. Your first attempt in each run updates this browser’s progress. Continue skips attempted positions. Use Try again to revisit misses and hints.</p>
 </main>
}
