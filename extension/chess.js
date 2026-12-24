// A small Tempo button on chess.com. It reads the game ID from the address bar and
// looks for the Game Review button to stand in for. After "Log in with Chess.com" it also passes on the username. It never reads the board, and shows no analysis on this page.
(()=>{
 if(globalThis.tempoPlay)return // Already attached to this page.
 globalThis.tempoPlay=true
 const TEMPO='http://127.0.0.1:8771/'
 const host=document.createElement('div')
 host.id='tempo-play'
 host.style.cssText='position:fixed;right:18px;bottom:18px;z-index:2147483000'
 const root=host.attachShadow({mode:'open'})
 root.innerHTML=`<style>
 .box{display:flex;align-items:center;border-radius:10px;height:46px;color:#f4f4f3;background:linear-gradient(#45433f,#373532);box-shadow:inset 0 -3px 0 #24221f,inset 0 1px 0 #5a5752,0 5px 20px #0008;font-size:15px;font-weight:800;overflow:hidden;transition:filter .12s}
 .box:hover{filter:brightness(1.07)}
 button{all:unset;box-sizing:border-box;cursor:pointer;height:100%;padding:0 6px 3px 15px;display:flex;align-items:center;gap:.5em;white-space:nowrap}
 button:focus-visible{outline:2px solid #ffcb59;outline-offset:-3px}
 svg{width:1.35em;height:1.35em;flex-shrink:0}
 .ready{height:52px;font-size:18px;color:#2b1d04;background:linear-gradient(#ffd775,#f5b83d);box-shadow:inset 0 -4px 0 #c98a1c,inset 0 1px 0 #ffebb5,0 5px 20px #0008}
 .ready span{text-shadow:0 1px 0 #ffe9ae}.ready svg{filter:drop-shadow(0 1px 0 #ffe9ae)}.ready #main{padding:0 8px 4px 18px}
 .quiet #main{cursor:default;color:#a5a9b2;font-weight:500}
 #close{padding:0 15px 3px 9px;font-size:14px;opacity:.6}#close:hover{opacity:1}
 .tab{border-radius:10px 0 0 10px}.tab span,.tab #close{display:none}.tab #main{padding:0 9px 3px 11px}
 </style><div class="box"><button id="main"><svg viewBox="0 0 48 48"><path fill="currentColor" d="M9 43h31l-1-5H11zM9 29l6-1 10-9-1 6-11 10h24l-3-12-7-15-9-6 1 8L5 23z"/></svg><span role="status"></span></button><button id="close" aria-label="Move Tempo button to the side" title="Move to the side">✕</button></div>`
 const box=root.querySelector('.box'),label=root.querySelector('span'),main=root.querySelector('#main')
 let first,target=null,timer,state='',asked=false
 // The ✕ tucks the button into a small tab at the edge. It never disappears.
 let tucked=false
 try{tucked=sessionStorage.getItem('tempoTucked')==='1'}catch{}
 function tuck(next){tucked=next;try{sessionStorage.setItem('tempoTucked',next?'1':'0')}catch{};draw()}
 function draw(){
  box.className='box '+state+(tucked?' tab':'')
  host.style.right=tucked?'0':'18px'
  // Chess.com's own button lettering
  const sample=[...document.querySelectorAll('button')].find(n=>n.textContent.trim().length>3)
  box.style.fontFamily=getComputedStyle(sample||document.body||document.documentElement).fontFamily
  if(tucked){main.setAttribute('aria-label','Show Tempo button');main.title='Show Tempo button'}
  else{main.removeAttribute('aria-label');main.title=''}
  main.setAttribute('aria-disabled',String(!tucked&&target===null))
 }
 const gameId=()=>location.pathname.match(/^\/(?:[a-z]{2}(?:-[A-Z]{2})?\/)?game\/(?:live\/)?(\d{5,16})/)?.[1]||''
 // Tempo's button takes the place of Game Review, but only for a game Tempo has or is about to have.
 // Otherwise, or if Tempo is closed, Chess.com's own button stays.
 const swaps=new Map()
 let review=null,played='',ended='',waitFrom=0,go2=false,due=0
 function natives(){
  return [...document.querySelectorAll('button,a,[role="button"]')].filter(e=>/^(start )?game review$/i.test(e.textContent.replace(/\s+/g,' ').trim())&&!e.closest('nav')&&!e.parentElement?.closest('button,a,[role="button"]'))
 }
 function restore(el){const s=swaps.get(el);s.host.remove();el.style.removeProperty('display');if(s.display)el.style.display=s.display;swaps.delete(el)}
 function swap(){
  due=0
  const gid=gameId(),found=natives()
  if(found.length&&gid&&played===gid&&!review){
   if(ended!==gid){ended=gid;waitFrom=Date.now();tick(true)}
  }
  // Give up waiting after a while, so there is always a review button that works.
  const waiting=!review&&!!gid&&ended===gid&&Date.now()-waitFrom<45000
  for(const el of [...swaps.keys()])if(!el.isConnected||!(review||waiting))restore(el)
  if(!review&&!waiting){go2=false;return}
  for(const el of found){
   if(swaps.has(el)){const s=swaps.get(el);if(!s.host.isConnected)el.before(s.host);continue}
   // Take the exact size, spacing and lettering of the button it stands in for.
   const was=getComputedStyle(el),words=[...el.querySelectorAll('*')].reverse().find(n=>/game review/i.test(n.textContent))||el,type=getComputedStyle(words)
   const wide=el.offsetWidth,height=el.offsetHeight||48,slot=document.createElement('div')
   slot.className='tempo-review'
   slot.style.cssText=`display:block;box-sizing:border-box;max-width:100%;height:${height}px;width:${wide?wide+'px':'auto'};margin:${was.margin};flex:${was.flex};align-self:${was.alignSelf};order:${was.order};grid-area:${was.gridArea}`
   const inside=slot.attachShadow({mode:'open'})
   inside.innerHTML=`<style>
   button{all:unset;box-sizing:border-box;cursor:pointer;position:relative;overflow:hidden;width:100%;height:100%;padding:0 14px 3px;display:flex;align-items:center;justify-content:center;gap:.5em;border-radius:${was.borderRadius==='0px'?'10px':was.borderRadius};color:#2b1d04;white-space:nowrap;
    background:linear-gradient(#ffd775,#f5b83d);box-shadow:inset 0 -4px 0 #c98a1c,inset 0 1px 0 #ffebb5,0 2px 6px #0005;transition:filter .12s}
   span{font:inherit;text-shadow:0 1px 0 #ffe9ae}
   button:hover{filter:brightness(1.07)}
   button:active{padding:2px 14px 0;box-shadow:inset 0 2px 0 #c98a1c}
   button:focus-visible{outline:2px solid #fff;outline-offset:2px}
   svg{width:1.35em;height:1.35em;flex-shrink:0;filter:drop-shadow(0 1px 0 #ffe9ae)}
   button::after{content:'';position:absolute;inset:0 auto 0 -45%;width:35%;transform:skewX(-20deg);background:linear-gradient(90deg,#fff0,#fff9,#fff0);animation:shine 1s .35s ease-out 1 both;pointer-events:none}
   @keyframes shine{to{left:125%}}
   @media(prefers-reduced-motion:reduce){button::after{display:none}}
   </style><button>${root.querySelector('svg').outerHTML}<span role="status"></span></button>`
   Object.assign(inside.querySelector('button').style,{fontFamily:type.fontFamily,fontSize:type.fontSize,fontWeight:type.fontWeight,letterSpacing:type.letterSpacing})
   // Pressing early is fine. It opens as soon as the game arrives.
   inside.querySelector('button').onclick=e=>{e.preventDefault();e.stopPropagation();if(review)location.assign(review);else{go2=true;swap()}}
   swaps.set(el,{host:slot,display:el.style.display})
   el.before(slot);el.style.setProperty('display','none','important')
  }
  for(const {host:h} of swaps.values()){
   const s=h.shadowRoot.querySelector('span'),text=review?'Analyse in Tempo':go2?'Opening in Tempo…':'Analyse in Tempo'
   if(s.textContent!==text)s.textContent=text
  }
  if(review&&go2){go2=false;location.assign(review)}
 }
 const later=()=>{due||=setTimeout(swap,200)}
 new MutationObserver(later).observe(document.documentElement,{childList:true,subtree:true})
 function show(kind,text,go){
  // A finished game is worth coming back out for, once.
  if(kind==='ready'&&state!=='ready')tucked=false
  state=kind;target=go;draw()
  if(label.textContent!==text)label.textContent=text
  if(!host.isConnected)document.documentElement.append(host)
 }
 async function tick(over){
  if(document.hidden)return
  const gid=gameId()
  let s
  try{s=await chrome.runtime.sendMessage({gid,ended:over===true,user:asked&&document.documentElement.dataset.tempoUser||'',path:gid?location.pathname.match(/^.*?\/game\/(?:live\/)?\d+/)[0]:''})}
  catch{clearInterval(timer);host.remove();review=null;ended='';[...swaps.keys()].forEach(restore);return} // The extension was updated or removed.
  if(gid!==gameId())return
  if(!s){review=null;ended='';played='';swap();show('quiet','Start Tempo to analyse your games',null);return}
  // Tempo is waiting for a Chess.com login, so send the name and go back with it.
  if(s.login==='done'){location.assign(TEMPO+'?login=1');return}
  asked=s.login==='wait'
  first??=s.latest?.id||'none'
  const done=gid?s.game:s.latest&&s.latest.id!==first?s.latest:null
  if(s.playing&&gid)played=gid
  globalThis.tempoBusy=!!s.playing;globalThis.tempoDone=s.game?gid:''
  review=done?TEMPO+'#'+done.id:null
  swap()
  if(s.playing)show('','Return to Tempo',TEMPO)
  else if(done)show('ready',done.graded?'Analyse in Tempo':'Tempo is reviewing…',TEMPO+'#'+done.id)
  else show('','Return to Tempo',TEMPO)
 }
 main.onclick=()=>{if(tucked)tuck(false);else if(target)location.assign(target)}
 root.querySelector('#close').onclick=()=>tuck(true)
 document.addEventListener('visibilitychange',()=>tick())
 timer=setInterval(tick,2500);tick()
})()
