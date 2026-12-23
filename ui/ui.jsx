import React,{useState,useEffect} from 'react'
import {X, LoaderCircle, Trophy, Target, Sparkles, BookOpen, Check, Star, CircleCheck, Minus} from 'lucide-react'
export async function api(path,body){
 const r=await fetch('/api/'+path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Tempo':'local'},body:JSON.stringify(body)})
 if(!r.ok)throw Error((await r.json().catch(()=>({}))).detail||'The local server could not finish that request.')
 return await r.json()
}
export function useData(path,tick=0){
 const [state,set]=useState({})
 useEffect(()=>{let live=true
 api(path).then(data=>{if(live)set({data,path})}).catch(e=>{if(live)set({err:e.message,path})})
 return ()=>{live=false}},[path,tick])
 return state.path===path?state:{}
}
export const color=i=>i%2?'b':'w',opp=s=>s==='w'?'b':'w',sideName=s=>s==='b'?'Black':'White'
export const notation=(i,san)=>Math.floor(i/2+1)+(i%2?'...':'. ')+san
export const fmtDate=ts=>new Date(ts*1000).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
export const clock=s=>s==null?'—':(s>=3600?Math.floor(s/3600)+':':'')+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0')
export const tc=g=>{let [s,i]=g.tc.split('+');return isNaN(+s)?g.tc:(s%60===0?s/60:s+'s')+(i?' + '+i:' min')}
export const cp=n=>n==null?'—':Math.abs(n)>90000?(n<0?'−':'')+'M'+(100000-Math.abs(n)||''):(n>0?'+':'')+(n/100).toFixed(2)
export const chance=n=>100/(1+Math.exp(-.00368208*n))
export const pct=x=>x==null?'—':x+'%'
export const result=g=>g.resultForMe===1?'Win':g.resultForMe===0?'Loss':g.resultForMe===.5?'Draw':'Open'
export const gradeStyle={
 Brilliant:['#59d9cf','!!'],Great:['#72afff','!'],Tricky:['#c8a3ff','!?'],Best:['#93d99e',Star],Excellent:['#92c9a3',Check],Good:['#a8bcaf',CircleCheck],Book:['#c5ac8d',BookOpen],Inaccuracy:['#ffce60','?!'],Mistake:['#ff925d','?'],Miss:['#eb89c0',Minus],Blunder:['#ff6e6e','??'],Pending:['#93989f','·']
}
export function Badge({grade,size=18}){
 const [c,Icon]=gradeStyle[grade]||gradeStyle.Pending
 return <b className="badge" title={grade} style={{background:c,width:size,height:size,fontSize:size==='auto'?undefined:size*.58}}>{typeof Icon==='string'?Icon:<Icon size={size==='auto'?18:size*.67} strokeWidth={3} fill={grade==='Best'?'currentColor':'none'}/>}</b>
}
export function Loading({err,text='Reading your games…'}){return <div className="loading">{!err&&<LoaderCircle className="spin" size={22}/>}{err||text}</div>}
export function Modal({title,close,children}){
 const box=React.useRef(null)
 React.useLayoutEffect(()=>{
   const previous=document.activeElement
   const focus=box.current.querySelector('[data-initial-focus]')||box.current.querySelector('button')
   focus?.focus({preventScroll:true})
   return ()=>previous?.focus({preventScroll:true})
 },[])
 function key(e){
   e.stopPropagation()
   if(e.key==='Escape'){e.preventDefault();close()}
   if(e.key!=='Tab')return
   const items=[...box.current.querySelectorAll('button,a[href],select,input,textarea,summary,[tabindex]')]
     .filter(el=>el.tabIndex>=0&&!el.disabled&&el.getClientRects().length)
   const first=items[0],last=items.at(-1)
   if(e.shiftKey?e.target===first:e.target===last){
     e.preventDefault()
     ;(e.shiftKey?last:first)?.focus()
   }
 }
 return <div className="veil" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}>
 <div ref={box} onKeyDown={key} className="modal card" role="dialog" aria-modal="true" aria-label={title}>
 <div className="line"><h2>{title}</h2><button aria-label="Close" className="icon" onClick={close}><X/></button></div>{children}
 </div></div>
}
// Set once the server reports which account is active.
export const me={name:''}
export function Avatar({name,big=false}){
 const seed=Array.from(name).reduce((n,c)=>n+c.charCodeAt(),0)
 const self=name.toLowerCase()===me.name
 return <div className={'avatar '+(big?'big':'')} style={{'--tint':self?'#ffcb59':'hsl('+((seed*11+43)%360)+' 52% 72%)'}}>
 <svg width="100%" height="100%" viewBox="0 0 48 48"><path d="M0 35L35 0H48V13L13 48H0Z" fill="#fff" opacity=".19"/><path d="M0 20L20 0M26 48L48 26" stroke="#111" opacity=".1" strokeWidth="4"/></svg>
 <strong>{name.split(/[_ -]/).length>1?name.split(/[_ -]/).slice(0,2).map(x=>x[0]).join('').toUpperCase():name.slice(0,2).toUpperCase()}</strong></div>
}
export function Seg({options,active,onChange}){return <div className="seg">{options.map(([v,l])=><button key={v} aria-pressed={active===v} className={active===v?'on':''} onClick={()=>onChange(v)}>{l}</button>)}</div>}
export function Dot({side}){return <span title={sideName(side)} className={'side '+side}/>}
export function FilterKind({kind,set}){return <select aria-label="Time control" value={kind} onChange={e=>set(e.target.value)}><option value="">All speeds</option><option value="rapid">Rapid</option><option value="blitz">Blitz</option><option value="bullet">Bullet</option><option value="daily">Daily</option></select>}
export function Note({children}){return <div className="note"><Sparkles size={16}/><div>{children}</div></div>}
