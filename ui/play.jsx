import React,{useEffect,useState} from 'react'
import {ArrowRight,Copy,ExternalLink,Swords} from 'lucide-react'
import {api,opp,result,fmtDate} from './ui'
import {Setup} from './setup'
export const chessUrl='https://www.chess.com/play/online'
export const hasButton=()=>!!document.documentElement.dataset.tempoPlay
export function Play({status,open,toast,latest}){
 const [installed,found]=useState(hasButton)
 useEffect(()=>{
  if(installed)return
  const t=setInterval(()=>{if(hasButton())found(true)},500)
  return()=>clearInterval(t)
 },[installed])
 const folder=status.extension,own=matchMedia('(display-mode: standalone)').matches
 // Without a username Tempo cannot tell whose game is being played, so it could not lock the coach.
 if(!status.user)return <main className="page"><div className="page-top"><div><h1>Play</h1><p>Add your Chess.com username first. Tempo uses it to find your games.</p></div></div><Setup current=""/></main>
 return <main className="page play-page">
 <div className="page-top"><div><h1>Play</h1><p>Play on Chess.com with your usual account, then come straight back to your review.</p></div></div>
 <section className="card play-now"><Swords size={34}/><div className="grow"><h2>{status.playing?'Game in progress':'Play a game'}</h2>
 <p>{status.playing?'Tempo will review it as soon as it ends.':installed?'Chess.com opens in this tab. When your game ends, press Analyse in Tempo.':'Chess.com opens in this tab. Finished games appear in Tempo automatically.'}</p></div>
 <a className="primary" href={status.game_url||chessUrl}>{status.playing?'Back to the game':'Play on Chess.com'}<ArrowRight size={17}/></a></section>
 {latest&&<button className="secondary full" onClick={()=>open(latest.id)}>Review last game · {result(latest)} vs {latest[opp(latest.side)]} · {fmtDate(latest.ts)}<ArrowRight size={15}/></button>}
 {installed?<p>First time here? Log in to Chess.com once and Tempo remembers it.</p>
 :own&&status.browser==='chrome'?<section className="card play-setup"><h3>Add the Tempo button to Chrome</h3>
 <p>Do this once to get <b>Analyse in Tempo</b> and ad removal.</p>
 <ol><li><button className="link gold" onClick={()=>api('extensions',{}).catch(e=>toast(e.message))}>Open a Chrome window</button> and go to <code>chrome://extensions</code>.</li><li>Turn on <b>Developer mode</b> in the top right.</li><li>Choose <b>Load unpacked</b> and paste <code>{folder}</code> <button className="icon" aria-label="Copy folder path" title="Copy folder path" onClick={()=>navigator.clipboard.writeText(folder).then(()=>toast('Folder path copied'))}><Copy size={16}/></button></li><li>Come back here and press <button className="link gold" onClick={()=>location.reload()}>Refresh</button>.</li></ol></section>
 :<section className="card play-setup"><h3>Use the Tempo window</h3><p>It has <b>Analyse in Tempo</b> and ad removal built in.</p>
 <button className="primary" onClick={()=>api('window',{}).then(()=>toast('Opening the Tempo window')).catch(e=>toast(e.message))}>Open the Tempo window<ExternalLink size={16}/></button></section>}
 </main>
}
