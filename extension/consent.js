// Answers Chess.com's cookie box with "Reject All", so it is gone before it gets in the way.
(()=>{
 if(!matchMedia('(display-mode: standalone)').matches)return
 const style=document.createElement('style')
 style.textContent='#onetrust-banner-sdk{opacity:0!important;pointer-events:none!important}'
 const visible=e=>e.getClientRects().length>0
 let tries=0,due=0
 function look(){
  due=0
  const button=[...document.querySelectorAll('button,a,[role="button"]')].find(e=>/^reject all$/i.test(e.textContent.trim())&&visible(e))
  // Only the first box. Its settings panel has a Reject All of its own, which is the player's to press.
  const box=button&&[...document.querySelectorAll('button,a,[role="button"]')].some(e=>/^i accept$/i.test(e.textContent.trim())&&visible(e))
  if(!box)return
  if(++tries>8){style.remove();watch.disconnect();return}
  button.click()
  due=setTimeout(look,400) // Pressing can be too early for the page to notice.
 }
 const watch=new MutationObserver(()=>{due||=setTimeout(look,30)})
 const start=()=>{if(!document.documentElement)return;document.documentElement.append(style);watch.observe(document.documentElement,{childList:true,subtree:true});look()}
 start()
 // The box shows up soon after a page loads. Later on, leave the page alone.
 setTimeout(()=>{watch.disconnect();style.remove()},60000)
})()
