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
 const folder=status.extension
 // Without a username Tempo cannot tell whose game is being played, so it could not lock the coach.
 if(!status.user)return <main className="page"><div className="page-top"><div><h1>Play</h1><p>Add your Chess.com username first. Tempo uses it to find your games and to lock the coach while you play.</p></div></div><Setup current=""/></main>
 return <main className="page play-page">
 <div className="page-top"><div><h1>Play</h1><p>Play on Chess.com with your usual account, then come straight back to your review.</p></div></div>
 <section className="card play-now"><Swords size={34}/><div className="grow"><h2>{status.playing?'Game in progress':'Play a game'}</h2>
 <p>{status.playing?'Tempo will review it as soon as it ends.':installed?'Chess.com opens in this tab. When your game ends, press Analyse in Tempo.':'Chess.com opens in this tab. Finished games appear in Tempo automatically.'}</p></div>
 <a className="primary" href={status.game_url||chessUrl}>{status.playing?'Back to the game':'Play on Chess.com'}<ArrowRight size={17}/></a></section>
 {latest&&<button className="secondary full" onClick={()=>open(latest.id)}>Review last game · {result(latest)} vs {latest[opp(latest.side)]} · {fmtDate(latest.ts)}<ArrowRight size={15}/></button>}
 {installed?<p>First time here? Log in to Chess.com once. This window remembers it, and hides Chess.com’s adverts.</p>:<section className="card play-setup"><h3>Use the Tempo window</h3>
 <p>It has the Return to Tempo and Analyse in Tempo buttons built in and hides Chess.com’s adverts, with nothing to install. You log in to Chess.com there once.</p>
 {'build' in status?<><button className="primary" onClick={()=>api('window',{}).then(()=>toast('Opening the Tempo window')).catch(e=>toast(e.message))}>Open the Tempo window<ExternalLink size={16}/></button>
 <details><summary>Prefer this browser?</summary><ol><li>Open <b>edge://extensions</b> in Edge, or <b>chrome://extensions</b> in Chrome.</li><li>Turn on <b>Developer mode</b>.</li><li>Choose <b>Load unpacked</b> and select <code>{folder}</code> <button className="icon" aria-label="Copy folder path" title="Copy folder path" onClick={()=>navigator.clipboard.writeText(folder).then(()=>toast('Folder path copied'))}><Copy size={16}/></button></li><li>Refresh this page.</li></ol></details></>:<p>Close this window and open Tempo again from the Start menu.</p>}
 </section>}
 <small>Tempo never analyses a game that is still being played, and the coach is locked until it ends. Chess.com bans engine help during games.</small>
 </main>
}
