import React,{useEffect,useState} from 'react'
import {ArrowRight,Download,LoaderCircle} from 'lucide-react'
import {api,Avatar,fmtDate} from './ui'
import {hasButton} from './play'
import {planTour} from './tour'

// Changing account restarts the local server, so wait until the new one answers.
async function choose(user){
 const {setup:first}=await api('status')
 const name=await api('setup',{user})
 for(let i=0;i<120;i++){
   await new Promise(resolve=>setTimeout(resolve,500))
   const s=await api('status').catch(()=>null)
   if(s&&!s.setup&&s.user===name){if(first)planTour();location.replace('/?account='+encodeURIComponent(name||'guest')+'#games');return}
 }
 throw Error('Tempo did not restart. Open it again from the Start menu.')
}
// Accept a pasted profile link as well as a plain username.
const clean=text=>text.trim().replace(/^(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:member|players?)\//i,'').replace(/[\/?#].*$/,'')
function usePlayer(name){
 const [state,set]=useState({})
 useEffect(()=>{
   if(!/^[\w-]{3,25}$/.test(name))return
   let live=true
   // Wait for a pause in typing. If the lookup fails, the button still works.
   const timer=setTimeout(()=>{
     set({name,loading:true})
     api('player/'+name).then(p=>{if(live)set({name,player:p.user?p:null,missing:!p.user})}).catch(()=>{if(live)set({name})})
   },400)
   return()=>{live=false;clearTimeout(timer)}
 },[name])
 return state.name===name?state:{}
}
// Works in Tempo's own window, where the extension can see who signed in.
function Login({disabled,fail}){
 const [ready,found]=useState(hasButton)
 useEffect(()=>{
  if(ready)return
  const t=setInterval(()=>{if(hasButton())found(true)},300)
  return()=>clearInterval(t)
 },[ready])
 if(!ready)return null
 return <button type="button" className="secondary full login" disabled={disabled} onClick={()=>api('login',{}).then(()=>location.assign('https://www.chess.com/login')).catch(e=>fail(e.message))}>Or log in with Chess.com<ArrowRight size={16}/></button>
}
// Chess.com sends the player back here once they have signed in.
export function LoggedIn(){
 const [name,set]=useState(''),[err,fail]=useState('')
 useEffect(()=>{(async()=>{
   const user=await api('login')
   if(!user)return location.replace('/')
   set(user)
   if((await api('status')).user===user.toLowerCase())return location.replace('/#games')
   await choose(user)
 })().catch(e=>fail(e.message))},[])
 return <main className="page"><div className="finish card setup"><img src="/chess-icon.svg" alt="" width="84" height="84"/><h1>{name?'Welcome, '+name:'Welcome to Tempo'}</h1>
 {err?<><p role="alert" className="negative">{err}</p><a className="primary" href="/">Try again</a></>:<><i className="loading-bar"/><p role="status">Setting up your workspace…</p></>}</div></main>
}
function Player({p,pick,disabled}){
 const ratings=Object.entries(p.ratings).map(([k,v])=>k[0].toUpperCase()+k.slice(1)+' '+v).join(' · ')
 return <button type="button" className="player-match" disabled={disabled} onClick={()=>pick(p.user)}>
 {p.picture?<img src={p.picture} alt="" width="44" height="44"/>:<Avatar name={p.user}/>}
 <span className="grow"><b>{p.user}</b><small>{ratings||'No ratings yet'}</small>{p.online>0&&<small>Last online {fmtDate(p.online)}</small>}</span><ArrowRight size={17}/></button>
}
export function Setup({first=false,current=''}){
 const [name,set]=useState(current),[busy,wait]=useState(false),[err,fail]=useState('')
 const typed=clean(name),same=typed.toLowerCase()===current
 const {player,missing,loading}=usePlayer(same?'':typed)
 async function save(user){
   wait(true);fail('')
   try{await choose(user)}catch(e){fail(e.message);wait(false)}
 }
 const form=<form className="setup-form" onSubmit={e=>{e.preventDefault();if(typed)save(typed);else{fail('Type your username first.');e.target.elements[0].focus()}}}>
 <label htmlFor="chesscom-name">Chess.com username</label>
 <div className="row"><input id="chesscom-name" type="text" autoComplete="off" spellCheck={false} maxLength={80} aria-describedby="player-result" autoFocus={first} disabled={busy} value={name} onChange={e=>{set(e.target.value);fail('')}}/>
 <button className={first?'primary':'secondary'} disabled={busy||(!first&&(!typed||same))}>{busy?<LoaderCircle className="spin" size={16}/>:first?'Import my games':'Switch'}{first&&!busy&&<ArrowRight size={16}/>}</button></div>
 <div id="player-result" aria-live="polite">
 {player?<Player p={player} pick={save} disabled={busy}/>:loading?<p>Looking for {typed}…</p>:missing&&!err&&<p>No player called {typed}. Check the spelling.</p>}</div>
 <Login disabled={busy} fail={fail}/>
 {err&&<p role="alert" className="negative">{err}</p>}
 {busy&&<p role="status">Setting up your workspace…</p>}
 </form>
 if(!first)return form
 return <div className="finish card setup"><img src="/chess-icon.svg" alt="" width="84" height="84"/><h1>Welcome to Tempo</h1>
 <p>Tempo downloads your public games and reviews them with Stockfish on this computer.</p>
 {form}
 <button className="link" disabled={busy} onClick={()=>save('')}>Continue without an account and import PGN files</button></div>
}

export function CoachSetup({status,update,toast}){
 const [asked,ask]=useState(false)
 const c=status.coachSetup,gb=n=>(n/1e9).toFixed(1)
 async function run(action){
   ask(false)
   try{await api('coach/'+action,{});await update()}catch(e){toast(e.message)}
 }
 return <section className="coach-setup"><h3>AI coach</h3>
 {c.step?<>
 <p role="status">{c.step}{c.step==='Downloading'&&' · '+gb(c.done)+' of '+gb(c.total)+' GB'}…</p>
 <progress aria-label="Coach download" max={c.total} value={c.done}/>
 {c.step==='Downloading'&&<button className="secondary" onClick={()=>run('cancel')}>Pause</button>}
 </>:c.installed?<>
 <p>Installed · {status.coach}. Runs on your PC.</p>
 {asked?<div className="row"><button className="secondary" onClick={()=>run('remove')}>Remove the coach</button><button className="link" onClick={()=>ask(false)}>Keep it</button></div>
 :<button className="link" onClick={()=>ask(true)}>Remove to free space</button>}
 </>:<>
 <p>Understands questions in your own words. {gb(c.total)} GB download, runs on your PC.</p>
 <div className="row"><button className="secondary" onClick={()=>run('install')}><Download size={15}/>{c.partial?'Resume download':'Install AI coach'}</button>
 {c.partial&&<button className="link" onClick={()=>run('remove')}>Discard download</button>}</div>
 </>}
 {c.error&&<p role="alert" className="negative">{c.error}</p>}
 </section>
}
