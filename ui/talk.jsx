import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {ArrowUp,MessageCircle,Swords,RotateCcw,X} from 'lucide-react'
import {api,sideName,Loading} from './ui'
import {AnalysisText} from './preview'

// The board on screen announces its position, so the coach works on every page.
let shown=null
const listeners=new Set()
function set(next){shown=next;listeners.forEach(f=>f())}
export function useShownPosition(id,fen,flip,quiz,off){
 useEffect(()=>{
  if(off)return
  // Hovering a move flips the board for a moment. Only follow it once it settles.
  const t=setTimeout(()=>set({id,fen,flip:!!flip,quiz:!!quiz}),shown?.id===id&&shown.quiz===!!quiz?250:0)
  return()=>clearTimeout(t)
 },[id,fen,flip,quiz,off])
 useEffect(()=>()=>{if(shown?.id===id)set(null)},[id])
}
const subscribe=f=>{listeners.add(f);return()=>listeners.delete(f)}

export function CoachDock({chat,setChat,status,update,toast}){
 const at=useSyncExternalStore(subscribe,()=>shown)
 const {open=false,msgs=[],draft='',busy=false}=chat
 const edit=patch=>setChat(c=>({...c,...(typeof patch==='function'?patch(c):patch)}))
 const log=useRef(),input=useRef()
 useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[msgs.length,busy,open])
 useEffect(()=>{if(open)input.current?.focus({preventScroll:true})},[open])
 // The same corner that brought the player here takes them back.
 if(status.playing&&status.game_url)return <a className="coach-open return-game" href={status.game_url}><Swords size={18}/>Return to game</a>
 if(!at&&!open)return null
 if(!open)return <button className="coach-open" onClick={()=>edit({open:true})}><MessageCircle size={18}/>Ask the coach</button>
 const c=status.coachSetup
 async function install(){try{await api('coach/install',{});await update()}catch(e){toast(e.message)}}
 const mine=at?.flip?'b':'w',turn=at?.fen.split(' ')[1]
 const blocked=!('playing' in status)?'Restart Tempo to turn on the coach.'
  :status.playing?'You have a game in progress on Chess.com. The coach is back as soon as it ends.'
  :!at?'Open a position to talk about it.'
  :at.quiz?'Make your move first. We can talk this position through once you’ve answered.':''
 async function send(question){
  question=question.trim()
  if(!question||busy||blocked)return
  const {fen}=at
  const history=msgs.filter(m=>m.fen===fen).slice(-4).map(({role,content})=>({role,content}))
  edit(c=>({busy:true,draft:'',msgs:[...(c.msgs||[]),{role:'user',content:question,fen}]}))
  let reply
  try{const r=await api('chat',{fen,question,history,side:mine});reply={content:r.message,fallback:r.fallback}}
  catch(e){reply={content:e.message,failed:true}}
  edit(c=>({busy:false,msgs:[...c.msgs,{role:'assistant',fen,...reply}]}))
 }
 const other=mine==='w'?'b':'w'
 const ideas=[turn===mine?'What should I do in this position?':'What is my opponent’s best move?','How do I open this position?','What are the ideas for '+sideName(mine)+'?','What are the ideas for '+sideName(other)+'?','What is my opponent threatening?']
 return <aside className="coach-dock card" aria-label="Coach chat" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();edit({open:false})}}}>
 <div className="line"><div><h3>Coach</h3><small>{at&&!blocked?'Talking about the board on screen · '+sideName(turn)+' to move':'Talk through any position'}</small></div>
 <div className="row">{msgs.length>0&&<button className="icon" aria-label="Clear chat" title="Clear chat" disabled={busy} onClick={()=>edit({msgs:[]})}><RotateCcw size={16}/></button>}<button className="icon" aria-label="Close coach" onClick={()=>edit({open:false})}><X size={19}/></button></div></div>
 {!c.installed&&<div className="dock-install">{c.step?<><span>{c.step}…</span><progress aria-label="Coach download" max={c.total} value={c.done}/></>:<><span>Get fuller answers. {(c.total/1e9).toFixed(1)} GB, runs on your PC.</span><button className="link gold" onClick={install}>{c.partial?'Resume AI coach':'Install AI coach'}</button></>}</div>}
 <div className="dock-log" ref={log} role="log" aria-label="Conversation with the coach">
 {msgs.map((m,i)=><React.Fragment key={i}>{i>0&&m.fen!==msgs[i-1].fen&&<div className="dock-break">New position</div>}
 <div className={'bubble '+m.role}>{m.role==='user'||m.failed?m.content:<AnalysisText text={m.content} fen={m.fen}/>}{m.fallback&&<small>{status.coachSetup.installed?'Straight from Stockfish. The coach’s wording did not pass the board check.':'Stockfish’s notes. Install the AI coach for fuller answers.'}</small>}</div></React.Fragment>)}
 {busy&&<Loading text={msgs.length<2?'Waking the coach and checking the board…':'Checking the board…'}/>}
 {blocked?<p>{blocked}</p>:!busy&&msgs.at(-1)?.fen!==at.fen&&<div className="suggestions">{ideas.map(q=><button key={q} onClick={()=>send(q)}>{q}</button>)}</div>}
 </div>
 <form onSubmit={e=>{e.preventDefault();send(draft)}}><input ref={input} aria-label="Message the coach" placeholder="Ask anything, or “what if I play Nf3?”" maxLength={400} value={draft} disabled={!!blocked} onChange={e=>edit({draft:e.target.value})}/><button className="primary" aria-label="Send" disabled={busy||!!blocked||!draft.trim()}><ArrowUp size={18}/></button></form>
 </aside>
}
