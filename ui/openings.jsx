import {AnalysisText,InlineLine} from './preview'
import React,{useEffect,useState,useMemo,useRef} from 'react'
import {Chess} from 'chess.js'
import {BookOpen,ArrowLeft,ArrowRight,ArrowUpRight,ChevronDown,ChevronLeft,ChevronRight,ChevronsLeft,Check,Clock3,Download,FileUp,Flag,GraduationCap,History,Layers,Lightbulb,ListTree,Pin,RotateCcw,Shuffle,Sparkles,Search,Swords,Target,TrendingUp,Upload,Wifi,Eye,RefreshCw,Plus,X,Library,ChartNoAxesCombined,ExternalLink,ShieldCheck,Link2,Play} from 'lucide-react'
import {Board} from './board'
import {MoveIdea,Walk,Plan,LastIdea,planKey} from './teaching'
import {CustomLine,useReplay} from './explore'
import {IdeaStart,IdeaTest} from './ideas'
import {Lines} from './lines'
import {previewMove} from './notation'
import {api,useData,Loading,Modal,Dot,Seg,sideName,fmtDate,cp,notation} from './ui'
const request=(name,data)=>api('open/'+name,data)
function position(c,moves){
 const b=new Chess(c.fen)
 for(const u of moves)b.move(u)
 return b
}
const total=counts=>counts?counts.reduce((a,b)=>a+b,0):0
const num=n=>n>=1000000?(n/1e6).toFixed(1)+'m':n>=10000?(n/1000).toFixed(1)+'k':n.toLocaleString('en-GB')
const states=['New','Learning','Review','Due','Learned']
const pools={mine:'My games',rapid:'Rapid sample',strong:'2200+ sample',live:'Lichess live',masters:'Masters live'}
function liveMoves(fen,raw){
 // Older snapshots use Lichess's king-to-rook encoding for castling.
 const b=new Chess(fen)
 const legal=new Set(b.moves({verbose:true}).map(m=>m.lan))
 const castle={e1h1:'e1g1',e1a1:'e1c1',e8h8:'e8g8',e8a8:'e8c8'}
 const rows={}
 for(const [u,counts] of Object.entries(raw)){
   const move=legal.has(u)?u:castle[u]
   if(legal.has(move))rows[move]=counts
 }
 return rows
}
function Path({course,moves,set,line,peek}){
 const [trail,remember]=useState(moves)
 const path=line||(trail.length>=moves.length&&trail.slice(0,moves.length).join()===moves.join()?trail:moves)
 const b=useMemo(()=>position(course,path),[course,path])
 const ref=useRef()
 useEffect(()=>{
   if(path!==trail&&!line)remember(path)
   const bar=ref.current,active=bar?.querySelector('.selmove')
   if(!active)bar.scrollLeft=0
   else{
    const bounds=bar.getBoundingClientRect(),r=active.getBoundingClientRect()
    if(r.left<bounds.left||r.right>bounds.right)bar.scrollLeft+=r.left-bounds.left-bar.clientWidth/2
   }
 },[moves,path])
 useEffect(()=>{
   function key(e){
     if(document.querySelector('[role=dialog]')||e.altKey||e.ctrlKey||e.metaKey||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return
     if(e.key==='ArrowLeft'&&moves.length){e.preventDefault();set(moves.slice(0,-1))}
     if(e.key==='ArrowRight'&&moves.length<path.length){e.preventDefault();set(path.slice(0,moves.length+1))}
   }
   window.addEventListener('keydown',key)
   return()=>window.removeEventListener('keydown',key)
 },[moves,path,set])
 return <div className="path"><button title="Starting position" aria-label="Starting position" onClick={()=>set([])}><ChevronsLeft size={19}/></button><button title="Back one move" aria-label="Back one move" disabled={!moves.length} onClick={()=>set(moves.slice(0,-1))}><ChevronLeft size={20}/></button>
 <div ref={ref}>{!path.length&&<span>Starting position</span>}{b.history({verbose:true}).map((m,i)=><button key={i} className={i===moves.length-1?'selmove':i>=moves.length?'later':''} onPointerEnter={()=>peek(previewMove(course.fen,path,i))} onPointerLeave={()=>peek(null)} onClick={()=>set(path.slice(0,i+1))}>{m.color==='w'||!i?notation((+m.before.split(' ')[5]-1)*2+(m.color==='b'?1:0),m.san):m.san}</button>)}</div>
 <button title="Forward one move" aria-label="Forward one move" disabled={moves.length>=path.length} onClick={()=>set(path.slice(0,moves.length+1))}><ChevronRight size={20}/></button>
 <button aria-label="Reset opening" title="Reset opening" onClick={()=>set(course.root)}><RotateCcw size={17}/></button></div>
}
function Progress({course}){
 if(!course.decisions)return <small>Save a line to begin</small>
 const pct=course.decisions?Math.round(100*course.learnt/course.decisions):0
 return <div className="rep-progress"><div><i style={{width:pct+'%'}}/></div><span>{course.learnt} / {course.decisions} learned</span></div>
}
function SaveLine({c,moves,close,toast,saved,collections}){
 const b=position(c,moves)
 const [name,title]=useState((c.source==='Personal'?'My line':c.name)+' · '+b.history().slice(-3).join(' '))
 const [why,note]=useState(''),[busy,wait]=useState(false)
 async function save(){
  wait(true)
  try{
    if(collections){
      const resp=await request('save-line',{course:c.id,moves,name,why})
      saved(resp);toast('Saved in My '+sideName(c.side)+' lines')
    }else{
      b.setHeader('Event',name.replace(/[\r\n"\\]/g,' ').trim())
      b.setHeader('Site','Tempo personal line')
      const note=why.trim().replace(/[{}]/g,'').replace(/\s+/g,' ')
      const pgn=note?b.pgn().replace('\n\n',()=>'\n\n{ '+note+' } '):b.pgn()
      const resp=await request('import',{pgn,side:c.side})
      saved({course:resp.id,moves});toast('Saved as a lesson in Opening library')
    }
  }
  catch(e){toast(e.message)}finally{wait(false)}
 }
 return <Modal close={close} title="Save a personal line">
  <p>This creates a lesson for {sideName(c.side)} from the moves on the board. Check earlier moves before practising. {collections&&'Saving the same sequence again updates its name and note.'}</p>
  <div className="trail">{b.history().join(' ')}</div>
  <input aria-label="Name your line" maxLength={90} value={name} onChange={e=>title(e.target.value)} placeholder="Name your line"/>
  <textarea rows="4" maxLength={850} value={why} onChange={e=>note(e.target.value)} placeholder="What should you remember in this position?"/>
  <button className="primary" disabled={busy||!name.trim()} onClick={save}>{collections?'Save to My '+sideName(c.side)+' lines':'Save to Opening library'} <Check size={16}/></button>
 </Modal>
}
async function connectLichess(toast,back=''){
 try{
  const {url}=await request('connect',{})
  // Come back to the same dialog after signing in.
  if(back)sessionStorage.setItem('lichessReturn',back)
  location.assign(url)
 }catch(e){toast(e.message)}
}
// Popular public studies for an opening. `side` comes from the dialog if it has a picker.
function LichessSearch({data,finish,toast,side:fixed,box}){
 const [q,write]=useState(()=>sessionStorage.getItem('lichessQuery')||''),[own,choose]=useState('b')
 const [state,set]=useState({}),[loading,load]=useState('')
 const side=fixed||own,query=q.trim().replace(/\s+/g,' '),active=data.linked&&data.search&&query.length>1
 useEffect(()=>{
  sessionStorage.setItem('lichessQuery',q)
  if(!active)return
  let live=true
  const t=setTimeout(()=>request('search',{q:query}).then(rows=>{if(live)set({query,rows})}).catch(e=>{if(live)set({query,err:e.message})}),450)
  return()=>{live=false;clearTimeout(t)}
 },[query,active])
 async function pull(s){
  load(s.id)
  try{const d=await request('import',{side,link:'https://lichess.org/study/'+s.id,pgn:''})
   toast(s.name+' · '+d.lines+' variations imported')
   finish(d.id)
  }catch(e){toast(e.message)}finally{load('')}
 }
 if(!data.search)return <div className="lichess-search"><p>Restart Tempo to turn on Lichess search.</p></div>
 if(!data.linked)return <div className="lichess-search"><button className="lichess-login" onClick={()=>connectLichess(toast,box)}><Search size={17}/><span className="grow">Log in to Lichess to search openings</span><b>Log in</b></button></div>
 const now=active&&state.query===query?state:null
 return <div className="lichess-search">
 <label className="search"><Search size={17}/><input type="search" aria-label="Search Lichess studies" placeholder="Search Lichess for an opening…" value={q} onChange={e=>write(e.target.value)}/></label>
 {active&&!fixed&&<div className="line"><span>I play</span><Seg options={[['w','White'],['b','Black']]} active={own} onChange={choose}/></div>}
 {active&&(!now?<Loading text="Searching Lichess…"/>:now.err?<p role="alert">{now.err}</p>:!now.rows.length?<p>No public studies found. Try a shorter name.</p>:
 <div className="course-choices study-results" aria-label="Lichess studies">{now.rows.map(s=><button key={s.id} disabled={!!loading} onClick={()=>pull(s)}>
 <div className="grow"><h4>{s.name}</h4><small>{s.owner&&'by '+s.owner+' · '}{s.likes.toLocaleString()} {s.likes===1?'like':'likes'}{s.updated>0&&' · updated '+fmtDate(s.updated)}</small></div>
 {loading===s.id?<small>Importing…</small>:<Download size={16}/>}</button>)}</div>)}
 </div>
}
function ImportStudy({close,finish,toast,data}){
 const [link,write]=useState(''),[pgn,paste]=useState(''),[side,choose]=useState('b'),[busy,wait]=useState(false)
 async function send(){
  wait(true)
  try{const d=await request('import',{side,link:link.trim(),pgn})
   toast(d.lines+' variations imported'+(d.skipped?' · '+d.skipped+' empty or unsupported chapters skipped':''))
   finish(d.id)
  }catch(e){toast(e.message)}finally{wait(false)}
 }
 return <Modal title="Import an opening study" close={close}>
 <p>Search Lichess, or use a study link or a PGN with chapters, comments and sidelines. It stays separate from your games.</p>
 <LichessSearch {...{data,finish,toast,side}} box="import"/>
 <input aria-label="Study link" placeholder="https://lichess.org/study/…" value={link} onChange={e=>write(e.target.value)}/>
 <label className="upload"><FileUp size={17}/> Choose PGN file<input type="file" accept=".pgn,.txt" onChange={async e=>{if(e.target.files[0]){write('');paste(await e.target.files[0].text())}}}/></label>
 <textarea aria-label="Study PGN" rows="5" placeholder="Or paste your PGN here…" value={pgn} onChange={e=>{write('');paste(e.target.value)}}/>
 <div className="line"><span>I play</span><Seg options={[['w','White'],['b','Black']]} active={side} onChange={choose}/></div>
 <small>Study links import the whole study. The first 44 half-moves of each line are kept for training.</small>
 <button className="primary" onClick={send} disabled={busy||(!link.trim()&&!pgn.trim())}>{busy?'Importing…':'Import variations'}<ArrowRight size={16}/></button>
 </Modal>
}
function Catalog({data,active,choose,close,importer,toast}){
 return <Modal title="Opening library" close={close}>
 <p>Games count entries into the starting position in your latest 100 rapid games. Some openings share a starting line.</p>
 <LichessSearch {...{data,toast}} finish={choose} box="courses"/>
 <div className="course-choices">{data.courses.map(c=><button key={c.id} className={c.id===active?'active':''} onClick={()=>choose(c.id)}><Board mini flip={c.side==='b'} fen={position(c,c.root).fen()}/><div className="grow"><h4><Dot side={c.side}/>{c.name}</h4><small>{c.count} lines · {c.source==='Tempo'?c.recent+' recent games':c.source==='Personal'?'Personal repertoire':'Imported study'}</small><Progress course={c}/></div><ChevronRight size={16}/></button>)}</div>
 <button className="secondary" onClick={importer}><Upload size={17}/> Import study</button>
 </Modal>
}
function LinkDialog({data,close,toast,reload}){
 return <Modal title="Lichess reference" close={close}><p>The explorer includes {data.sources.rapid.n.toLocaleString()} rated rapid games with an average Lichess rating of 900–1599, and {data.sources.strong.n.toLocaleString()} broadcast games where both players were rated 2200 or above.</p>
 <p>These offline samples cover the opening moves. They come from the <a className="gold" target="_blank" rel="noreferrer" href="https://database.lichess.org/">public database</a>. Each row shows the recorded results for White, draws and Black.</p>
 <h3>{data.linked?'Lichess connected':'Optional live lookup'}</h3>
 <p>Choose a live pool in Explorer to send that board position to Lichess. Live rapid uses the 1000–1599 rating groups. Results are cached on this PC.</p>
 <p>Sign-in happens on Lichess. Tempo requests no extra permissions, keeps the token in memory and forgets it at shutdown.</p>
 {data.linked?<button className="secondary" onClick={async()=>{await request('disconnect',{});reload();close()}}>Disconnect Lichess</button>:<button className="primary" onClick={()=>connectLichess(toast)}>Sign in with Lichess <ExternalLink size={17}/></button>}</Modal>
}
function Results({a}){
 const t=total(a)
 if(!t)return <small>—</small>
 return <div className="winmix" title={'White '+a[0]+' · Draw '+a[1]+' · Black '+a[2]}>{a.map((v,j)=><i key={j} style={{width:100*v/t+'%'}}>{v/t>=.25?Math.round(100*v/t)+'%':''}</i>)}</div>
}
function Explorer({c,d,moves,set,hover,link,train,toast,reload,open,tab}){
 const [pool,pick]=useState('mine'),[live,put]=useState(null),[busy,wait]=useState(false)
 const [loading,spin]=useState(false),[advice,show]=useState(''),[analysis,calc]=useState(null)
 const online=pool==='live'||pool==='masters'
 const situation=c.id+moves.join(',')+pool
 const field=online?'remote':pool
 const query={course:c.id,moves}
 const ask=async()=>{
  spin(true)
  try{const res=await request('coach',{...query,question:'What should I notice in this opening position?'})
   show(res.message+(res.fallback?' (Engine notes)':''))}catch(e){toast(e.message)}finally{spin(false)}
 }
 async function lookup(refresh=false){
   wait(true)
   try{const result=await request('live',{...query,pool:pool==='masters'?'masters':'rapid',refresh});put({...result,data:liveMoves(d.fen,result.data),id:situation})}
   catch(e){put({id:situation,err:e.message})}finally{wait(false)}
 }
 useEffect(()=>{show('');calc(null);hover(null)},[c.id,d.fen])
 useEffect(()=>{if(online)lookup()},[situation])
 const active=live?.id===situation?live:null
 const b=new Chess(d.fen)
 const rows=d.options.map(o=>({...o,remote:active?.data?.[o.uci]}))
 for(const [u,arr] of Object.entries(active?.data||{})){
  if(!rows.some(o=>o.uci===u)){const board=new Chess(d.fen);rows.push({uci:u,san:board.move(u).san,remote:arr,state:'New',book:[]})}
 }
 const count=rows.reduce((n,r)=>n+total(r[field]),0)
 const ordered=rows.filter(r=>total(r[field])||r.book.length||d.pin===r.uci).sort((a,b)=>total(b[field])-total(a[field]))
 const mine=d.turn===c.side
 const suggestion=analysis||d.engine
 async function pin(u){
   try{await request('pick',{...query,move:d.pin===u?'':u});reload();toast(d.pin===u?'Preference cleared':'Preferred move saved for adaptive practice')}catch(e){toast(e.message)}
 }
 async function evaluate(){
   spin(true)
   try{calc(await api('position',{fen:d.fen,deep:true}))}catch(e){toast(e.message)}finally{spin(false)}
 }
 return <>
 <div className="line pool-title"><select value={pool} aria-label="Explorer database" onChange={e=>pick(e.target.value)}>{Object.entries(pools).map(([k,t])=><option value={k} key={k}>{t}</option>)}</select>
 <span>{online&&busy?'Checking…':num(count)+' games'} {online&&active?.data&&<button className="icon" title="Refresh live results" onClick={()=>lookup(true)}><RefreshCw size={14}/></button>}</span></div>
 {online&&active?.err&&<div className="rep-alert">{active.err} <button className="link gold" onClick={link}>Connection settings</button></div>}
 {online&&active?.data&&<small>{active.cached?'Cached':'Live'} · {new Date(active.at*1000).toLocaleString('en-GB')} · up to 18 moves</small>}
 <div className="branches"><div className="branch-row branch-label"><span>Move</span><span>Games</span><span>White · Draw · Black</span><span/></div>
 {ordered.map(r=><div key={r.uci} className="branch-row" onPointerEnter={()=>hover(r.uci)} onPointerLeave={()=>hover(null)}>
 <button onClick={()=>{hover(null);set([...moves,r.uci])}} title={r.name||'Explore '+r.san}>
 <div><i title={r.state} className={'marker '+r.state}/><b>{r.san}</b>{r.book.length>0&&<BookOpen size={13}/>}</div>
 <div>{total(r[field])?num(total(r[field])):'—'}</div><Results a={r[field]}/></button>
 {mine?<button onClick={()=>pin(r.uci)} className={d.pin===r.uci?'gold':''} aria-label={'Prefer '+r.san} title="Prefer this move in adaptive practice"><Pin size={15} fill={d.pin===r.uci?'currentColor':'none'}/></button>:<button aria-label={'Explore '+r.san} onClick={()=>set([...moves,r.uci])}><ChevronRight size={15}/></button>}
 </div>)}
 {!ordered.length&&!busy&&<p className="pad">No matching games. Try another pool, play a move on the board or check with Stockfish.</p>}
 </div>
 <div className="legend">{states.map(s=><span key={s}><i className={'marker '+s}/>{s}</span>)}</div>
 <div className="line lower-row"><span><BookOpen size={13}/> Course move</span><span>{mine?'Pin a preferred reply':'Choose a reply to branch'}</span></div>
 <div className="engine-note">
 <div className="line"><b>Stockfish 19 {suggestion&&<em>{cp(suggestion.cp)}</em>}</b><button className="link" onClick={evaluate} disabled={loading||b.isGameOver()}>Go deeper <TrendingUp size={14}/></button></div>
 {suggestion&&<div className="rep-pv">{suggestion.san.slice(0,6).map((san,i)=><button key={i} onClick={()=>set([...moves,...suggestion.pv.slice(0,i+1)])}>{san}</button>)}</div>}
 {advice&&<p><AnalysisText fen={d.fen} moves={suggestion?.pv} text={advice}/></p>}
 <button className="link gold" onClick={ask} disabled={loading||b.isGameOver()}><Sparkles size={15}/>{loading?'Checking…':'Explain this position'}</button>
 </div>
 {d.examples.length>0&&<details><summary>Your games here ({d.n})</summary>{d.examples.map(e=><button className="match-row" key={e.gid} onClick={()=>open(e.gid,e.i)}><b>{e.move}</b><span className="grow">{e.opp}</span><small>{fmtDate(e.ts)}</small><ArrowUpRight size={15}/></button>)}</details>}
 </>
}

function Chapters({c,setLesson,train,open,byGames}){
 const [view,choose]=useState('weak')
 const list=view==='weak'?c.spots:c.fresh
 if(byGames)return <div className="personal-lines">
 <div className="rep-transfer"><b>In your games</b><p>{c.transfer.tested?c.transfer.matched+' of '+c.transfer.tested+' decisions matched a course move after training.':'Once you meet a trained position again in rapid, you’ll see whether you used a course move.'}</p></div>
 <Seg options={[['weak','Recurring positions'],['fresh','Outside the course']]} active={view} onChange={choose}/>
 <p className="micro">{view==='weak'?'Ranked by win chance lost, with more weight on recent rapid games.':'Your first uncovered decision in recent rapid games. New examples appear after sync.'}</p>
 {list.map((e,i)=><div key={i} className="gap-row"><button onClick={()=>setLesson(null,e.moves)}><Board mini flip={c.side==='b'} fen={position(c,e.moves).fen()}/><div><b>{notation(e.i,e.last)} <ArrowRight size={14}/> {e.best||'…'}</b>
 <p>{view==='weak'?e.errors+' errors in '+e.n+' games':'vs '+e.opp}</p><small>{fmtDate(e.ts)}</small></div></button>
 <div><button className="secondary" onClick={()=>train({moves:e.moves,single:true})}>Retry</button><button className="link" onClick={()=>open(e.gid,e.i)}>Game <ArrowUpRight size={13}/></button></div></div>)}
 {!list.length&&<p className="pad">No matching positions in your archive yet.</p>}</div>
 return <div className="lesson-list"><p>{c.plan}</p>{c.source.startsWith('https:')&&<a href={c.source} className="link gold" target="_blank" rel="noreferrer">Original Lichess study <ArrowUpRight size={14}/></a>}
 {c.lines.map((l,i)=><div className="lesson-row" key={i}>
 <button onClick={()=>setLesson(i,l.moves.slice(0,l.start))}><small>{String(i+1).padStart(2,'0')}</small><div className="grow"><h4>{l.title}</h4><p>{l.san.slice(l.start,l.start+6).join('  ')}</p>
 <div className="line-marks">{l.marks.map(m=><i key={m.i} className={'marker '+m.state} title={m.state}/>)}<small>{l.learnt} / {l.marks.length}</small></div></div></button>
 <button title="Practise this line" className="icon" disabled={!l.marks.length} onClick={()=>train({moves:l.moves.slice(0,l.start),line:i})}><Play size={18}/></button>
 </div>)}</div>
}


function Lesson({c,idx,moves,set,exit,train,d,peek}){
 const l=c.lines[idx],i=moves.length,here=l.notes[i],next=l.moves[i]
 const n=d.engine
 return <div className="guided">
 <button className="link" onClick={exit}><ArrowLeft size={15}/>All lessons</button>
 <h2><AnalysisText text={l.title} fen={c.fen} moves={l.moves} anchor={i}/></h2><p><AnalysisText text={l.why} fen={c.fen} moves={l.moves} anchor={i}/></p>
 <div className="line-marks">{l.moves.slice(l.start).map((u,j)=><button key={j} className={i===l.start+j+1?'on':''} onPointerEnter={()=>peek(previewMove(c.fen,l.moves,l.start+j))} onPointerLeave={()=>peek(null)} onClick={()=>set(l.moves.slice(0,l.start+j+1))}>{l.san[l.start+j]}</button>)}</div>
 <div className="focus-card"><span className="eyebrow"><Lightbulb size={16}/> {next?sideName(d.turn)+' to play':'End of line'}</span>
 {i>0&&<LastIdea c={c} moves={moves} note={here}/>}
 <p>{!next?'Can you reach this position again without help?':d.turn===c.side?'Before moving, what has your opponent changed?':'What reply should you expect? Predict it before revealing the move.'}</p>
 {next&&<button className="link gold" onClick={()=>set([...moves,next])}>Show next move <ArrowRight size={16}/></button>}</div>
 {n&&<details><summary>Engine comparison</summary><p>Stockfish · {cp(n.cp)} · <InlineLine fen={d.fen} moves={n.pv} count={6}/></p></details>}
 <div className="row"><button className="secondary" onClick={()=>set(l.moves.slice(0,Math.max(0,i-1)))} disabled={!i}><ChevronLeft size={17}/>Back</button><button className="primary grow" onClick={()=>train({line:idx,moves:l.moves.slice(0,l.start)})} disabled={!l.marks.length}>Test this line <Target size={17}/></button></div>
 </div>
}
const sources={adaptive:'Adaptive',rapid:'Rapid sample',strong:'2200+ sample',history:'Your opponents',engine:'Stockfish',course:'Course line'}
function Trainer({c,config,exit,toast,finish}){
 const replay=useReplay(),preview=replay.frame
 const line=config.line==null?null:c.lines[config.line]
 const [moves,set]=useState(config.moves),[busy,wait]=useState(false),[res,result]=useState(null),[hint,help]=useState(null),[stats,tally]=useState([]),[source,from]=useState(''),[end,stop]=useState(false)
 const b=position(c,moves)
 const mode=config.mode||'adaptive',side=c.side
 const finished=end||b.isGameOver()||!!line&&moves.length>=line.moves.length
 const player=b.turn()===side
 const query={course:c.id,moves,line:config.line}
 const [retry,retryReply]=useState(false)
 const enemy=async()=>{
  retryReply(false)
  wait(true)
  try{
   const r=line?{move:line.moves[moves.length],source:'course'}:await request('reply',{...query,mode})
   if(r.over||!r.move)stop(true)
   else{set(a=>[...a,r.move]);from(r.source)}
  }catch(e){retryReply(true);toast(e.message)}finally{wait(false)}
 }
 useEffect(()=>{
  if(!finished&&!player&&!res){const t=setTimeout(enemy,350);return()=>clearTimeout(t)}
 },[moves.length,finished])
 async function submit(u,tip=false){
   if(busy||!player||finished||res)return
   wait(true)
   try{
    const out=await request('grade',{...query,hintOnly:tip,hint:!!hint,move:u})
    if(tip){help(out.square);return}
    result({...out,answer:u,played:u?position(c,[...moves,u]).history().at(-1):''})
    tally(a=>[...a,!!(out.correct&&!hint)])
   }catch(e){toast(e.message)}finally{wait(false)}
 }
 const finalStep=!!res&&(config.single||(!line&&stats.length>=8)||line&&moves.length+1>=line.moves.length)
 function advance(){
    replay.close()
    if(finalStep){stop(true);result(null);return}
    const u=line?res.expected:res.correct&&res.answer?res.answer:res.expected
    set(prev=>[...prev,u]);result(null);help(null)
 }
 const boardMoves=res?.correct&&res.answer?[...moves,res.answer]:moves
 const board=position(c,boardMoves)
 const points=stats.filter(Boolean).length
 const prior=res?.past&&[res.past.move,...res.past.reply]
 const here=b.fen()
 const answer=res&&(res.correct?res.answer:res.expected)
 const continuation=res&&answer===res.engine.pv[0]?res.engine.pv.slice(1):line&&answer===line.moves[moves.length]?line.moves.slice(moves.length+1):[]
 return <main className="studio drill opening-drill">
 <div className="board-wrap"><div className="player line"><h3><Dot side={side}/>{sideName(side)} · {c.name}</h3><span>{points} / {stats.length} first try</span></div>
 <Board fen={replay.ghost?.fen||preview?.fen||board.fen()} diagram={replay.ghost?.diagram} flip={side==='b'} last={replay.ghost?null:preview?preview.last:boardMoves.at(-1)} hint={res||preview?null:hint} arrow={!replay.ghost&&!preview&&res&&!res.correct?res.expected:replay.best} quiz={!res&&!finished} explore={res?replay.explore:null} onMove={res&&!busy&&!finished?u=>replay.explore(u,preview?null:{root:c.fen,moves:boardMoves}):!preview&&!res&&!busy&&player&&!finished?submit:null}/>
 <div className="player line"><button className="link" onClick={exit}><ArrowLeft size={16}/>Back to openings</button><span>{source&&'Reply · '+sources[source]}</span></div></div>
 <section className="card drill-panel">
 <span className="eyebrow"><Target size={17}/>{line?'Line recall':config.single?'Opening decision':sources[mode]+' training'}</span>
 {finished?<><h2>{points} of {stats.length} unaided</h2><p>Your missed positions return in ten minutes. For the next game, try describing the plan behind the move in one sentence.</p><p><AnalysisText fen={c.fen} moves={line?.moves||moves} anchor={moves.length} text={line?.why||c.plan}/></p><button className="primary" onClick={finish}>Finish <Check size={17}/></button></>:
 <><h2><AnalysisText fen={c.fen} moves={line?.moves||moves} anchor={moves.length} text={line?.title||c.name}/></h2>
 {boardMoves.length>0&&<Walk key={boardMoves.join()} replay={replay} fen={c.fen} moves={boardMoves} notes={line?.notes} label="Opening moves" compact/>}
 {preview&&!replay.custom&&<button className="link gold" onClick={replay.close}><RotateCcw size={15}/>Return to current position</button>}
 {busy?<Loading text={player?'Checking the move…':'Choosing a reply…'}/>:res?<><CustomLine replay={replay}/><div className={'feedback '+(res.correct?'right':'')}>
 <h3>{!res.answer?'Solution':res.correct?res.warning?'Line recalled · check the risk':res.match?'Recalled':'Good alternative':res.acceptable?'Playable, outside this line':'Try the alternative'}</h3>
 {res.played&&<p>You played <InlineLine fen={here} moves={res.answer===res.engine.pv[0]?res.engine.pv:[res.answer]} count={1}/>. {!res.match&&<>{line?'The lesson move is ':'Compare it with '}<InlineLine fen={here} moves={[res.expected]} />.</>}</p>}
 <MoveIdea fen={here} u={answer} note={answer===res.expected?line?.notes?.[moves.length+1]:null} reply={continuation[0]} line={continuation.slice(0,5)}/>
 {line&&!line.notes?.[moves.length+1]&&<p><b>Line idea</b> · <AnalysisText fen={c.fen} moves={line.moves} anchor={moves.length} text={line.why}/></p>}
 {prior&&<div className="past-choice"><small>From your games · Select a move to preview</small>
 <p>Playing <InlineLine fen={here} moves={prior} count={1}/> here cost you about {res.past.loss} win-chance points.</p>
 {prior.length>1&&<p>{sideName(side==='w'?'b':'w')} can reply <InlineLine fen={here} moves={prior} start={1} count={1}/>. {prior.length>2&&<>Stockfish continues <InlineLine fen={here} moves={prior} start={2}/>.</>}</p>}
 </div>}
 {res.warning&&<p>The engine prefers another move. A course match only measures recall.</p>}
 <Walk replay={replay} fen={b.fen()} moves={res.engine.pv} label="Engine continuation" extend/>
 {prior&&<Walk replay={replay} fen={here} moves={prior} label="Your move and best reply" extend/>}
 {res.memory&&<small>Next review · {new Date(res.memory.due*1000).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</small>}</div>
 <button className="primary" onClick={advance}>{finalStep?'See result':res.correct?'Play on':'Continue with '+res.expectedSan} <ArrowRight size={17}/></button></>:
 !player?retry?<button className="secondary" onClick={enemy}>Retry opponent reply</button>:<Loading text="Choosing a reply…"/>:
 <><p className="prompt">{line?'Recall your next move in this line. A playable alternative is shown separately.':'What changed after the last move? Choose a move and predict the reply.'}</p>
 {moves.length>0&&<details className="plan-box"><summary><Lightbulb size={15}/>What did the last move do?</summary><LastIdea c={c} moves={moves} note={line?.notes?.[moves.length]}/></details>}
 <Plan course={c} fen={here}/>
 {hint&&<p className="gold">Look at the piece on <AnalysisText text={hint} fen={here}/>.</p>}
 <div className="row"><button className="secondary grow" disabled={!!hint||!!preview} onClick={()=>submit('',true)}><Lightbulb size={16}/>Hint</button><button className="secondary grow" disabled={!!preview} onClick={()=>submit('')}><Eye size={16}/>Reveal</button></div></>}
 <button className="link" disabled={busy} onClick={exit}>End session</button></>}
 </section></main>
}

function Desk({c,data,choose,modal,toast,reload,open,train,initial,entry}){
 const [saving,save]=useState(false)
 const [preview,peek]=useState(null),[chosen,select]=useState(0)
 const [moves,nav]=useState(initial||c.root),[tab,change]=useState(new URLSearchParams(location.search).get('tree')==='1'?'tree':'explore'),[lesson,learn]=useState(null),[arrow,hover]=useState(null)
 const [state,show]=useState({}),[serial,tick]=useState(0),[style,practice]=useState(false),[mode,setMode]=useState('adaptive')
 const ref=useRef()
 const id=c.id+':'+moves.join(',')
 useEffect(()=>{
   let live=true
   request('node',{course:c.id,moves}).then(d=>{if(live)show({id,d})}).catch(e=>{if(live)show({id,err:e.message})})
   return ()=>{live=false}
 },[id,serial])
 const d=state.id===id?state.d:null
 const b=position(c,moves),s=c.side
 const pivot=c.spots.find(x=>x.errors>0&&!x.level)
 const set=(ms)=>{peek(null);nav(ms);hover(null);if(lesson!==null&&c.lines[lesson].moves.slice(0,ms.length).join()!==ms.join()){learn(null);change('explore')}}
 const go=(i,ms)=>{learn(i);change(i==null?'explore':'lines');nav(ms);hover(null);ref.current?.scrollTo(0,0)}
 const chooseTab=v=>{peek(null);learn(null);change(v);hover(null);ref.current?.scrollTo(0,0)}
 const route=tab==='tree'?(c.lines[chosen]?.moves.slice(0,moves.length).join()===moves.join()?c.lines[chosen].moves:c.lines.find(l=>l.moves.slice(0,moves.length).join()===moves.join())?.moves):null
 const start=config=>train({course:c.id,...config})
 const due=data.due.filter(t=>t.course===c.id)
 return <main className="rep-page">
 <div className="line rep-heading">
 <div><button className="course-title" onClick={()=>modal('courses')}><Dot side={s}/><h1>{entry?.free&&entry.course===c.id?'Free exploration':c.name}</h1><ChevronDown size={21}/></button>
 {entry&&c.id===entry.course?<button className="link from-opponent" onClick={()=>open(entry.gid,entry.i)}>Return to game <ArrowUpRight size={14}/></button>:<p>{c.lines.length} lines · {c.source==='Tempo'?c.recent+' entries in your last 100 rapid games':sideName(s)+' · '+(planKey(c)==='kia'?'Annotated course':c.source==='Personal'?'Personal repertoire':'Imported study')}</p>}</div>
 <div className="rep-actions">
 <button className="link" onClick={()=>modal('link')}><Wifi size={16}/>{data.linked?'Lichess connected':'Lichess'}</button>
 {c.lines.length>0&&<a href={'/api/course/'+c.id+'/pgn'} className="icon" aria-label="Export course PGN" title="Export course PGN"><Download size={18}/></a>}
 <button className="secondary" onClick={()=>modal('import')}><Upload size={16}/>Import study</button>
 <button className="primary" disabled={b.isGameOver()} onClick={()=>practice(true)}><Swords size={17}/>Train opening</button>
 </div></div>
 <div className="rep-grid">
 <div className="rep-board">
 <Board flip={s==='b'} fen={preview?.fen||b.fen()} last={preview?null:moves.at(-1)} diagram={preview?.diagram} arrow={preview?null:arrow} onMove={preview?null:u=>{if(moves.length<110)set([...moves,u])}}/>
 <Path {...{course:c,moves,set,peek}} line={lesson===null?route:c.lines[lesson].moves}/>
 <div className="line rep-foot"><span><Dot side={b.turn()}/>{b.isGameOver()?'Game over':sideName(b.turn())+' to play'}</span>
 {c.fen===new Chess().fen()&&moves.length>=(s==='b'?2:1)&&moves.length<=44&&<button onClick={()=>save(true)} className="link"><Plus size={15}/>Save line</button>}
 <button className="link" onClick={()=>modal('courses')}><Library size={16}/>Opening library</button></div>
 {saving&&<SaveLine {...{c,moves,toast}} collections={data.courses.some(c=>c.id==='my-w')} close={()=>save(false)} saved={r=>{save(false);choose(r.course,r.moves);change('lines');learn(null)}}/>}
 </div>
 <section className="card rep-sidebar">
 <div className="tabs rep-tabs">{[['explore',ListTree,'Explorer'],['tree',Layers,'Lines'],['lines',BookOpen,'Lessons'],['gaps',History,'My games']].map(([v,Icon,label])=><button key={v} className={tab===v?'sel':''} onClick={()=>chooseTab(v)}><Icon size={16}/>{label}</button>)}</div>
 <div className="rep-scroll" ref={ref}>
 {lesson===null&&<div className="plan-row"><Plan course={c} fen={b.fen()}/><IdeaStart c={c} begin={()=>start({ideas:true,moves})}/></div>}
 {tab==='explore'&&moves.length>0&&<LastIdea c={c} moves={moves} note={c.lines.find(l=>l.moves.slice(0,moves.length).join()===moves.join())?.notes?.[moves.length]}/>}
 {tab==='tree'?<Lines {...{c,moves,set,d,peek,chosen,select}} train={start}/>:lesson!==null?(d?<Lesson {...{c,moves,set,d,peek}} idx={lesson} train={start} exit={()=>chooseTab('lines')}/>:<Loading err={state.err}/>):tab==='explore'?<>
 {due.length>0&&<button className="due-strip" onClick={()=>start({...due[0],single:true})}><Clock3 size={16}/>{due.length} {due.length===1?'decision':'decisions'} due <ArrowRight size={15}/></button>}
 {pivot&&moves.join()===c.root.join()&&<button className="rep-focus" onClick={()=>set(pivot.moves)}>
 <div><span className="eyebrow"><Target size={16}/>First to review</span><b>{notation(pivot.i,pivot.last)} · {pivot.errors} errors in {pivot.n} games</b></div><ChevronRight size={19}/></button>}
 {d?<Explorer {...{c,d,moves,set,hover,toast,open}} link={()=>modal('link')} train={start} reload={()=>{tick(i=>i+1);reload()}}/>:<Loading err={state.err} text="Matching position…"/>}
 </>:<Chapters c={c} train={start} setLesson={go} byGames={tab==='gaps'} open={open}/>}
 </div>
 <div className="rep-bottom"><Progress course={c}/>{data.due.length>0?<button onClick={()=>train({...data.due[0],single:true})} className="link gold">{data.due.length} due <ArrowRight size={15}/></button>:<button className="link" onClick={()=>modal('mastery')}>Mastery <GraduationCap size={16}/></button>}</div>
 </section></div>
 {style&&<Modal title="Train this opening" close={()=>practice(false)}>
 <p>Play as {sideName(s)} from the current board. The opponent chooses a new line each time. You’ll play up to eight decisions.</p>
 <div className="mode-list">{[['adaptive','Adaptive','Mix your weak branches, frequent replies and course moves.'],['history','Your opponents','Sample replies from games in your own archive.'],['rapid','Rapid players','Practise against common moves from the rapid sample.'],['strong','Tournament players','See how players rated 2200+ respond.']].map(([v,l,h])=><button key={v} className={mode===v?'active':''} onClick={()=>setMode(v)}><div className="grow"><b>{l}</b><p>{h}</p></div>{mode===v&&<Check size={17}/>}</button>)}</div>
 <small>If a sample runs out, Tempo uses the other pools and then Stockfish. The source is shown beneath the board.</small>
 <button className="primary" onClick={()=>start({moves,mode})}>Play from here <ArrowRight size={16}/></button>
 {s===b.turn()&&<button className="secondary" onClick={()=>start({moves,single:true})}>Test just this decision</button>}</Modal>}
 </main>
}

export function Openings({status,open,toast,entry}){
 const [v,tick]=useState(0),[which,pick]=useState(entry?.course||new URLSearchParams(location.search).get('course')||localStorage.getItem('tempoCourse')||'modern'),[box,modal]=useState(''),[config,test]=useState(null),[resume,back]=useState(entry?.moves||null)
 const version=status.version+':'+v
 const {data,err}=useData('academy',version)
 const {data:c,err:problem}=useData('course/'+which,version)
 const reload=()=>tick(x=>x+1)
 function choose(id,ms=null){localStorage.setItem('tempoCourse',id);back(ms);pick(id);modal('');reload()}
 useEffect(()=>{let auth=new URLSearchParams(location.search).get('auth');if(auth){toast(auth==='ok'?'Connected to Lichess':'Lichess sign-in did not finish');history.replaceState(null,'','/#openings');const back=sessionStorage.getItem('lichessReturn');sessionStorage.removeItem('lichessReturn');if(back&&auth==='ok')modal(back)}},[])
 if(!data||!c)return <><Loading err={err||problem}/>{problem&&<button className="secondary" onClick={()=>choose('modern')}>Reset course</button>}</>
 const exit=()=>{test(null);reload();window.scrollTo(0,0)}
 function train(x){if(x.course!==which)pick(x.course);back(x.moves);test(x);window.scrollTo(0,0)}
 if(config?.ideas)return <IdeaTest c={c} exit={exit}/>
 if(config)return <Trainer c={c} config={config} exit={exit} toast={toast} finish={exit}/>
 return <><Desk key={which} {...{c,data,choose,modal,toast,reload,open,train,entry}} initial={resume}/>
 {box==='courses'&&<Catalog data={data} active={which} choose={choose} toast={toast} close={()=>modal('')} importer={()=>modal('import')}/>}
 {box==='import'&&<ImportStudy data={data} close={()=>modal('')} finish={choose} toast={toast}/>}
 {box==='link'&&<LinkDialog data={data} close={()=>modal('')} toast={toast} reload={reload}/>}
 {box==='mastery'&&<Modal title="Repertoire mastery" close={()=>modal('')}><p>A decision counts as learned after three correct, unaided attempts on separate due dates. Matching positions share progress across move orders.</p><p>Course tests measure exact recall. Adaptive training accepts sound alternatives. A miss, reveal or assisted attempt is scheduled again in ten minutes.</p><p>{data.success||0} of {data.total} decisions passed without assistance across your repertoire.</p></Modal>}</>
}

