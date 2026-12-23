import React,{useState} from 'react'
import {ArrowRight,Download,LoaderCircle} from 'lucide-react'
import {api} from './ui'

// Changing account restarts the local server, so wait until the new one answers.
async function choose(user){
 const name=await api('setup',{user})
 for(let i=0;i<120;i++){
   await new Promise(resolve=>setTimeout(resolve,500))
   const s=await api('status').catch(()=>null)
   if(s&&!s.setup&&s.user===name){location.replace('/?account='+encodeURIComponent(name||'guest')+'#games');return}
 }
 throw Error('Tempo did not restart. Open it again from the Start menu.')
}
export function Setup({first=false,current=''}){
 const [name,set]=useState(current),[busy,wait]=useState(false),[err,fail]=useState('')
 async function save(user){
   wait(true);fail('')
   try{await choose(user)}catch(e){fail(e.message);wait(false)}
 }
 const form=<form className="setup-form" onSubmit={e=>{e.preventDefault();save(name.trim())}}>
 <label htmlFor="chesscom-name">Chess.com username</label>
 <div className="row"><input id="chesscom-name" type="text" autoComplete="off" spellCheck={false} maxLength={25} autoFocus={first} disabled={busy} value={name} onChange={e=>set(e.target.value)}/>
 <button className={first?'primary':'secondary'} disabled={busy||!name.trim()||name.trim().toLowerCase()===current}>{busy?<LoaderCircle className="spin" size={16}/>:first?'Import my games':'Switch'}{first&&!busy&&<ArrowRight size={16}/>}</button></div>
 {err&&<p role="alert" className="negative">{err}</p>}
 {busy&&<p role="status">Setting up your workspace…</p>}
 </form>
 if(!first)return form
 return <div className="finish card setup"><img src="/chess-icon.svg" alt="" width="84" height="84"/><h1>Welcome to Tempo</h1>
 <p>Tempo downloads your public games and reviews them with Stockfish on this computer. No password is needed.</p>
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
 <p>Installed · {status.coach}. A local model picks the most useful coaching notes for your question. It frees its memory after five idle minutes.</p>
 {asked?<div className="row"><button className="secondary" onClick={()=>run('remove')}>Remove the coach</button><button className="link" onClick={()=>ask(false)}>Keep it</button></div>
 :<button className="link" onClick={()=>ask(true)}>Remove to free space</button>}
 </>:<>
 <p>The coach answers from engine notes. An optional local model can choose the most useful notes for each question. It is a {gb(c.total)} GB download, runs on this computer and works best with a graphics card.</p>
 <div className="row"><button className="secondary" onClick={()=>run('install')}><Download size={15}/>{c.partial?'Resume download':'Install AI coach'}</button>
 {c.partial&&<button className="link" onClick={()=>run('remove')}>Discard download</button>}</div>
 </>}
 {c.error&&<p role="alert" className="negative">{c.error}</p>}
 </section>
}
