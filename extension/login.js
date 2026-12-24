// After "Log in with Chess.com", go back to Tempo as soon as Chess.com knows who signed in.
// A cover hides the page in between, unless it is a page the player still has to use.
(async()=>{
 const TEMPO='http://127.0.0.1:8771/',root=()=>document.documentElement
 const ask=user=>chrome.runtime.sendMessage({signIn:true,user}).catch(()=>null)
 if((await ask(''))?.login!=='wait')return
 const cover=document.createElement('div')
 cover.style.cssText='position:fixed;inset:0;z-index:2147483647'
 cover.attachShadow({mode:'open'}).innerHTML=`<style>div{position:absolute;inset:0;background:#111214;color:#e3e4e7;font:600 17px Inter,Segoe UI,sans-serif;display:grid;place-content:center;justify-items:center;gap:22px}img{width:88px}
 i{width:150px;height:3px;border-radius:3px;background:#2b2e34;overflow:hidden}i::after{content:'';display:block;width:40%;height:100%;background:#ffcb59;animation:run 1.1s ease-in-out infinite}@keyframes run{from{transform:translateX(-100%)}to{transform:translateX(250%)}}</style>
 <div role="status"><img alt="" src="${chrome.runtime.getURL('icon.svg')}"><i></i>Signed in. Opening Tempo…</div>`
 let sent=false
 async function look(){
  const {tempoUser:user,tempoGuest:guest}=root().dataset
  if(guest)cover.remove()
  if(!user||sent)return
  sent=true;watch.disconnect()
  if(!cover.isConnected)root().append(cover)
  if((await ask(user))?.login==='done')location.replace(TEMPO+'?login=1')
  else cover.remove()
 }
 const watch=new MutationObserver(look)
 watch.observe(root(),{attributes:true})
 // Chess.com sends signed-in players to one of these.
 if(/^\/(?:home|play|today)?(?:\/|$)/.test(location.pathname)){
  root().append(cover)
  setTimeout(()=>{if(!sent)cover.remove()},6000)
 }
 look()
})()
