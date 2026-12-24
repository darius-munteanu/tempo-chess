// Talks to Tempo on this PC and nowhere else. It sends the open game's ID and address,
// and the player's username when they chose to log in with Chess.com.
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message.open){
  if(message.open.startsWith('https://www.chess.com/'))chrome.windows.create({url:message.open,type:'popup',width:1100,height:850})
  return
 }
 fetch('http://127.0.0.1:8771/api/play',{method:'POST',headers:{'Content-Type':'application/json','X-Tempo':'local'},body:JSON.stringify({gid:message.gid||'',path:message.path||'',ended:message.ended===true,user:message.user||'',signIn:message.signIn===true})})
  .then(r=>r.ok?r.json():null).then(reply,()=>reply(null))
 return true
})

// At launch a page can open just before this extension is ready. Attach to it now.
async function attach(){
 for(const [url,file] of [['http://127.0.0.1:8771/*','tempo.js'],['https://www.chess.com/*','chess.js']])
  for(const tab of await chrome.tabs.query({url}))
   chrome.scripting.executeScript({target:{tabId:tab.id},files:[file]}).catch(()=>{})
}
chrome.runtime.onStartup.addListener(attach)
chrome.runtime.onInstalled.addListener(attach)
