// Chess.com keeps the signed-in player on the page. Note the name, so chess.js can pass it to Tempo when asked.
(()=>{
 const look=()=>{
  const user=window.context?.user
  if(!user)return
  if(!user.id||user.isGuest||typeof user.username!=='string'){document.documentElement.dataset.tempoGuest='1';return}
  document.documentElement.dataset.tempoUser=user.username
  clearInterval(timer)
 }
 const timer=setInterval(look,60)
 // Signing in loads a new page, so there is no need to keep looking.
 setTimeout(()=>clearInterval(timer),20000)
 look()
})()
