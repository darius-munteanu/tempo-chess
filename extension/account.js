// Chess.com keeps the signed-in player on the page. Note the name, so chess.js can pass it to Tempo when asked.
(()=>{
 const look=()=>{
  const user=window.context?.user
  if(!user?.id||user.isGuest||typeof user.username!=='string')return
  document.documentElement.dataset.tempoUser=user.username
  clearInterval(timer)
 }
 const timer=setInterval(look,500)
 look()
})()
