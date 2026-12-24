import React,{useState} from 'react'
import {ArrowRight} from 'lucide-react'
import {Modal} from './ui'

const KEY='tempoTour'
export const planTour=()=>localStorage.setItem(KEY,'1')
export const tourDue=()=>localStorage.getItem(KEY)==='1'
const steps=[
 {title:'Hey, welcome to Tempo'},
 {title:'Play a live game',image:'play',alt:'A finished Chess.com game with an Analyse in Tempo button',text:<>Until then, hit <b>Play</b> to play a live game on Chess.com and use Tempo’s free analysis instantly.</>},
 {title:'Study openings',image:'openings',alt:'The Openings page with a board, the main idea and the next moves',text:<>Pick one in <b>Openings</b>, learn the idea behind it, then train the moves.</>},
 {title:'Practise old games',image:'practise',alt:'A position from an old game asking what you would play',text:<>Go back to your own positions in <b>Practice</b> and find the move you missed.</>}
]
export function Tour({status,go,done}){
 const [n,step]=useState(0),s=steps[n],last=n===steps.length-1
 function end(page){localStorage.removeItem(KEY);done();if(page)go(page)}
 const arrows=e=>{if(e.key==='ArrowRight'&&!last)step(n+1);if(e.key==='ArrowLeft'&&n)step(n-1)}
 return <Modal title={s.title} close={()=>end()}><div className="tour" onKeyDownCapture={arrows}>
 <div className="tour-step" key={n} aria-live="polite">
 {s.image?<img className="tour-image" src={'/tour/'+s.image+'.webp'} alt={s.alt} width="1040" height="585"/>
 :<div className="tour-hero"><img src="/chess-icon.svg" alt="" width="104" height="104"/>{status.user&&<span><i/>{status.total?status.total+' games · '+status.reviewed+' reviewed':'Finding your games…'}</span>}</div>}
 <p>{s.text||(status.user?'The all-in-one chess app. Your games are downloading in the background and should start to appear shortly.':'The all-in-one chess app. Add your own games any time from Games.')}</p></div>
 <div className="tour-foot"><button className="link" onClick={()=>end()}>{last?'Look around':'Skip'}</button>
 <div className="tour-dots">{steps.map((x,i)=><button key={i} aria-label={x.title} aria-current={i===n?'step':undefined} onClick={()=>step(i)}/>)}</div>
 <button className="primary" data-initial-focus onClick={()=>last?end('play'):step(n+1)}>{last?'Play a game':'Next'}<ArrowRight size={16}/></button></div>
 </div></Modal>
}
