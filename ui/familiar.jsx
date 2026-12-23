import {AnalysisText,InlineLine} from './preview'
import {TryBoard} from './tryboard'
import React,{useState} from 'react'
import {Timer,Target,ArrowRight,ChevronRight,Layers,BookOpen,Lightbulb} from 'lucide-react'
import {useData,Loading,notation,sideName,fmtDate,Dot,Badge} from './ui'
import {Board} from './board'
import './familiar.css'

const time=t=>t==null?'—':t<60?t+'s':Math.floor(t/60)+'m '+Math.floor(t%60)+'s'
const id=r=>r.gid+'-'+r.i
const link=(tag,gid,i)=>'/?setup='+tag+(gid?'&pick='+gid+'-'+i:'')+'#deep'
const ideas=(gid,i)=>'/?ideas='+i+'#'+gid
const london='/?course=study-cd1d557dacbf5061&tree=1#openings'

export function GameClues({g,compact=false,show}){
 const clues=g.setups||[],slow=g.pauses?.[0],m=g.moves[slow]
 if(!clues.length&&!m)return null
 return <div className={'clues'+(compact?' compact-clues':'')}>
 <div className="eyebrow"><Layers size={15}/>{compact?'Latest game · '+g[g.side==='w'?'b':'w']:'Familiar decisions'}</div>
 {clues.slice(0,compact?3:clues.length).map(r=><a key={r.tag} href={link(r.tag,g.id,r.i)}>{r.title}<b>{r.count} games</b><ChevronRight size={14}/></a>)}
 {m&&<a href={ideas(g.id,slow)} onClick={show?e=>{e.preventDefault();show(slow)}:undefined}><Timer size={15}/>{time(m.spent)} on {notation(slow,m.san)} <b>{m.grade}</b><ChevronRight size={14}/></a>}
 </div>
}
export function Latest({gid,version}){
 const {data}=useData('game/'+gid,version)
 return data?<GameClues g={data} compact/>:null
}
export function Similar({g,ply}){
 const r=g.setups?.find(x=>x.i===ply)
 if(!r)return null
 return <a className="similar" href={link(r.tag,g.id,r.i)}><Layers size={15}/>{r.title} · {r.count} games <ChevronRight size={14}/></a>
}

export function Familiar({query,status,train}){
 const params=new URLSearchParams(location.search)
 const {data,err}=useData('setups'+query,status.version)
 const saved=history.state?.familiar||{}
 const [reply,filter]=useState(saved.reply||'')
 const [group,set]=useState(params.get('setup')||''),[active,select]=useState(saved.active??params.get('pick')??''),[n,more]=useState(saved.n||12),[sort,order]=useState(saved.sort||'recent')
 React.useEffect(()=>{
   history.replaceState({...history.state,familiar:{reply,active,n,sort}},'')
 },[reply,active,n,sort,group])
 if(!data)return <Loading err={err} text="Finding similar positions…"/>
 const groups=[...data.groups]
 if(data.pauses.length)groups.push({tag:'pauses',title:'Long thinks',rows:data.pauses,cue:'You spent 30 seconds or more on one move in a timed game.',plan:'Find the threat that made the choice hard. Try the decision again. If your move was sound, work backwards to the first moment you could have anticipated the problem.'})
 const selected=groups.find(x=>x.tag===group)||groups[0]
 if(!selected)return <div className="empty card">No repeated setups or long thinks in this selection. Try a wider period.</div>
 const slow=selected.tag==='pauses'
 const ranked=new Map()
 for(const x of selected.rows)if(x.best)ranked.set(x.best,(ranked.get(x.best)||0)+1)
 const choices=[...ranked.entries()].sort((a,b)=>b[1]-a[1])
 const valid=reply==='errors'?selected.rows.some(r=>r.error):ranked.has(reply)
 const rows=selected.rows.filter(x=>!valid||(reply==='errors'?x.error:x.best===reply))
 if(sort==='time')rows.sort((a,b)=>(b.spent||0)-(a.spent||0))
 if(sort==='loss')rows.sort((a,b)=>(b.loss||0)-(a.loss||0))
 const r=rows.find(x=>id(x)===active)||rows[0]
 const errors=selected.rows.filter(x=>x.error)
 const slowest=rows.reduce((a,b)=>a.spent>b.spent?a:b)
 function switchTo(t){set(t);select('');filter('');more(12);order('recent');window.history.replaceState(history.state,'',link(t))}
 const queue=rows.filter(x=>x.best)
 return <div className="familiar">
 <div className="setup-tags">{groups.map(t=><button key={t.tag} className={selected===t?'on':''} onClick={()=>switchTo(t.tag)}>{t.tag==='pauses'&&<Timer size={15}/>}{t.title} <b>{t.rows.length}</b></button>)}</div>
 <div className="split">
 <section className="card list-card">
 <div className="replies">
 <div className="line"><b>{slow?'Review by time or accuracy':'Compare Stockfish’s first choices'}</b><button className={reply==='errors'&&valid?'gold link':'link'} disabled={!errors.length} onClick={()=>{filter(reply==='errors'?'':'errors');more(12);select('')}}>{errors.length} errors</button></div>
 {!slow&&<div className="reply-filters">
 <button className={!valid?'on':''} onClick={()=>{filter('');select('');more(12)}}>All {selected.rows.length}</button>
 {choices.slice(0,4).map(([move,count])=><button key={move} className={move===reply?'on':''} onClick={()=>{filter(move);select('');more(12)}}>{move} <span>{count}</span></button>)}
 {choices.length>4&&<select aria-label="Filter by Stockfish move" value={choices.slice(4).some(x=>x[0]===reply)?reply:''} onChange={e=>{filter(e.target.value);select('');more(12)}}><option value="">More</option>{choices.slice(4).map(([move,count])=><option key={move} value={move}>{move} · {count}</option>)}</select>}
 </div>}
 </div>
 <div className="line pad"><span>{rows.length} {slow?'decisions':rows.length===1?'game':'games'}{valid&&reply==='errors'&&<> · Errors only <button className="link gold" onClick={()=>filter('')}>Clear</button></>}</span>
 <select aria-label="Order decisions" value={sort} onChange={e=>{order(e.target.value);select('');more(12)}}><option value="recent">Recent first</option><option value="time">Longest think</option><option value="loss">Biggest error</option></select></div>
 {rows.slice(0,n).map(x=><button key={id(x)} className={'position-row '+(x===r?'active':'')} onClick={()=>{select(id(x));if(innerWidth<=750)document.querySelector('.setup-detail')?.scrollIntoView({block:'start'})}}>
 <Board mini fen={x.fen} flip={x.side==='b'}/><div className="grow"><h4><Dot side={x.side}/>vs {x.opp}</h4><p>{fmtDate(x.ts)} · {x.name.split(':')[0]}</p>
 <span className="row"><Badge grade={x.grade} size={15}/>{notation(x.i,x.san)} · {x.grade} · {time(x.spent)}</span></div><ChevronRight size={15}/></button>)}
 {rows.length>n&&<button className="full link pad" onClick={()=>more(n+20)}>More decisions</button>}</section>
 <section className="card position-detail setup-detail">
 <div className="eyebrow">{slow?<Timer size={16}/>:<Layers size={16}/>}{slow?'Time on the clock':'Same setup, different games'}</div>
 <h2>{selected.title}</h2>
 <p><AnalysisText text={selected.cue} fen={r.fen}/> {!slow&&'Each game counts once, at your first decision with these pieces in place.'}</p>
 <div className="pos-intro setup-context">
 <h4>{r.side==='w'?'White':'Black'} to move</h4><small>{fmtDate(r.ts)}{r.prev&&<> · <AnalysisText text={'After '+r.prev} fen={r.fen}/></>}</small>
 {valid&&<button className="link gold" onClick={()=>filter('')}>{reply==='errors'?'Errors only':'Stockfish prefers '+reply} · Clear filter</button>}
 </div>
 <TryBoard key={id(r)} row={r}><div className="played-detail">
 In the game · 
 <b><InlineLine fen={r.fen} moves={[r.san]} numbered/> · {time(r.spent)}</b>
 <p className="row"><Badge grade={r.grade} size={16}/>{r.grade}{r.error&&' · −'+r.loss+' pts'}</p>
 </div></TryBoard>
 <div className="habit-plan"><Lightbulb size={17}/><p><AnalysisText text={selected.plan} fen={r.fen}/></p></div>
 <div className="row"><a className="primary grow" href={ideas(r.gid,r.i)}>See both plans <ArrowRight size={16}/></a>
 <button className="secondary grow" disabled={!r.best} onClick={()=>train([r])}><Target size={16}/>Try this position</button></div>
 <div className="line setup-next">
 {['london','bishops'].includes(selected.tag)?<a className="link gold" href={london}><BookOpen size={16}/>Learn the London lines</a>:slowest.spent>0?<button className="link" onClick={()=>{select(id(slowest));order('time')}}>Longest think · {time(slowest.spent)}</button>:null}
 {queue.length>1&&<button className="link gold" onClick={()=>train(queue.slice(0,5))}>Train {Math.min(5,queue.length)} decisions <ArrowRight size={14}/></button>}</div>
 </section></div>
 <p className="subtle">Setups match piece locations on your turns through move 23. The same setup can call for a different move. Errors cost at least 5 points of estimated win chance.</p></div>
}
