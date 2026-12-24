import React,{useEffect,useRef,useState} from 'react'
import {Bell,RefreshCw,Sparkles} from 'lucide-react'
import {api} from './ui'

const SEEN='tempoCoachSeen'
export function Notifications({status,update,toast,restart,updating}){
 const [open,show]=useState(false),[seen,see]=useState(()=>localStorage.getItem(SEEN)==='1')
 const box=useRef()
 const coach=status.coachSetup,ready=status.update.ready
 // An update opens the panel once by itself. The coach offer only lights the bell until it has been read.
 useEffect(()=>{if(ready)show(true)},[ready])
 useEffect(()=>{if(open&&!seen){localStorage.setItem(SEEN,'1');see(true)}},[open])
 useEffect(()=>{
  if(!open)return
  const away=e=>{if(e.type==='keydown'?e.key==='Escape':!box.current.contains(e.target))show(false)}
  addEventListener('pointerdown',away);addEventListener('keydown',away)
  return()=>{removeEventListener('pointerdown',away);removeEventListener('keydown',away)}
 },[open])
 async function run(action){try{await api('coach/'+action,{});await update()}catch(e){toast(e.message)}}
 const count=(ready?1:0)+(coach.installed?0:1),lit=ready||coach.error||(!coach.installed&&!seen)
 return <div className="notifications" ref={box}>
 <button className="bell" aria-label={'Notifications'+(count?', '+count:'')} aria-expanded={open} title="Notifications" onClick={()=>show(!open)}><Bell size={19}/>{lit&&<i/>}</button>
 {open&&<section className="bell-panel card" aria-label="Notifications">
 {ready&&<div className="notice"><RefreshCw size={18}/><div><b>Tempo Chess updated</b><p>Restart to see what’s new.</p><button className="primary" disabled={updating} onClick={restart}>{updating?'Restarting…':'Restart'}</button></div></div>}
 {!coach.installed&&<div className="notice"><Sparkles size={18}/><div><b>AI coach</b>
 {coach.step?<><p>{coach.step}{coach.step==='Downloading'&&' · '+Math.floor(100*coach.done/coach.total)+'%'}</p><progress aria-label="Coach download" max={coach.total} value={coach.done}/>{coach.step==='Downloading'&&<button className="link" onClick={()=>run('cancel')}>Pause</button>}</>
 :<><p className={coach.error?'negative':''}>{coach.error||'Picks the answer that fits your question. '+(coach.total/1e9).toFixed(1)+' GB.'}</p><button className="secondary" onClick={()=>run('install')}>{coach.partial?'Resume':'Install'}</button></>}</div></div>}
 {!count&&<p className="notice-empty">You’re all caught up.</p>}
 </section>}
 </div>
}
