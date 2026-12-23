import {PreviewScope} from './preview'
import {Latest} from './familiar'
import React,{useEffect,useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {RefreshCw,ChevronDown,ChevronRight,Upload,Search,ArrowRight,Clock,FileUp,RotateCcw,Sparkles} from 'lucide-react'
import {api,useData,Avatar,me,FilterKind,pct,Loading,fmtDate,Dot,opp,sideName,Modal,Seg,result,tc} from './ui'
import {Review} from './review'
import {Setup,CoachSetup} from './setup'
import {CoachDock} from './talk'
import {Play,chessUrl,hasButton} from './play'
import {Deep} from './deep'
import {Practice,Session} from './practice'
import {Openings} from './openings'
import './style.css'
import './openings.css'
import './teaching.css'
import {Mistakes} from './mistakes'
import {pages,currentPage,currentGame,indexGames,matchGames,gameId,QuickFind} from './navigation'
import './workspace.css'

const defaults={q:'',kind:'',out:'',side:'',order:'recent',max:40}
function Games({status,open,update,toast,sync,data,watch,getGame}){
 const [f,filters]=useState(()=>({...defaults,...history.state?.archive}))
 const [show,modal]=useState(false),[pgn,paste]=useState(''),[as,play]=useState('w'),[busy,wait]=useState(false)
 const {kind,out,side,q,max,order}=f
 const filtered=!!(q||kind||side||out||order!=='recent')
 const set=patch=>filters({...f,max:40,...patch})
 useEffect(()=>{history.replaceState({...history.state,archive:f},'')},[f])
 React.useLayoutEffect(()=>{window.scrollTo(0,history.state?.scrollY||0)},[])
 const target=gameId(q)
 const latest=data.find(g=>g.kind!=='pgn')
 const checking=status.sync
 const [pace,pickPace]=useState(()=>/^\d+(\+\d+)?$/.test(latest?.tc)?latest.tc:'600')
 const timeControls=[...new Set([pace,'600','300','180','60','180+2','300+5','600+5','900+10',...data.slice(0,30).map(g=>g.tc).filter(t=>/^\d+(\+\d+)?$/.test(t))])]
 const missing=target&&!data.some(g=>g.id===target)
 const waiting=status.watch
 const [link,setLink]=useState('')
 const requested=gameId(link)
 const existing=requested&&data.some(g=>g.id===requested)
 const stamp=t=>new Date(t*1000).toLocaleTimeString('en-GB')
 const games=React.useMemo(()=>{
   const matches=matchGames(data,q).filter(g=>(!kind||kind===g.kind)&&(!side||side===g.side)&&(!out||result(g)===out))
   if(order==='old')matches.sort((a,b)=>a.ts-b.ts)
   if(order==='low')matches.sort((a,b)=>(a.acc??101)-(b.acc??101))
   if(order==='high')matches.sort((a,b)=>(b.acc??-1)-(a.acc??-1))
   if(order==='blunders')matches.sort((a,b)=>(b.blunders??-1)-(a.blunders??-1))
   return matches
 },[data,q,kind,side,out,order])
 async function load(){
  wait(true)
  try{const id=await api('import',{pgn,side:as});update();open(id)}
  catch(e){toast(e.message)}finally{wait(false)}
 }
 return <main className="page archive">
 <div className="page-top"><div><h1>Games</h1><p>{status.reviewed} games reviewed · {data.length} in your archive</p></div><div className="row">
 <button className="secondary" onClick={()=>modal(true)}><Upload size={16}/>Import PGN</button>
 {status.user&&<button className="primary" disabled={!!checking} onClick={()=>sync(target)}><RefreshCw className={checking?'spin':''} size={16}/>{status.sync?'Checking…':missing?'Check game':'Sync games'}</button>}</div></div>
 <div className="sync-info" role="status"><Clock size={14}/><span>{!status.user?'No Chess.com account connected. Add one from your profile menu.':checking||<>Checked {status.last?stamp(status.last):'—'} · Auto-sync every {status.interval||30}s {latest&&<>· Latest game {fmtDate(latest.ts)} at {stamp(latest.ts)}</>}</>}</span>
 {status.live==='on'&&<b className="live-on">Live · your next game appears seconds after it ends</b>}
 {status.live==='paused'&&<span>Live pickup paused by Chess.com. Regular sync continues.</span>}
 {status.lag&&<b>Waiting for Chess.com to publish the game details.</b>}
 <a className="link gold" href="/?setup=#deep">Familiar setups <ArrowRight size={14}/></a></div>
 {status.analysis&&<p className="scan-progress">{status.analysis}</p>}
 {status.user&&<div className="watch-game">
 {waiting?<><div className="grow" role="status"><b>{waiting.gid?'Waiting for game '+waiting.gid:'Waiting for your next '+tc({tc:waiting.tc})+' game'}</b>
 <p>Checking for the result every {status.interval}s until {new Date(waiting.until*1000).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}. You can leave this page.</p></div>
 <button className="secondary" onClick={()=>watch({cancel:true})}>Stop waiting</button></>:<>
 <form className="game-link-form" onSubmit={e=>{e.preventDefault();if(requested)getGame(requested,pace)}}>
 <b>Missing a game?</b>
 <div className="row"><input aria-label="Chess.com game link or ID" placeholder="Paste Chess.com game link or ID" type="text" autoComplete="off" value={link} onChange={e=>setLink(e.target.value)}/>
 <button className="secondary" disabled={!requested}>{existing?'Review game':'Get game'}<ArrowRight size={15}/></button></div>
 {link.trim()&&!requested&&<p role="status">Use a Chess.com game link or the number at the end.</p>}
 </form>
 <div className="watch-controls"><b>Still playing?</b><div className="row">
 <select aria-label="Game to watch" value={pace} onChange={e=>pickPace(e.target.value)}>{timeControls.map(t=><option key={t} value={t}>{tc({tc:t})}</option>)}</select>
 <button className="secondary" onClick={()=>watch({tc:pace,gid:missing?target:''})}><Clock size={15}/>{missing?'Watch this game':'Watch next game'}</button></div></div></>}
 </div>}
 {latest&&!filtered&&<Latest gid={latest.id} version={status.version}/>}
 
 <section className="card library">
 <div className="search-row">
 <label className="search grow"><Search size={17}/><input type="search" aria-label="Find games" placeholder="Opponent, opening or Chess.com link…"  onKeyDown={e=>{
    if(e.key!=='Enter')return
    if(games.length===1)open(games[0].id)
    else if(missing)watch({tc:pace,gid:target})
    else if(target)open(target)
 }} value={q} onChange={e=>set({q:e.target.value})}/></label>
 <div className="filters">
 <FilterKind kind={kind} set={kind=>set({kind})}/>
 <select aria-label="Result" value={out} onChange={e=>set({out:e.target.value})}><option value="">All results</option>{['Win','Loss','Draw'].map(v=><option key={v}>{v}</option>)}</select>
 <Seg options={[['','Both'],['w','White'],['b','Black']]} active={side} onChange={side=>set({side})}/>
 </div></div>
 <div className="line archive-sort">
 <div className="row"><b aria-live="polite">{games.length.toLocaleString()} {games.length===1?'game':'games'}</b>
 {filtered&&<button className="link gold" onClick={()=>filters(defaults)}><RotateCcw size={13}/>Reset</button>}</div>
 <select aria-label="Sort games" value={order} onChange={e=>set({order:e.target.value})}>
 <option value="recent">Newest first</option><option value="old">Oldest first</option><option value="blunders">Most blunders</option><option value="low">Lowest accuracy</option><option value="high">Highest accuracy</option></select>
 </div>
 <div className="table-wrap"><table><thead><tr>{['Opponent','Opening','Pace','Result','Accuracy','Blunders','Date',''].map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{games.slice(0,max).map(g=><tr key={g.id} onClick={()=>open(g.id)}><td><button className="game-link" aria-label={'Review '+sideName(g.side)+' against '+g[opp(g.side)]+' on '+fmtDate(g.ts)}><Dot side={g.side}/><b>{g[opp(g.side)]}</b><span>{g[opp(g.side)+'r']||''}</span></button></td>
 <td title={g.name}><span className="eco">{g.eco}</span> {g.name.split(':')[0]}</td><td className="cap">{g.kind} · {tc(g)}</td>
 <td><span className={'result '+result(g)}>{result(g)}</span></td><td>{pct(g.acc)}<span className="mobile-label"> accuracy</span></td><td>{g.blunders??'—'}<span className="mobile-label"> {g.blunders===1?'blunder':'blunders'}</span></td><td>{fmtDate(g.ts)}</td><td><ChevronRight size={16}/></td></tr>)}</tbody></table></div>
 {!games.length&&<div className="empty">{target?'No matching result yet. Use Watch this game to wait for publication, or import a finished PGN.':'No matching games.'}</div>}
 <div className="line pad"><span>{Math.min(max,games.length)} of {games.length} matching games</span>{games.length>max&&<button className="link" onClick={()=>set({max:max+60})}>Load more <ChevronDown size={15}/></button>}</div>
 </section>
 {show&&<Modal title="Import a game" close={()=>modal(false)}><p>Add one standard PGN. Imports are kept outside your Chess.com performance totals.</p><label className="upload"><FileUp size={17}/>Open a PGN file<input type="file" accept=".pgn,.txt" onChange={async e=>{if(e.target.files[0])paste(await e.target.files[0].text())}}/></label>
 <textarea value={pgn} onChange={e=>paste(e.target.value)} rows={7} placeholder="Or paste PGN here…"/>
 <div className="line"><span>My colour</span><Seg options={[['w','White'],['b','Black']]} active={as} onChange={play}/></div>
 <button className="primary full" onClick={load} disabled={!pgn||busy}>Analyse game <ArrowRight size={16}/></button></Modal>}
 </main>
}
function App(){
 const [chat,setChat]=useState({})
 const [status,set]=useState(null),[start,choose]=useState(null),[page,navigate]=useState(currentPage),[queue,begin]=useState(null),[message,say]=useState(''),[info,modal]=useState(false)
 const [entry,setEntry]=useState(history.state?.entry||null)
 const [finder,find]=useState(false),[route,remount]=useState(0)
 const {data:games,err}=useData('games',status?.version??0)
 const data=React.useMemo(()=>indexGames(games||[]),[games])
 const latestGame=data.find(g=>g.kind!=='pgn')
 // Announce arrivals without navigating away from a review or a practice session.
 const previousTime=useRef(null),[arrival,announce]=useState(null)
 useEffect(()=>{
   if(!latestGame)return
   if(previousTime.current!=null&&latestGame.ts>previousTime.current&&!status?.watch&&!status?.ready)announce(latestGame.id)
   previousTime.current=latestGame.ts
 },[latestGame?.ts,latestGame?.id,status?.watch,status?.ready])
 useEffect(()=>{
   if(status?.ready||status?.watch||(page==='review'&&start?.gid===arrival))announce(null)
 },[status?.ready,status?.watch,arrival,page,start?.gid])
 async function exploreGame(gid,i){
   try{
    const lib=await api('academy')
    let position
    if(lib.courses.some(c=>c.id==='my-w'))position=await api('open/from-game',{gid,i})
    else{
      // The UI can update before a running server with a signed-in Lichess session.
      const game=await api('game/'+gid)
      const moves=game.moves.slice(0,i+Number(i%2!==Number(game.side==='b'))).map(m=>m.uci)
      const choices=lib.courses.filter(c=>c.side===game.side&&c.source==='Tempo')
      const matches=choices.filter(c=>c.root.every((u,j)=>moves[j]===u))
      const relevant=await Promise.all(matches.map(c=>api('course/'+c.id)))
      const score=c=>Math.max(...c.lines.map(l=>{
        const n=moves.findIndex((u,k)=>l.moves[k]!==u)
        return n<0?moves.length:n
      }))
      const match=relevant.sort((a,b)=>score(b)-score(a))[0]
      position={course:(match||choices[0]).id,gid,i,moves,opp:game[game.side==='b'?'w':'b'],free:!match}
    }
    go('openings',{entry:position})
   }catch(e){toast(e.message)}
 }
 const timer=useRef(),poll=useRef()
 const [off,offline]=useState(false),[startingCoach,startCoach]=useState(false)
 const toast=m=>{clearTimeout(timer.current);say(m);timer.current=setTimeout(()=>say(''),4200)}
 const update=()=>api('status').then(set).catch(()=>toast('Tempo is offline. Restart the local server.'))
 useEffect(()=>{
   update()
   poll.current=setInterval(update,3000)
   // Opening Tempo or returning from a Chess.com tab should check the archive
   // right away. The server coalesces focus events across all open tabs.
   const foreground=()=>{
     if(document.visibilityState!=='visible')return
     api('sync',{foreground:true}).then(update).catch(update)
   }
   foreground()
   window.addEventListener('focus',foreground)
   document.addEventListener('visibilitychange',foreground)
   const key=e=>{
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('[role=dialog]')){
       e.preventDefault();find(true)
     }
   }
   window.addEventListener('keydown',key)
   return()=>{clearInterval(poll.current);window.removeEventListener('focus',foreground);document.removeEventListener('visibilitychange',foreground);window.removeEventListener('keydown',key)}
 },[])
 useEffect(()=>{
   if(!games)return
   if(!start||(!start.gid&&games.length)){
     const saved=currentPage()!=='review'&&history.state?.lastReview
     choose(saved?.gid?saved:currentGame(games))
   }
   function restore(){
     const p=currentPage()
     if(p==='review')choose(currentGame(games))
     else if(history.state?.lastReview)choose(history.state.lastReview)
     modal(false);find(false);navigate(p);begin(null)
     setEntry(history.state?.entry||null)
     remount(n=>n+1)
   }
   window.addEventListener('popstate',restore)
   return()=>window.removeEventListener('popstate',restore)
 },[games,start])
 useEffect(()=>{
   const title=pages.find(([p])=>page===p)?.[2]
   document.title=title+' · Tempo'
 },[page])
 function go(p,options={}){
   const lastReview=history.state?.review||start
   if(page==='games')history.replaceState({...history.state,scrollY:window.scrollY},'')
   const review=options.review||lastReview
   if(p===page&&!queue&&!options.review&&!options.archive&&!options.entry&&!options.training){
     window.scrollTo(0,0);return
   }
   const state=p==='review'?{review}:{lastReview,...options}
   history.pushState(state,'','/#'+(p==='review'?review.gid||'games':p))
   setEntry(options.entry||null);choose(review);navigate(p);begin(null);remount(n=>n+1)
   window.scrollTo(0,0)
 }
 function open(gid,i){go('review',{review:{gid,i}})}
 function train(q,from=page){go('practice',{training:true,from});begin(q)}
 const fromLab=history.state?.from==='lab'
 function endSession(){
   if(fromLab){history.back();return}
   begin(null);window.scrollTo(0,0)
 }
 function getGame(gid,tc){
   if(data.some(g=>g.id===gid)){open(gid);return}
   const lastPace=latestGame?.tc
   watch({gid,tc:tc||(/^\d+(\+\d+)?$/.test(lastPace)?lastPace:'600')})
 }
 async function watch(options){
   try{
     await api('watch',options)
     await update()
     if(!options.cancel)toast(options.gid?'Checking game '+options.gid+' on Chess.com':'Waiting for the finished game on Chess.com')
   }catch(e){toast(e.message)}
 }
 async function sync(gid){
   try{
    const before=status.checked
    await api('sync',typeof gid==='string'?{gid}:{})
    toast('Checking Chess.com for new games')
    for(let j=0;j<36;j++){
      const next=await api('status')
      set(next)
      if(next.error)return
      if(next.checked!==before||(!next.sync&&next.analysis)){
        const latest=(await api('games')).find(g=>g.kind!=='pgn')
        toast((next.added?'Imported '+next.added+' game'+(next.added===1?'':'s'):next.lag?'Waiting for game details':'No new games')+(latest?' · Latest vs '+latest[opp(latest.side)]+' at '+new Date(latest.ts*1000).toLocaleTimeString('en-GB'):''))
        return
      }
      await new Promise(resolve=>setTimeout(resolve,500))
    }
   }catch(e){toast(e.message)}
 }
 if(off)return <main className="page"><div className="finish card"><h2>Tempo is closed</h2><p>Your games and training history are saved. Open Tempo Chess from the Start menu to use it again.</p></div></main>
 if(err&&!games)return <div className="loading" role="alert">Couldn’t load the archive. <button className="secondary" onClick={()=>location.reload()}>Retry</button></div>
 if(status?.setup)return <main className="page"><Setup first/></main>
 if(!status||!start)return <Loading text={message||'Starting Tempo…'}/>
 me.name=status.user
 const account=status.user||'Guest'
 const coachSetup=status.coachSetup
 // Hide the button as soon as it is pressed. It returns only if the download stops early.
 const offerCoach=!coachSetup.installed&&!coachSetup.step&&!startingCoach
 async function installCoach(){
   startCoach(true)
   try{await api('coach/install',{});await update();toast('Downloading the AI coach. You can keep using Tempo.')}
   catch(e){toast(e.message)}finally{startCoach(false)}
 }
 const props={go,status,open,train,toast,update,sync,watch,getGame,exploreGame}
 const ready=data.find(g=>g.id===(status.ready||arrival))
 const dismissGame=()=>status.ready?watch({cancel:true}):announce(null)
 const work=status.sync||status.analysis
 return <>
 <header><div className="nav"><button className="brand" onClick={()=>go('review')}><img src="/tempo.svg" alt=""/>Tempo</button>
 <nav aria-label="Main">{pages.filter(([k])=>k!=='patterns').map(([k,I,name])=><button key={k} aria-current={(page==='patterns'?'practice':page)===k?'page':undefined} title={name} className={(page==='patterns'?'practice':page)===k?'sel':''} onClick={()=>k==='play'&&status.user&&(status.playing||hasButton())?location.assign(status.game_url||chessUrl):go(k)}><I size={18} strokeWidth={1.9}/>{name}</button>)}</nav>
 <div className="profile"><button className="quick-trigger" onClick={()=>find(true)} aria-label="Quick find" title="Find games and pages (Ctrl+K)" aria-keyshortcuts="Control+k Meta+k"><Search size={17}/><kbd>Ctrl K</kbd></button>
 <button className="engine-status" onClick={()=>modal(true)}><i className={work||coachSetup.step?'working':''}/>{status.sync?'Syncing':status.watch?'Waiting for game':coachSetup.step?'AI coach '+Math.floor(100*coachSetup.done/coachSetup.total)+'%':status.analysis?'Reviewing':'Stockfish 19'}</button>
 {offerCoach&&<button className="coach-install" title="A 2.5 GB download that runs on this computer" onClick={installCoach}><Sparkles size={15}/><span>{coachSetup.partial?'Resume AI coach':'Install AI coach'}</span></button>}
 <button className="profile-btn" title="Local settings" aria-label="Local settings" onClick={()=>modal(true)}><Avatar name={account}/><ChevronDown size={14}/></button></div>
 </div></header>
 {ready&&!(page==='review'&&start.gid===ready.id)&&<aside className="ready-game" role="status"><button onClick={()=>{dismissGame();open(ready.id)}}>Review game vs {ready[opp(ready.side)]}<ArrowRight size={17}/></button><button aria-label="Dismiss game notice" onClick={dismissGame}>×</button></aside>}
 {status.error&&<div className="warn">{status.error}</div>}
 <PreviewScope key={route}>
 {page==='review'&&start.gid&&<Review {...props} start={start} latest={latestGame}/>}
 {page==='play'&&<Play {...{status,open,toast}} latest={latestGame}/>}
 {page==='deep'&&<Deep {...props}/>}
 {page==='mistakes'&&<Mistakes {...props}/>}
 {page==='openings'&&<Openings {...props} entry={entry}/>}
 {(page==='practice'||page==='patterns')&&(queue?<Session queue={queue} done={endSession} fromLab={fromLab} returnToGame={history.state?.from==='review'?()=>go('review',{review:{...history.state.lastReview,guided:false}}):null} {...props}/>:<Practice {...props} go={go} patterns={page==='patterns'}/>)}
 {(page==='games'||(page==='review'&&!start.gid))&&<Games {...props} data={data}/>}
 <CoachDock {...{status}} chat={chat} setChat={setChat}/>
 </PreviewScope>
 {finder&&<QuickFind data={data} close={()=>find(false)} {...{go,open,getGame}} archive={q=>go('games',{archive:{q}})}/>}
 {info&&<Modal title="Local workspace" close={()=>modal(false)}>
 <div className="line"><div className="row"><Avatar name={account}/><b>{account}</b></div>{status.user&&<button className="secondary" onClick={sync} disabled={!!status.sync}><RefreshCw size={15}/>Sync now</button>}</div>
 <Setup current={status.user}/>
 <p>{status.reviewed} / {status.total} games reviewed · {status.excluded.length} non-standard games or unreadable records kept in the archive.</p>{status.user?<p>{work||(status.last?'Synced '+new Date(status.last*1000).toLocaleString('en-GB'):'Not synced yet')}. Automatic checks every {status.interval||30} seconds.</p>:work&&<p>{work}</p>}
 {latestGame&&<button className="secondary full" onClick={()=>{modal(false);open(latestGame.id)}}>Latest vs {latestGame[opp(latestGame.side)]} · {new Date(latestGame.ts*1000).toLocaleTimeString('en-GB')} <ArrowRight size={15}/></button>}
 <p>Sync now checks immediately. Chess.com can take time to publish a finished game. Paste its link into Games to check for that game.</p>
 <h3>Analysis</h3><p>Stockfish 19 on CPU. The archive scan uses 22k nodes per position, 180k for frequent openings and recent games, and 520k for deep scans. Evaluations are from White’s perspective.</p>
 <CoachSetup {...{status,update,toast}}/>
 <details><summary>How scores work</summary><p>Move accuracy uses the Lichess win chance formula. The game score is the mean of those moves. Grades use our own cutoffs, with estimates of rating based on accuracy and starting rating. These scores do not reproduce any site’s ratings. Conversion covers positions above 75% win chance. Tactics covers large gaps between the top two choices in competitive positions.</p></details>
 <p>Ctrl+K opens Quick find. Use ← and → to step through moves. Tab onto the board to explore with arrow keys and Enter, or click or drag a piece. Esc cancels a selection or leaves a variation.</p>
 <button className="secondary" onClick={async()=>{await api('stop',{});clearInterval(poll.current);offline(true)}}>Shut down local server</button>
 <p><small>Tempo {status.app}</small></p>
 </Modal>}
 {message&&!(ready&&message.startsWith('Checking game '))&&<div className="toast" role="status">{message}</div>}
 </>
}
// The first time Tempo runs in its own window, pick up the progress saved elsewhere.
async function moveIn(){
 if(new URLSearchParams(location.search).get('window')!=='1')return
 history.replaceState(null,'','/'+location.hash)
 try{
  if(localStorage.getItem('tempoMoved'))return
  const saved=await api('handoff')
  for(const [k,v] of Object.entries(saved))if(localStorage.getItem(k)===null)localStorage.setItem(k,v)
  localStorage.setItem('tempoMoved','1')
 }catch{}
}
moveIn().then(()=>createRoot(document.getElementById('root')).render(<App/>))
