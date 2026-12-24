import React,{useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Chess} from 'chess.js'
import {ArrowRight,MousePointer2,Trophy} from 'lucide-react'
import {Modal,Badge,api} from './ui'
import {Position} from './board'

const KEY='tempoTour'
export const planTour=()=>localStorage.setItem(KEY,'1')
export const tourDue=()=>localStorage.getItem(KEY)==='1'

// Legal's Mate, a short game with a famous queen sacrifice.
const game=new Chess()
const demo=[{fen:game.fen()},...'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'.split(' ').map(san=>{const m=game.move(san);return {fen:game.fen(),last:m.from+m.to,san}})]
const KEYMOVE=9

const find=target=>typeof target==='function'?target():document.querySelector(target)
const byText=(box,text)=>()=>[...document.querySelectorAll(box+' button,'+box+' a')].find(e=>text.test(e.textContent.trim())&&!e.disabled&&e.getClientRects().length)
class Stopped extends Error{}

/** Follows an element with a ring, dimming the rest of the page. */
function Ring({target}){
 const ref=useRef()
 useLayoutEffect(()=>{
  let frame
  const follow=()=>{
   const e=target&&find(target),r=e?.getBoundingClientRect(),s=ref.current.style
   s.opacity=r?.width?1:0
   if(r?.width){s.left=r.left-8+'px';s.top=r.top-6+'px';s.width=r.width+16+'px';s.height=r.height+12+'px'}
   frame=requestAnimationFrame(follow)
  }
  follow()
  return()=>cancelAnimationFrame(frame)
 },[target])
 return <div className="tour-ring" ref={ref}/>
}
function Stage({n,review,over}){
 const at=demo[n],key=review&&n===KEYMOVE
 return <section className="tour-stage card" aria-label="Demo game">
 <div className="tour-board"><Position fen={at.fen} last={at.last} grade={key?'Brilliant':null} showCoords={false}/>
 {over&&<div className="tour-win"><Trophy size={26}/><h3>You won!</h3><p>by checkmate</p><button className="primary full" tabIndex={-1}>Analyse in Tempo</button></div>}</div>
 <div className="tour-side"><span className="eyebrow">{review?'Game review':'Your game'}</span>
 {key?<><h2><Badge grade="Brilliant" size={24}/> 5. Nxe5</h2><p>You let Black take your queen, because it walks into checkmate.</p></>
 :<ol>{demo.slice(1,n+1).map((m,i)=><li key={i} className={i===n-1?'now':''}>{i%2?'':(i/2+1)+'. '}{m.san}</li>)}</ol>}</div>
 </section>
}
export function Tour({status,go,done}){
 const [n,step]=useState(0),[ring,point]=useState(null),[stage,show]=useState(null),[turn,yours]=useState('')
 const ghost=useRef(),latest=useRef({go,status}),next=useRef()
 latest.current={go,status}
 function end(page){localStorage.removeItem(KEY);done();if(page)go(page)}
 useEffect(()=>{
  let live=true
  const wait=ms=>new Promise((ok,no)=>setTimeout(()=>live?ok():no(new Stopped()),ms))
  async function until(target,ms=6000){
   for(let t=0;t<ms;t+=100){const e=find(target);if(e?.getClientRects().length)return e;await wait(100)}
   return null
  }
  /** The pointer glides to something real in the app and presses it. */
  async function press(target){
   const e=await until(target)
   if(!e)return false
   e.scrollIntoView({block:'nearest'})
   const r=e.getBoundingClientRect(),s=ghost.current.style
   s.opacity=1;s.transform=`translate(${r.left+Math.min(r.width*.6,r.width-12)}px,${r.top+r.height*.6}px)`
   await wait(750);ghost.current.classList.add('press');await wait(220);ghost.current.classList.remove('press')
   find(target)?.click();return true
  }
  const nav=name=>()=>document.querySelector('header nav button[title="'+name+'"]')
  async function play(){
   point(()=>nav('Play'));await wait(500);await press(nav('Play'));await wait(700)
   for(let i=0;i<demo.length;i++){show({n:i});await wait(i?430:600)}
   show({n:demo.length-1,over:true});await wait(900)
   await press(byText('.tour-win',/Analyse/));ghost.current.style.opacity=0
   for(let i=KEYMOVE-3;i<=KEYMOVE;i++){show({n:i,review:true});await wait(420)}
  }
  async function openings(){
   point(()=>nav('Openings'));await wait(400);await press(nav('Openings'))
   await until('.rep-sidebar');point(()=>'.rep-grid');await wait(700)
   for(let i=0;i<3;i++){if(!await press('.rep-scroll .branch-row:not(.branch-label)>button'))break;await wait(1000)}
   point(()=>byText('.rep-actions',/Train opening/));ghost.current.style.opacity=0
  }
  async function practise(){
   // The newest game that is ready, or the puzzle library until there is one.
   const games=latest.current.status.reviewed?await api('games').catch(()=>[]):[]
   const g=games.find(g=>g.acc!=null&&g.kind!=='pgn')
   if(!live)return
   if(g){latest.current.go('review',{review:{gid:g.id}});await until('.review-start')}
   const ready=g&&await until(byText('.review-start',/key move|training/i),2500)
   if(ready){point(()=>'.review-start');await wait(900);await press(byText('.review-start',/key move|training/i))}
   else{latest.current.go('patterns');await until('.pattern-page');await wait(500);await press(byText('.pattern-page',/^Start \d+ puzzles/))}
   ghost.current.style.opacity=0
   if(await until('.drill:not(.review-start) .board')){point(null);yours(ready?'game':'puzzle')}
  }
  show(null);point(null);yours('');if(ghost.current)ghost.current.style.opacity=0
  next.current?.focus({preventScroll:true})
  Promise.resolve([null,play,openings,practise][n]?.()).catch(e=>{if(!(e instanceof Stopped))console.error(e)})
  const key=e=>{if(e.key==='Escape')end()}
  addEventListener('keydown',key)
  return()=>{live=false;removeEventListener('keydown',key)}
 },[n])
 const steps=[
  {title:'Hey, welcome to Tempo'},
  {title:'Play a live game',text:<>Until then, hit <b>Play</b> to play a live game on Chess.com and use Tempo’s free analysis instantly.</>},
  {title:'Study openings',text:<>Pick one in <b>Openings</b>, follow the ideas move by move, then train it.</>},
  turn?{title:'Your turn',text:turn==='game'?<>This is from your own game. Find the move you missed.</>:<>Find the best move. Your own games show up here once they’re reviewed.</>}
  :{title:'Practise old games',text:<>Go back to your own positions and find the move you missed.</>}
 ]
 const s=steps[n],last=n===steps.length-1
 const foot=<div className="tour-foot"><button className="link" onClick={()=>end()}>{last?'Finish':'Skip'}</button>
 <div className="tour-dots">{steps.map((x,i)=><button key={i} aria-label={'Step '+(i+1)} aria-current={i===n?'step':undefined} onClick={()=>step(i)}/>)}</div>
 <button className="primary" ref={next} data-initial-focus onClick={()=>last?end('play'):step(n+1)}>{last?'Play a game':n?'Next':'Show me around'}<ArrowRight size={16}/></button></div>
 if(!n)return <Modal title={s.title} close={()=>end()}><div className="tour">
 <div className="tour-hero"><img src="/chess-icon.svg" alt="" width="104" height="104"/>{status.user&&<span><i/>{status.total?status.total+' games · '+status.reviewed+' reviewed':'Finding your games…'}</span>}</div>
 <p>{status.user?'The all-in-one chess app. Your games are downloading in the background and should start to appear shortly.':'The all-in-one chess app. Add your own games any time from Games.'}</p>{foot}</div></Modal>
 return <>{stage?<div className="tour-shade"/>:<Ring target={ring}/>}{stage&&<Stage {...stage}/>}
 <aside className={"tour tour-card card"+(stage||n===1?"":" aside")} role="region" aria-label="Tour"><div className="tour-step" key={s.title} aria-live="polite"><h3>{s.title}</h3><p>{s.text}</p></div>{foot}</aside>
 <div className="tour-ghost" ref={ghost} aria-hidden="true"><MousePointer2 size={26}/></div></>
}
