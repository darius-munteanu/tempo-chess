import React,{createContext,useContext,useEffect,useMemo,useRef,useState} from 'react'
import {Chess} from 'chess.js'
import {ChevronLeft,ChevronRight,Eye,X} from 'lucide-react'
import {playFrames,green,gold} from './strategy'

// A preview never changes the position being studied. Only the full board
// consumes it, so archive thumbnails stay put and a drill cannot score a click.
const Preview=createContext(null)
export function useBoardPreview(){
 return useContext(Preview)
}
function position(fen,frames,n,square){
 const move=frames[n-1],at=move?.after||fen
 const arrows=[],marks=[]
 if(move){
   arrows.push([move.lan,move.color==='w'?green:gold])
   if(square&&square!==move.to&&new Chess(at).attackers(square,move.color).includes(move.to))
     arrows.push([move.to+square,gold,true])
 }
 if(square)marks.push([square,gold])
 const name=move?move.before.split(' ')[5]+(move.color==='w'?'. ':'...')+move.san:'Start'
 return {fen:at,root:fen,frames,n,square,last:move?.lan,diagram:{arrows,marks},
   title:square?'Highlight '+square+(move?' after '+name:''):name}
}
function same(a,b){
 return !!a&&!!b&&a.fen===b.fen&&a.last===b.last&&a.square===b.square
}
export function PreviewScope({children}){
 const [pin,fix]=useState(null),[ghost,hover]=useState(null)
 const source=useRef(),returnY=useRef(null)
 function close(restore=false){
   fix(null);hover(null)
   if(restore&&source.current?.isConnected){
     source.current.focus({preventScroll:true})
     if(returnY.current!==null)window.scrollTo(0,returnY.current)
   }
   returnY.current=null
 }
 function choose(next,element){
   if(same(pin,next)){close();return}
   source.current=element
   fix(next);hover(null)
   const board=document.querySelector('.board:not(.mini)')
   if(board&&board.getBoundingClientRect().top<0){
     returnY.current??=window.scrollY
     board.scrollIntoView({block:'center'})
   }
 }
 function step(delta){
   const n=pin.n+delta
   if(n<0||n>pin.frames.length)return
   fix(position(pin.root,pin.frames,n))
 }
 useEffect(()=>{
   if(!pin&&!ghost)return
   const outside=e=>{
     if(!e.target.closest('[data-notation],.notation-bar,.board[data-explore]'))close()
   }
   const key=e=>{
     if(e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,[role=dialog]'))return
     if(e.key==='Escape')close(!!pin)
     else if(pin&&['ArrowLeft','ArrowRight'].includes(e.key))step(e.key==='ArrowRight'?1:-1)
     else return
     e.preventDefault();e.stopImmediatePropagation()
   }
   window.addEventListener('click',outside,true)
   window.addEventListener('keydown',key,true)
   return()=>{window.removeEventListener('click',outside,true);window.removeEventListener('keydown',key,true)}
 },[pin,ghost])
 return <Preview.Provider value={{current:pin||ghost,pin,choose,hover,close}}>
 {children}
 {pin&&<div className="notation-bar" role="group" aria-label="Board preview">
 <Eye size={16}/><b aria-live="polite">{pin.title}</b>
 {!!pin.frames.length&&<><button aria-label="Previous preview move" disabled={!pin.n} onClick={()=>step(-1)}><ChevronLeft size={18}/></button>
 <button aria-label="Next preview move" disabled={pin.n===pin.frames.length} onClick={()=>step(1)}><ChevronRight size={18}/></button></>}
 <button aria-label="Close preview" title="Return to position (Esc)" onClick={()=>close(true)}><X size={18}/></button>
 </div>}
 </Preview.Provider>
}
function Word({frame,children,className='inline-move'}){
 const ctx=useContext(Preview)
 if(!ctx||!frame)return children
 const selected=same(ctx.pin,frame)
 return <button type="button" data-notation="" className={className+(selected?' hot':'')} title={'Preview · '+frame.title}
  aria-pressed={selected} onPointerEnter={e=>{if(!ctx.pin&&e.pointerType==='mouse')ctx.hover(frame)}}
  onPointerLeave={()=>ctx.hover(null)} onFocus={e=>{if(!ctx.pin&&e.currentTarget.matches(':focus-visible'))ctx.hover(frame)}}
  onBlur={()=>ctx.hover(null)} onClick={e=>ctx.choose(frame,e.currentTarget)}>{children}</button>
}
function useLine(fen,moves){
 const key=moves?.join(' ')||''
 return useMemo(()=>fen&&key?playFrames(fen,key.split(' ')):[],[fen,key])
}
// Structured notation uses the exact ply, including recaptures and repeated moves.
export function InlineLine({fen,moves,start=0,count,numbered=false,children,className}){
 const frames=useLine(fen,moves)
 return frames.slice(start,count==null?undefined:start+count).map((m,i)=><React.Fragment key={i}>
 {i>0?' ':null}<Word frame={position(fen,frames,start+i+1)} className={className}>{children||((numbered&&(m.color==='w'||!i)?m.before.split(' ')[5]+(m.color==='w'?'. ':'...'):'')+m.san)}</Word>
 </React.Fragment>)
}

const notation=/\b(?:O-O(?:-O)?|0-0(?:-0)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?(?!\w)/g
const plain=s=>s.replace(/[+#]$/,'').replaceAll('0','O')
const locations=/(?:\b(?:on|at|from|to|through|off|behind|along|square|pins|guards|targets|controls|covers|attacks|defends|pressures|protects|pressure|support|contest|towards|around|via|over|between|reach|and|or)|[–→-])\s*$/i
function parse(text,fen,frames,anchor){
 const parts=[]
 let n=Math.min(anchor,frames.length),sequence=frames,cursor=0
 for(const match of text.matchAll(notation)){
   const word=match[0],gap=text.slice(cursor,match.index)
   if(gap)parts.push(gap)
   cursor=match.index+word.length
   const bare=/^[a-h][1-8]$/.test(word)
   const square=bare&&(locations.test(gap)||/^\s*(?:[–-]|pawn\b|knight\b|bishop\b|rook\b|king\b|queen\b)/i.test(text.slice(cursor)))
   const san=plain(word)
   let frame
   if(!square){
     const matches=m=>m&&plain(m.san)===san
     // A move already in the supplied variation wins over a plausible
     // alternative, particularly when the same pawn push is legal earlier.
     let i=matches(sequence[n])?n:-1
     if(i<0){i=frames.findIndex(matches);sequence=frames}
     if(i>=0){
       n=i+1
       frame=position(fen,sequence,n)
     }else{
       // Commentary can mention a legal sideline outside the engine line.
       for(const offset of new Set([n,Math.min(anchor,frames.length),0])){
         const start=sequence[offset-1]?.after||fen
         const extra=playFrames(start,[word])[0]
         if(!matches(extra))continue
         sequence=[...sequence.slice(0,offset),extra]
         n=offset+1
         frame=position(fen,sequence,n)
         break
       }
     }
   }
   if(!frame){
     // A future plan need not be legal yet. Highlight only its destination.
     const sq=word.match(/[a-h][1-8](?=[=+#]|$)/)?.[0]
     if(sq)frame=position(fen,sequence,n,sq)
     else if(san.startsWith('O-O')){
       const side=(sequence[n-1]?.after||fen).split(' ')[1]
       frame=position(fen,sequence,n,(san==='O-O'?'g':'c')+(side==='w'?'1':'8'))
     }
   }
   parts.push(<Word key={match.index} frame={frame}>{word}</Word>)
 }
 parts.push(text.slice(cursor))
 return parts
}
export function AnalysisText({text,fen,moves,anchor=0}){
 const frames=useLine(fen,moves)
 return useMemo(()=>text&&fen?parse(text,fen,frames,anchor):text,[text,fen,frames,anchor])
}
