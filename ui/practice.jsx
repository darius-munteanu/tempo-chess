import {dayKey,savedRun,remember,startDay,Progress,cue,consequence} from './guided'
import {AnalysisText,InlineLine} from './preview'
import {Consequence} from './tryboard'
import React,{useEffect,useState} from 'react'
import {Chess} from 'chess.js'
import {ChartNoAxesColumn,Target,Swords,ArrowRight,BookOpen,Clock3,Bookmark,ChevronRight,RotateCcw,Lightbulb,Eye,Check,CheckCircle2,ChevronLeft,ChevronDown,Flame,RefreshCw,GraduationCap,Brain,CalendarDays,Flag,Timer} from 'lucide-react'
import {Board} from './board'
import {api,useData,Loading,fmtDate,sideName,opp,color,notation,cp,Dot,Seg} from './ui'
import {MoveIdea,Walk} from './teaching'
import {CustomLine,EvalRail,useReplay} from './explore'
import {Patterns} from './patterns'
export function Practice({patterns,go,toast,...props}){
 if(patterns)return <Patterns go={go} toast={toast}/>
 return <PersonalPractice {...props} go={go}/>
}
function PersonalPractice({train,status,open,go}){
 const {data:d,err}=useData('plan',status.version)
 const [chosen,change]=useState(history.state?.practiceView)
 useEffect(()=>{history.replaceState({...history.state,practiceView:chosen},'')},[chosen])
 if(!d)return <Loading err={err}/>
 const view=chosen||(d.due.length?'due':'openings')
 const saved=savedRun('daily-'+dayKey())
 const next=saved?.queue||d.plan
 const remaining=next.slice(saved?.idx||0)
 const reviews=remaining.filter(c=>c.due).length
 const weekly=d.week.reduce((sum,n)=>sum+n,0)
 const sets=[['due','Due',Clock3],['openings','Openings',BookOpen],['tactics','Tactics',Target],['other','Other errors',Brain],['saved','Saved',Bookmark],['upcoming','Scheduled',CalendarDays]]
 return <main className="page practice"><div className="page-top"><div><h1>Practice</h1><p>Train from your own games. Your moves are checked locally by Stockfish.</p></div>
 <div className="row">{d.streak>0&&<span className="streak"><Flame size={17}/>{d.streak} day streak</span>}<button className="secondary" onClick={()=>train([{gid:d.plan[0]?.gid||'start',i:0,spar:true}])}><Swords size={17}/>Play Stockfish</button></div></div>
 <div className="practice-top">
 <div className="session card"><div className="art"><img src="/tempo.svg"/></div><span className="eyebrow"><GraduationCap size={17}/>Today’s training</span>
 <h2>{saved?.idx?'Resume · '+saved.idx+' of '+next.length:d.today>=5?'Daily goal reached':d.today+' / 5 attempts'}</h2>
 <progress aria-label="Daily practice goal" max="5" value={Math.min(5,d.today)}/>
 <p>{!remaining.length?'No positions waiting. Try pattern training below.':reviews+' due reviews · '+(remaining.length-reviews)+' fresh positions. '+d.due.length+' due in total.'}</p>
 <button className="primary" disabled={!remaining.length} onClick={()=>startDay(train,next)}>{saved?.idx?'Resume session':d.today>=5?'Extra practice':'Start session'}<ArrowRight size={17}/></button></div>
 <section className="card recent"><div className="line"><h3>Last 7 days</h3><small>{weekly} {weekly===1?'attempt':'attempts'}</small></div><div className="week">{d.week.map((n,i)=><div key={i}><strong>{n}</strong><i style={{height:Math.max(3,60*n/Math.max(10,...d.week))}}/><span>{new Date(Date.now()-(6-i)*86400000).toLocaleDateString('en-GB',{weekday:'short'})}</span></div>)}</div>
 <div className="line"><span>First try · last {Math.min(50,d.total)}</span><b>{d.total?Math.round(d.success/Math.min(50,d.total)*100)+'%':'—'}</b></div></section></div>
 <Progress stats={d.progress}/>
 {d.helped&&<p className="method">Assisted first attempts since tracking began · {d.helped.hint||0} with a hint · {d.helped.reveal||0} revealed</p>}
 <button className="pattern-call" onClick={()=>go('patterns')}><div className="pattern-icon"><Target size={23}/></div><div className="grow"><h4>Pattern training</h4><p>Practise forks, loose pieces and defence in new positions from your openings.</p></div><b>Build a set <ArrowRight size={16}/></b></button>
 <button className="link gold to-errors" onClick={()=>go('mistakes')}>Work through all my mistakes <ArrowRight size={16}/></button>
 <div className="subnav">{sets.map(([k,name,I])=><button key={k} className={view===k?'sel':''} onClick={()=>change(k)}><I size={15}/>{name} <small>{d[k].length}</small></button>)}</div>
 {!d[view].length?<div className="card empty">{view==='saved'?'Bookmark a move under the review board to practise it here.':view==='due'?'You’re caught up. Missed positions return in 10 minutes.':view==='upcoming'?'After each attempt, your next review will appear here.':'No positions waiting in this set.'}</div>:<>
 <div className="line pad"><span>Choose a position or train the first {Math.min(10,d[view].length)}.</span><button className="link" onClick={()=>train(d[view].slice(0,10))}>Train set <ArrowRight size={17}/></button></div>
 <div className="practice-grid">{d[view].map(c=><button className="card puzzle" key={c.gid+':'+c.i} onClick={()=>train([c])}><Board mini fen={c.fen} flip={color(c.i)==='b'}/><div className="grow"><small>{sideName(color(c.i))} to move · {1+Math.floor(c.i/2)}</small><h4>{view==='openings'?c.name.split(':')[0]:c.theme}</h4><p>{c.n>1?c.n+' games':c.phase||'From your games'}</p>{c.due>0&&<small>{new Date(c.due*1000).toLocaleString('en-GB',{dateStyle:'short',timeStyle:'short'})}</small>}</div><ChevronRight size={18}/></button>)}</div></>}
 <p className="method">First try counts. A hint or miss schedules a retry in ten minutes. Unassisted successes extend the interval to 1, 3, 7, 14, 30, 60 and 90 days. Practice sets show up to 40 fresh positions at a time.</p></main>
}

export function Session({queue,done,open,toast,onAttempt,archive=false,fromLab=false,returnToGame}){
 const run=queue[0]?.run
 const [saved]=useState(()=>run?savedRun(run):null)
 const [idx,next]=useState(saved?.idx||0),[score,setScore]=useState(saved?.score||{})
 function scored(ok){
   onAttempt?.(queue[idx],ok)
   const updated={...score,[idx]:ok}
   setScore(updated)
   if(run)remember(run,idx+1===queue.length?{complete:true}:{queue:queue.map(({firstMove,...c})=>c),idx:idx+1,score:updated})
 }
 const c=queue[idx]
 useEffect(()=>{window.scrollTo(0,0)},[idx])
 const correct=Object.values(score).filter(Boolean).length
 if(!c)return <main className="page"><div className="finish card"><CheckCircle2 size={48}/><h1>Session complete</h1>
 <h2>{correct} / {queue.length} correct on the first try</h2>
 <p>{correct===queue.length?'You solved every position without help.':(queue.length-correct)+(queue.length-correct===1?' position needs':' positions need')+' another look. Review the first one now or come back after a break.'}</p>
 <div className="next-cue"><small>In your next game</small><h3>{cue((queue.find((x,i)=>!score[i])||queue[0]).theme)}</h3></div>
 <div className="row">{correct<queue.length&&<button className="secondary" onClick={()=>{const r=queue.find((_,i)=>!score[i]);open(r.gid,r.i)}}>Review first miss</button>}
 {returnToGame&&<button className="secondary" onClick={returnToGame}>Return to game</button>}
 <button onClick={done} className="primary">{archive?'Back to mistakes':fromLab?'Back to Opening lab':'Back to practice'}</button></div></div></main>
 return <Drill key={idx} {...{c,done,open,toast,idx,archive,fromLab}} total={queue.length} advance={()=>next(idx+1)} record={scored}/>
}
function Drill({c,done,open,toast,idx,total,advance,record,archive,fromLab}){
 const {data:g,err}=useData(c.gid==='start'?'ping':'game/'+c.gid)
 const m=g?.moves?.[c.i]
 const [fen,setFen]=useState(null),[last,setLast]=useState(null),[checking,wait]=useState(false),[hint,help]=useState(null),[res,result]=useState(null),[used,mark]=useState(false),[spar,mode]=useState(!!c.spar),[skill,level]=useState(3),[steps,step]=useState(0),[hist,history]=useState([])
 const [cursor,cue]=useState(c.rehearse?c.i%2:c.i),[missed,warn]=useState(false)
 const replay=useReplay(),preview=replay.frame
 const assisted=React.useRef(false)
 const [bar,showBar]=useState(()=>{try{return localStorage.getItem('drillEval')==='1'}catch{return false}})
 const toggleBar=()=>{showBar(!bar);try{localStorage.setItem('drillEval',bar?'0':'1')}catch{}}
 const [compare,toggleCompare]=useState(false)
 useEffect(()=>{if(preview)toggleCompare(false)},[preview])
 const first=React.useRef(c.firstMove)
 useEffect(()=>{if(m&&first.current){const u=first.current;first.current=null;attempt(u)}},[m])
 const origin=c.spar?new Chess().fen():m?.fen
 if(!origin)return <Loading err={err}/>
 if(cursor<c.i){
    const mv=g.moves[cursor]
    return <main className="studio drill"><div className="board-wrap">
    <Board quiz fen={mv.fen} flip={c.i%2===1} last={g.moves[cursor-1]?.uci} onMove={move=>{if(move===mv.uci){warn(false);cue(cursor+2)}else warn(true)}}/></div>
    <div className="card drill-panel"><span className="eyebrow"><BookOpen size={16}/> Opening rehearsal</span><h2>{g.name}</h2>
    <p>Replay your opening moves. The engine test begins at move {Math.floor(c.i/2)+1}. Earlier moves just reconstruct the position.</p>
    <h3>{sideName(color(cursor))} · Move {Math.floor(cursor/2)+1}</h3>
    <div className="trail">{cursor?<InlineLine fen={g.moves[0].fen} moves={g.moves.slice(0,cursor).map(m=>m.uci)} numbered/>:'Starting position'}</div>
    {missed&&<p className="gold">In this game you played <InlineLine fen={mv.fen} moves={[mv.uci]}/>. Try it to continue the line.</p>}
    <div className="row"><button className="secondary" onClick={()=>warn(true)}>Show move</button><button className="primary" onClick={()=>cue(c.i)}>Skip to decision</button></div><button className="link" onClick={done}>End session</button></div></main>
 }
 const mySide=color(c.i),cur=fen||origin,b=new Chess(cur)
 const over=b.isGameOver()||hist.length>220
 const turn=b.turn()===mySide
 const reset=()=>{replay.close();setFen(origin);result(null);setLast(null);help(null);step(0);history([])}
 async function reply(after,isSpar){
   if(after.isGameOver())return
   const out=await api('position',isSpar?{fen:after.fen(),skill}:{fen:after.fen(),deep:true})
   const response=isSpar?out.move:out.pv?.[0]
   if(response){after.move(response);setLast(response);setFen(after.fen());history(v=>[...v,after.history().at(-1)]);step(s=>s+1)}
 }
 async function attempt(move){
   if(checking||over||!turn||res?.correct||res?.reveal)return
   wait(true)
   try{
     if(spar){
       b.move(move);setFen(b.fen());setLast(move);history(v=>[...v,b.history().at(-1)])
       await reply(b,true);return
     }
     const out=await api('try/'+c.gid+'/'+c.i,{move,fen:cur,record:!used&&!steps,hint:assisted.current})
     if(!used&&!steps){record(out.correct&&!assisted.current);mark(true)}
     result({...out,reveal:!move,from:cur,move,scheduled:res?.scheduled||out.due})
     if(out.correct){b.move(move);setFen(b.fen());setLast(move);history(v=>[...v,b.history().at(-1)])}
     help(null)
   }catch(e){toast(e.message)}finally{wait(false)}
 }
 async function follow(){
    toggleCompare(false)
    replay.close()
    wait(true)
    try{await reply(b,spar);result(null);help(null)}catch(e){toast(e.message)}finally{wait(false)}
 }
 async function hintMove(){
   wait(true)
   try{
    const v=await api('try/'+c.gid+'/'+c.i,{fen:cur,record:false,hintOnly:true})
    assisted.current=true
    help(v.square)
   }catch(e){toast(e.message)}finally{wait(false)}
 }
 const solved=res?.correct||res?.reveal
 const change=solved&&!steps&&m?.error?consequence(m,g.moves[c.i+1]):null
 const shown=compare&&!preview&&!replay.ghost&&change
 const canExplore=!spar&&!!solved&&!checking
 const here=shown?{root:m.fen,moves:[m.uci]}:solved?{root:res.from,moves:res.correct&&res.move?[res.move]:[]}:null
 const moveNum=Math.floor(c.i/2)+1
 return <main className={'studio drill'+(bar?' with-rail':'')}>
 <div className="board-wrap"><div className="line player"><h3><Dot side={mySide}/>{shown?'After '+change.played:preview?(replay.custom?'Your line · ':'Line preview · ')+sideName(new Chess(preview.fen).turn())+' to play':sideName(mySide)+' to play'}</h3><div className="row"><button className={'eval-toggle'+(bar?' on':'')} aria-pressed={bar} title={bar?'Hide the evaluation bar':'Show the evaluation bar'} onClick={toggleBar}><ChartNoAxesColumn size={15}/>Eval bar</button><span>{spar?'Training game':'Position '+(idx+1)+' / '+total}</span></div></div>
 <div className={bar?'board-line':undefined}>{bar&&<EvalRail fen={shown?.fen||preview?.fen||cur} flip={mySide==='b'}/>}<Board fen={shown?.fen||replay.ghost?.fen||preview?.fen||cur} diagram={shown?.diagram||replay.ghost?.diagram} flip={mySide==='b'} last={shown?m.uci:replay.ghost?null:preview?preview.last:last} hint={preview?null:hint} arrow={replay.best||(!shown&&!replay.ghost&&!preview&&res?.reveal?res.engine.pv[0]:null)} quiz={!spar&&!canExplore} explore={canExplore?replay.explore:null} onMove={canExplore?u=>replay.explore(u,preview?null:here):(!preview&&!solved&&!checking&&turn&&!over)?attempt:null}/></div>
 <div className="line player"><button className="link" onClick={done}><ChevronLeft size={16}/>{archive?'All mistakes':fromLab?'Opening lab':'Practice'}</button><button disabled={checking} className="link" onClick={reset}><RotateCcw size={15}/>Reset board</button></div></div>
 <section className="card drill-panel">{!spar&&total>1&&<progress aria-label="Session progress" value={idx+(used?1:0)} max={total}/>}<span className="eyebrow">{spar?<Swords size={17}/>:<Target size={17}/>}{spar?'Sparring':steps?'Follow-up '+steps:'Find the move'}</span>
 <h2>{c.spar?'Play Stockfish':g.name}</h2>{!c.spar&&<p>Move {moveNum} · {sideName(mySide)} · {fmtDate(g.ts)}</p>}
 {spar?<><p>Continue from this position against the engine. You play {sideName(mySide)}.</p><label>Opponent strength</label><Seg options={[[0,'Easy'],[3,'Club'],[10,'Strong'],[20,'Full']]} active={skill} onChange={level}/>
 {over?<h3>{b.isCheckmate()?turn?'Checkmate · Stockfish wins':'Checkmate · you win':'Game over'}</h3>:<p>{checking?'Stockfish is thinking…':turn?'Your turn':'Opponent to move'}</p>}
 {hist.length>0&&<div className="trail"><InlineLine fen={origin} moves={hist} numbered/></div>}
 {!turn&&!checking&&!over&&<button className="secondary" onClick={follow}>Resume</button>}
 {!c.spar&&<button className="secondary" onClick={()=>{reset();mode(false)}}>Back to drill</button>}
 </>:<>
 <p className="prompt">{steps?'Now find your next move against the engine’s reply.':'What would you play here? What is your opponent’s strongest reply?'}</p>
 {checking&&<Loading text="Checking with Stockfish…"/>}
 <CustomLine replay={replay} ready={canExplore}/>
 {res&&!checking&&<div className={'feedback '+(res.correct?'right':'')}><h3>{res.correct?'Good find':res.reveal?'Engine solution':'Try another move'}</h3>
 {change&&<div className="change-note">
 <b>After your game move {change.played}</b><p>{change.text}</p>
 <p>{change.actual?'They played '+change.actual+'. ':''}{change.actual===change.reply?'That was Stockfish’s choice.':'Stockfish’s reply is '+change.reply+'.'}</p>
 <button className="link gold" aria-pressed={!!shown} onClick={()=>{replay.close();toggleCompare(!compare);if(innerWidth<=790)window.scrollTo(0,0)}}>{shown?'Back to solution':'Show on board'}</button>
 </div>}
 {solved?<>{res.move&&res.move!==res.engine.pv[0]&&<p>Your move also works. Compare it with the engine’s first choice.</p>}
 <MoveIdea fen={res.from} u={res.move||res.engine.pv[0]} reply={!res.move||res.move===res.engine.pv[0]?res.engine.pv[1]:null} line={!res.move||res.move===res.engine.pv[0]?res.engine.pv.slice(1,5):null}/>
 <Walk replay={replay} fen={res.from} moves={res.engine.pv} label="Engine continuation" extend/>
 {!steps&&<><p>In the game, {sideName(mySide)} played <InlineLine fen={res.from} moves={[m.uci,...(m.reply||[])]} count={1}/>. {m.error&&'That cost about '+m.loss+' points of estimated win chance.'}</p>
 {m.uci!==res.engine.pv[0]&&<Walk replay={replay} fen={res.from} moves={[m.uci,...(m.reply||[]).slice(0,5)]} label="Your move and best reply" extend/>}
 {c.i>0&&c.i<24&&<Walk replay={replay} fen={g.moves[0].fen} moves={g.moves.slice(0,c.i).map(m=>m.uci)} label="How you got here"/>}</>}</>:<Consequence fen={res.from} move={res.move} peek={replay.peek}/>}
 {res.scheduled&&<small>Next review {new Date(res.scheduled*1000).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</small>}</div>}
 {!solved&&<div className="row"><button className="secondary grow" onClick={hintMove} disabled={checking||!!hint}><Lightbulb size={16}/>Hint</button><button className="secondary grow" onClick={()=>attempt('')} disabled={checking}><Eye size={16}/>Reveal</button></div>}
 {steps>0&&hist.length>0&&<div className="trail"><InlineLine fen={origin} moves={hist} numbered/></div>}
 {hint&&<p className="gold"><AnalysisText text={'Look at the piece on '+hint+'.'} fen={cur}/></p>}
 {res?.correct&&!over&&<button className="secondary full" onClick={follow} disabled={checking}>Play the next move <ChevronRight size={16}/></button>}
 {solved&&<button className="primary full" disabled={checking} onClick={advance}>{idx+1===total?'Finish session':'Next position'} <ArrowRight size={17}/></button>}
 <div className="drill-foot"><button className="link" disabled={checking} onClick={()=>{reset();mode(true)}}><Swords size={16}/>Spar from here</button><button className="link" onClick={()=>open(g.id,c.i)}>Review game <ChevronRight size={16}/></button></div>
 </>}</section></main>
}
