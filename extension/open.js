// Some Chess.com buttons open a new tab from code. Turn those into links, which links.js handles.
// Anything with its own window settings, and every sign-in or payment page, is left alone.
(()=>{
 if(!matchMedia('(display-mode: standalone)').matches)return
 const open=window.open
 window.open=function(url,target,features){
  try{
   const to=new URL(url,location.href)
   if(url&&!features&&(!target||target==='_blank')&&to.origin===location.origin&&!/login|auth|register|member(ship)?\/?$|pay|checkout/i.test(to.pathname)){
    const a=document.createElement('a');a.href=to.href;a.target='_blank'
    document.documentElement.append(a);a.click();a.remove()
    return null
   }
  }catch{}
  return open.apply(this,arguments)
 }
})()
