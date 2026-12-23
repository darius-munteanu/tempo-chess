// In Tempo's own window, Chess.com keeps Tempo's name and icon in the title bar.
// Ordinary browser tabs are left alone.
(()=>{
 if(!matchMedia('(display-mode: standalone)').matches)return
 const TITLE='Playing on Chess.com · Tempo Chess',ICON=chrome.runtime.getURL('icon.svg')
 let mine
 function apply(){
  if(!document.head)return
  if(document.title!==TITLE)document.title=TITLE
  for(const l of document.querySelectorAll('link[rel~="icon"]'))if(l!==mine)l.remove()
  if(!mine){mine=document.createElement('link');mine.rel='icon';mine.type='image/svg+xml';mine.href=ICON}
  if(!mine.isConnected)document.head.append(mine)
 }
 // Chess.com changes its title as games start and moves are played.
 let head
 const watch=new MutationObserver(apply)
 const start=new MutationObserver(()=>{
  if(!document.head||head===document.head)return
  head=document.head;watch.disconnect();watch.observe(head,{childList:true,subtree:true,characterData:true});apply()
 })
 start.observe(document,{childList:true,subtree:false})
 const root=()=>{if(document.documentElement){start.observe(document.documentElement,{childList:true});return true}}
 if(!root())document.addEventListener('readystatechange',root,{once:true})
 document.addEventListener('DOMContentLoaded',()=>{if(document.head&&head!==document.head){head=document.head;watch.observe(head,{childList:true,subtree:true,characterData:true})}apply()})
})()
