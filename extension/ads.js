// Hides adverts on Chess.com in Tempo's own window. ads.json stops the ad networks loading.
(()=>{
 if(!matchMedia('(display-mode: standalone)').matches)return
 const slots='.game-over-ad-sidecar-component,[class*="ad-sidecar"],[id^="div-gpt-ad"],[id^="google_ads"],iframe[src*="doubleclick.net"],iframe[src*="googlesyndication.com"],ins.adsbygoogle,[data-tempo-ad]'
 const style=document.createElement('style')
 style.textContent=slots+'{display:none!important}'
 const add=()=>{if(!style.isConnected)document.documentElement?.append(style)}
 add()
 // What an advert's box may never contain.
 const keep='wc-chess-board,chess-board,.board,canvas,input,textarea,video,.tempo-review'
 function sweep(){
  due=0;add()
  for(const link of document.querySelectorAll('a,button')){
   if(link.closest('[data-tempo-ad]')||!/^remove ads$/i.test(link.textContent.trim()))continue
   // Take the frame around the link too, but stop at anything with other words or controls in it.
   let box=link
   for(let up=box.parentElement;up&&up!==document.body&&up.offsetWidth<=420;up=up.parentElement){
    if(!/^(remove ads\s*)+$/i.test(up.textContent.trim())||up.querySelector(keep))break
    if([...up.querySelectorAll('a,button')].some(n=>!link.contains(n)&&!n.contains(link)&&!/^remove ads$/i.test(n.textContent.trim())))break
    box=up
   }
   box.setAttribute('data-tempo-ad','')
  }
 }
 let due=0
 new MutationObserver(()=>{due||=setTimeout(sweep,200)}).observe(document,{childList:true,subtree:true})
})()
