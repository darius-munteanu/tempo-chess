import React,{useState,useEffect} from 'react'
import {ArrowRight,ArrowUpRight,Sparkles,Target,ChevronRight} from 'lucide-react'
import {useData,api,pct,Loading,notation,Dot,FilterKind,Seg,fmtDate} from './ui'
import {Familiar} from './familiar'
import {OpeningLab} from './lab'
export function Deep({status,open,train,toast,exploreGame}){
 const saved=history.state?.deep||{}
 const [side,setSide]=useState(saved.side||''),[kind,setKind]=useState(saved.kind||''),[limit,range]=useState(saved.limit||'0')
 const [lab,setLab]=useState(()=>saved.lab||{q:new URLSearchParams(location.search).get('opening')||''})
 const [tab,change]=useState(new URLSearchParams(location.search).has('setup')?'setups':saved.tab||(new URLSearchParams(location.search).has('opening')?'open':'problems'))
 const [focus,choose]=useState(saved.focus||0),[advice,setAdvice]=useState(''),[busy,wait]=useState(false)
 const query='?kind='+kind+'&side='+side+'&limit='+limit
 const {data:d,err}=useData('insights'+query,status.version)
 const detail=React.useRef(null),initial=React.useRef(true)
 useEffect(()=>{
   if(initial.current){initial.current=false;return}
   setAdvice('');setLab(({q,sort,expanded})=>({q,sort,expanded}));choose(0)
 },[query])
 useEffect(()=>{
   history.replaceState({...history.state,deep:{side,kind,limit,lab,tab,focus}},'')
 },[side,kind,limit,lab,tab,focus])
 function showDetail(){
   if(window.matchMedia('(max-width:790px)').matches)requestAnimationFrame(()=>detail.current?.scrollIntoView({block:'start'}))
 }
 if(!d)return <Loading err={err} text="Matching positions across your games…"/>
 const problem=d.problems[focus]||d.problems[0]
 const reset=()=>{setLab({});setSide('');setKind('');range('0')}
 async function ask(){wait(true);try{setAdvice((await api('lesson'+query,{})).message)}catch(e){toast(e.message)}finally{wait(false)}}
 return <main className="page insights">
 <div className="page-top"><div><h1>My patterns</h1><p>{d.overall.n.toLocaleString()} of {d.n} standard games reviewed · {d.shared.length} repeated opening positions</p></div>
 <div className="filters"><select value={limit} onChange={e=>range(e.target.value)} aria-label="Period"><option value="0">All games</option><option value="30">Last 30</option><option value="100">Last 100</option><option value="300">Last 300</option></select><FilterKind kind={kind} set={setKind}/><Seg options={[['','Both'],['w','White'],['b','Black']]} active={side} onChange={setSide}/></div></div>
 {!d.n?<div className="card empty">No games in this selection.<button className="secondary" onClick={reset}>Clear filters</button></div>:<>
 {tab!=='setups'&&<><div className="stat-grid">{[['opening','Opening accuracy'],['tactics','Tactical accuracy'],['conversion','Conversion'],['blunders','Blunders / game']].map(([k,label])=>{
 const diff=d.recent[k]!=null&&d.prior[k]!=null?(d.recent[k]-d.prior[k]).toFixed(1):null
 return <div className="card stat" key={k}><span>{label}</span><strong>{k==='blunders'?d.overall[k]??'—':pct(d.overall[k])}</strong>
 {diff!=null&&<small className={+diff===0?'':(+diff>0)===(k!=='blunders')?'positive':'negative'}>{diff>0?'+':''}{diff} <span>last {d.recent.n} vs previous {d.prior.n}</span></small>}</div>})}</div>
 <div className="coach-strip"><Sparkles size={21}/><div>{advice||<><b>{d.overall.fast.toLocaleString()} of {d.overall.errors.toLocaleString()} errors</b> came in under four seconds. {d.problems[0]&&<>The biggest theme by total win chance lost was <b>{d.problems[0].theme.toLowerCase()}</b>.</>}</>}</div>{d.problems[0]?.examples.length>0&&<button onClick={()=>train((d.problems[0].drill||d.problems[0].examples).slice(0,5))} title={'Practise '+d.problems[0].theme.toLowerCase()}><Target size={16}/>Train this pattern</button>}<button onClick={ask} disabled={busy}>{busy?'Thinking…':advice?'Refresh plan':'Ask for a plan'} <ArrowRight size={15}/></button></div>
 </>}
 <div className="subnav">{[['problems','Mistake patterns'],['open','Opening lab'],['setups','Familiar setups'],['families','Repertoire']].map(([v,t])=><button key={v} onClick={()=>{change(v);window.history.replaceState(history.state,'',v==='setups'?'/?setup=#deep':'/#deep')}} className={tab===v?'sel':''}>{t}</button>)}</div>
 {tab==='setups'&&<Familiar {...{query,status,train}}/>}
 {tab==='open'&&<OpeningLab positions={d.shared} {...{lab,setLab,reset,open,train,exploreGame,detail,showDetail}}/>}
 {tab==='problems'&&(problem?<div className="split"><section className="card list-card">{d.problems.map((p,i)=><button className={'theme-row '+(p===problem?'active':'')} key={p.theme} onClick={()=>{choose(i);showDetail()}}><div className="line"><b>{p.theme}</b><span>{p.n} errors</span></div><div className="meter"><span style={{width:p.impact/d.problems[0].impact*100+'%'}}/></div><small>{p.impact} total win chance points lost</small></button>)}</section>
 <section ref={detail} className="card position-detail"><h2>{problem.theme}</h2><p>Start with costly mistakes from different games. The first move is hidden until you try it.</p>
 <button className="primary full" onClick={()=>train((problem.drill||problem.examples).slice(0,10))}>Train {Math.min(10,(problem.drill||problem.examples).length)} positions <ArrowRight size={17}/></button>
 {problem.examples.map(e=><button key={e.gid+':'+e.i} className="match-row" onClick={()=>open(e.gid,e.i)}><Dot side={e.side}/><div className="grow">{e.opp}<small>{e.phase} · {fmtDate(e.ts)}</small></div><span>{notation(e.i,e.san)}</span><b className="negative">−{e.loss}</b><ChevronRight size={15}/></button>)}</section></div>:<p>No matching errors.</p>)}
 {tab==='families'&&<section className="card table-wrap"><table><thead><tr>{['Opening','Games','Wins','Opening accuracy','Errors',''].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{d.families.map(f=><tr key={f.name+f.side} onClick={()=>{setSide(f.side);setLab({q:f.name,expanded:f.name});change('open');window.scrollTo(0,0)}}><td><Dot side={f.side}/> {f.name}</td><td>{f.n}</td><td>{f.wins}</td><td>{pct(f.accu)}</td><td>{f.bad}</td><td><button className="link" onClick={e=>{e.stopPropagation();open(f.gid)}}>Latest <ArrowUpRight size={14}/></button></td></tr>)}</tbody></table></section>}
 <p className="method">Equal positions reached by different move orders are grouped together. Each game counts once per position. Errors cost at least 5 percentage points of estimated win chance. The time filter compares the median share of starting time plus 40 increments, using positions with clocks in at least two games. Small samples carry more uncertainty. Impact favours frequent, costly errors.</p>
 </>}</main>
}
