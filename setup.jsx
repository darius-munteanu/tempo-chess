import React,{useState} from 'react'
import {ArrowRight,LoaderCircle} from 'lucide-react'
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
