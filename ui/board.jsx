import React,{useState,useEffect,useId,useMemo,useRef} from 'react'
import {useShownPosition} from './talk'
import {useBoardPreview} from './preview'
import {Chess} from 'chess.js'
import {ChevronLeft,ChevronRight,ChevronsLeft,ChevronsRight,FlipVertical2,Bookmark,Copy,Clock3,Play,Pause,RotateCcw,Check,Flag,ChevronFirst,ChevronLast} from 'lucide-react'
import {cp,clock,Avatar,chance,Badge,opp,Dot,gradeStyle} from './ui'
const symbols='abcdefgh'
const pieceNames={p:'pawn',b:'bishop',n:'knight',r:'rook',q:'queen',k:'king'}
export function Board(props){
 const ctx=useBoardPreview(),preview=ctx?.current,id=useId()
 useShownPosition(id,props.fen,props.flip,props.quiz,props.mini,props.before)
 if(!preview||props.mini)return <Position {...props}/>
 // A pinned preview can be continued on the board once exploring is allowed.
 const branch=props.explore&&ctx.pin?u=>{
   props.explore(u,{root:preview.root,moves:preview.frames.slice(0,preview.n).map(f=>f.lan)})
   ctx.close()
 }:null
 return <Position explore={branch} onMove={branch} fen={preview.fen} last={preview.last} diagram={preview.diagram} flip={props.flip} showCoords={props.showCoords}/>
}
export function Position({fen,flip=false,last,grade,arrow,hint,onMove,mini=false,showCoords=true,diagram,explore}){
 const b=useMemo(()=>new Chess(fen),[fen])
 const [selected,pick]=useState(null),[drag,setDrag]=useState(null),[promo,setPromo]=useState(null)
 const root=useRef(), start=useRef()
 const [cursor,focusSquare]=useState(null)
 const keyboard=!!onMove&&!mini&&!promo
 const focusAt=cursor||(b.turn()==='w'?'e2':'e7')
 useEffect(()=>{pick(null);setDrag(null);setPromo(null)},[fen,flip])
 const squares=Array.from({length:64},(_,n)=>{const j=flip?63-n:n;return symbols[j%8]+(8-Math.floor(j/8))})
 const valid=selected?b.moves({square:selected,verbose:true}):[]
 const point=s=>{let i=squares.indexOf(s);return [i%8*100+50,Math.floor(i/8)*100+50]}
 const square=e=>{
  let box=root.current.getBoundingClientRect(),x=Math.floor((e.clientX-box.left)/box.width*8),y=Math.floor((e.clientY-box.top)/box.height*8)
  return x<0||x>=8||y<0||y>=8?null:squares[y*8+x]
 }
 function play(from,to){
   if(!from||!to||!onMove)return false
   const m=b.moves({square:from,verbose:true}).find(m=>m.to===to)
   if(!m)return false
   if(m.promotion)setPromo(from+to)
   else onMove(from+to)
   pick(null);return true
 }
 function key(e){
   if(e.ctrlKey||e.altKey||e.metaKey)return
   const sq=e.currentTarget.dataset.square,j=squares.indexOf(sq)
   const step={ArrowLeft:j%8?-1:0,ArrowRight:j%8<7?1:0,ArrowUp:j>=8?-8:0,ArrowDown:j<56?8:0}[e.key]
   if(step!=null){
     e.preventDefault();e.stopPropagation()
     const to=squares[j+step]
     focusSquare(to)
     root.current.querySelector('[data-square="'+to+'"]').focus({preventScroll:true})
   }else if(e.key==='Enter'||e.key===' '){
     e.preventDefault();e.stopPropagation()
     if(!play(selected,sq))pick(sq!==selected&&b.get(sq)?.color===b.turn()?sq:null)
   }else if(e.key==='Escape'&&selected){
     e.preventDefault();e.stopPropagation();pick(null)
   }
 }
 function down(e){
  if(!onMove||promo||e.button!==0)return
  let s=square(e);if(!s)return
  e.preventDefault()
  if(selected&&play(selected,s))return
  const own=b.get(s)?.color===b.turn()
  start.current=own?{s,x:e.clientX,y:e.clientY,prev:selected}:null
  pick(own?s:null)
  if(own)root.current.setPointerCapture(e.pointerId)
 }
 function move(e){
  const p=start.current
  if(!p||!onMove||!e.buttons)return
  if(Math.hypot(p.x-e.clientX,p.y-e.clientY)>4)setDrag({s:p.s,x:e.clientX,y:e.clientY})
 }
 function up(e){
  const p=start.current;start.current=null;setDrag(null)
  if(!p)return
  const s=square(e)
  if(s!==p.s)play(p.s,s)
  else if(p.prev===s)pick(null)
 }
 let arrowSvg
 if(arrow){
   let [x,y]=point(arrow.slice(0,2)),[u,v]=point(arrow.slice(2,4))
   let length=Math.hypot(u-x,v-y)
   arrowSvg=<svg viewBox="0 0 800 800" className="arrow"><g transform={'translate('+x+' '+y+') rotate('+Math.atan2(v-y,u-x)*180/Math.PI+')'}><path fill="#5ede99" stroke="#126647" strokeWidth="2" opacity=".89" d={'M 0 -10 H '+(length-40)+' v -15 L '+(length-3)+' 0 L '+(length-40)+' 25 v -15 H 0 Z'}/></g></svg>
 }
 return <div className={'board'+(mini?' mini':'')+(onMove?' interactive':'')} role={keyboard?'group':undefined} aria-label={keyboard?((b.turn()==='w'?'White':'Black')+' to move. Use arrow keys to move between squares and Enter to pick a piece or play a move.'):undefined} data-explore={explore?'':undefined} ref={root} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{start.current=null;setDrag(null)}}>
 {squares.map((sq,j)=>{
  const p=b.get(sq),dest=last?.slice(2,4)===sq
  const cls=[(j%8+Math.floor(j/8))%2?'dark':'light',last?.slice(0,2)===sq||dest?'last':'',sq===selected||sq===hint?'pick':'',valid.some(m=>m.to===sq)?p?'take':'legal':'',p?.type==='k'&&p.color===b.turn()&&b.inCheck()?'checked':''].join(' ')
  const label=keyboard?[sq,p?(p.color==='w'?'White ':'Black ')+pieceNames[p.type]:'empty',valid.some(m=>m.to===sq)?'legal destination':''].filter(Boolean).join(', '):undefined
  return <div className={cls} key={sq} data-square={sq} role={keyboard?'button':undefined} aria-label={label} aria-pressed={keyboard?sq===selected:undefined} tabIndex={keyboard?(sq===focusAt?0:-1):undefined} onKeyDown={keyboard?key:undefined}>
   {!mini&&showCoords&&j%8===0&&<small>{sq[1]}</small>}
   {!mini&&showCoords&&j>=56&&<small className="file">{sq[0]}</small>}
   {p&&<img draggable="false" alt={p.color+p.type} className={drag?.s===sq?'ghost':''} src={'/pieces/'+p.color+p.type.toUpperCase()+'.svg'}/>}
   {!mini&&dest&&grade&&grade!=='Pending'&&<span className={'grade-pin '+(j%8===7?'edge':'')}><Badge grade={grade} size={'auto'}/></span>}
  </div>})}
 {arrowSvg}
 {diagram&&!selected&&<svg className="arrow strategy-ink" viewBox="0 0 800 800" aria-hidden="true">
 {(diagram.marks||[]).map(([sq,c],i)=>{
    const [x,y]=point(sq)
    return <g key={'s'+i} data-mark={sq}><rect x={x-46} y={y-46} width="92" height="92" rx="11" fill={c} fillOpacity=".14" stroke="#152124" strokeOpacity=".52" strokeWidth="8"/><rect x={x-46} y={y-46} width="92" height="92" rx="11" fill="none" stroke={c} strokeWidth="5"/></g>
 })}
 {(diagram.arrows||[]).map(([u,c,dash],i)=>{
   const [x,y]=point(u.slice(0,2)),[a,b]=point(u.slice(2,4))
   const L=Math.hypot(a-x,b-y)
   if(L<80)return null
   return <g key={'a'+i} data-path={u} transform={'translate('+x+' '+y+') rotate('+Math.atan2(b-y,a-x)*180/Math.PI+')'} opacity=".95">
     <path d={'M 21 0 H '+(L-35)} strokeWidth="16" stroke="#142028" strokeOpacity=".55" strokeDasharray={dash?'14 9':undefined}/>
     <path d={'M 21 0 H '+(L-35)} strokeWidth="11" stroke={c} strokeDasharray={dash?'14 9':undefined}/>
     <path d={'M '+(L-42)+' -19 L '+(L-9)+' 0 L '+(L-42)+' 19 Z'} fill={c} stroke="#132229" strokeOpacity=".55" strokeWidth="2"/>
   </g>
 })}
 </svg>}
 {drag&&b.get(drag.s)&&<img className="drag" draggable={false} style={{left:drag.x,top:drag.y,width:root.current?.clientWidth/8}} src={'/pieces/'+b.turn()+b.get(drag.s).type.toUpperCase()+'.svg'}/>}
 {promo&&<div className="promotion">{['q','r','b','n'].map(t=><button key={t} autoFocus={t==='q'} aria-label={'Promote to '+pieceNames[t]} onClick={()=>{onMove(promo+t);setPromo(null)}}><img src={'/pieces/'+b.turn()+t.toUpperCase()+'.svg'}/></button>)}<button onClick={()=>setPromo(null)}>Cancel</button></div>}
 </div>
}
export function Rail({value,flip}){
 const n=chance(value||0)
 return <div className="rail" title={value==null?'No evaluation':'White evaluation '+cp(value)} style={{background:flip?'#eeeee8':'#33363c'}}><div style={{background:flip?'#33363c':'#eeeee8',height:(flip?100-n:n)+'%'}}/><b className={(value>=0?'white':'black')+((value>=0)!==flip?' bottom':'')}>{value==null?'':Math.abs(value)>90000?'M'+(100000-Math.abs(value)||''):Math.abs(value/100).toFixed(1)}</b></div>
}
function Player({g,s,ply,fen}){
 const moves=g.moves.slice(0,ply)
 const c=moves.filter((m,i)=>i%2===+(s==='b')).at(-1)?.clock
 const tc=Number(g.tc.split('+')[0])
 const counts={};const other=opp(s)
 const board=new Chess(fen)
 for(let row of board.board())for(let p of row)if(p)counts[p.color+p.type]=(counts[p.color+p.type]||0)+1
 const captured=[];let mat=0
 for(let [k,n,v] of [['p',8,1],['b',2,3],['n',2,3],['r',2,5],['q',1,9]]){
  mat+=((counts[s+k]||0)-(counts[other+k]||0))*v
  for(let j=0;j<n-(counts[other+k]||0);j++)captured.push(k)
 }
 return <div className="player"><Avatar name={g[s]}/><div className="name">{g[s]} <span>{g[s+'r']||''}</span></div>
 <div className="captures">{captured.map((p,i)=><img alt="" key={i} src={'/pieces/'+other+p.toUpperCase()+'.svg'}/>)}{mat>0&&<small>+{mat}</small>}</div>
 <div className={'clock '+(board.turn()===s?'active':'')}><Clock3 size={15}/>{clock(c??(tc||null))}</div></div>
}
export function ReviewBoard({g,ply,jump,flip,setFlip,variant,explore,clear,save,arrow,live,toast,lesson}){
 const [playing,run]=useState(false)
 const m=g.moves[ply-1],value=variant?live?.cp:m?m.nextCp:g.moves[0]?.engine?.cp
 const fen=lesson?.fen||variant?.fen||(arrow&&m?m.fen:g.moves[ply]?.fen||g.final)
 useEffect(()=>{
  if(!playing)return
  if(ply===g.moves.length||variant){run(false);return}
  let t=setTimeout(()=>jump(ply+1),1250)
  return ()=>clearTimeout(t)
 },[ply,playing,variant])
 const bottom=flip?'b':'w'
 const btn=(Icon,label,fn,attr={})=><button title={label} aria-label={label} className="icon" onClick={fn} {...attr}><Icon size={21}/></button>
 return <div className="board-wrap">
 <Player g={g} s={opp(bottom)} ply={arrow&&!variant?Math.max(0,ply-1):ply} fen={fen}/>
 <div className="board-line"><Rail value={lesson?.last?lesson.cp:arrow&&m&&!variant?m.engine?.cp:value} flip={flip}/><Board fen={fen} before={lesson||variant||arrow?'':m?.fen} flip={flip} last={lesson?.last||(variant?variant.last:arrow?null:m?.uci)} grade={lesson||variant||arrow?null:m?.grade} arrow={lesson?null:variant?live?.pv?.[0]:arrow} diagram={lesson?.diagram} onMove={explore}/></div>
 <Player g={g} s={bottom} ply={arrow&&!variant?Math.max(0,ply-1):ply} fen={fen}/>
 <div className="controls">
 {btn(FlipVertical2,'Flip board',()=>setFlip(!flip))}
 {btn(Copy,'Copy FEN',()=>navigator.clipboard.writeText(fen).then(()=>toast('Position copied')))}
 <i/>
 {btn(ChevronFirst,'First move',()=>{run(false);jump(0)},{disabled:!ply&&!variant})}
 {btn(ChevronLeft,'Previous move',()=>{run(false);jump(ply-1)},{disabled:!ply&&!variant})}
 {btn(playing?Pause:Play,playing?'Pause':'Replay',()=>{if(ply===g.moves.length)jump(0);run(!playing)})}
 {btn(ChevronRight,'Next move',()=>{run(false);jump(ply+1)},{disabled:ply===g.moves.length&&!variant})}
 {btn(ChevronLast,'Last move',()=>{run(false);jump(g.moves.length)},{disabled:ply===g.moves.length&&!variant})}
 <i/>
 {variant?btn(RotateCcw,'Exit line',clear):btn(Bookmark,g.saved.includes(Math.max(0,ply-1))?'Remove from saved positions':'Save move to practice',save,{className:'icon '+(g.saved.includes(Math.max(0,ply-1))?'gold':''),'aria-pressed':g.saved.includes(Math.max(0,ply-1))})}
 </div></div>
}
