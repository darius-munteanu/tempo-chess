// Only Tempo's own saved settings, from Tempo's own address.
const data=Object.fromEntries(Object.entries(localStorage).filter(([k])=>/^(run:|tempo|drillEval$)/.test(k)))
fetch('/api/handoff',{method:'POST',headers:{'Content-Type':'application/json','X-Tempo':'local'},body:JSON.stringify({data})}).finally(()=>{
 window.close()
 setTimeout(()=>{document.querySelector('p').textContent='Done. You can close this window.'},400)
})
