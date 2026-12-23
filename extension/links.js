// Tempo's window has no tabs, so Chess.com links meant for a new tab open right here.
// During a game they get a small window of their own, so the board is never left.
(()=>{
 if(!matchMedia('(display-mode: standalone)').matches)return
 addEventListener('click',e=>{
  const a=e.composedPath().find(n=>n instanceof HTMLAnchorElement&&n.href)
  if(!a||e.button||e.ctrlKey||e.shiftKey||e.metaKey||e.altKey||!/^_(blank|new)$/i.test(a.target))return
  const url=new URL(a.href)
  if(url.origin!==location.origin||a.hasAttribute('download'))return
  e.preventDefault();e.stopImmediatePropagation()
  const gid=location.pathname.match(/\/game\/(?:live\/)?(\d{5,16})/)?.[1]
  if(globalThis.tempoBusy||gid&&globalThis.tempoDone!==gid)chrome.runtime.sendMessage({open:url.href}).catch(()=>window.open(url.href))
  else location.assign(url.href)
 },true)
})()
