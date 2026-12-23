import React from 'react'
import {Chess} from 'chess.js'
import {ChevronLeft,ChevronRight,X,Lightbulb,Eye,Info} from 'lucide-react'
import {cp,notation,color,opp,sideName,Badge} from './ui'
import {playFrames,green,red,gold,blue} from './strategy'
import {explain} from './teaching'

const names={q:'queen',r:'rook',n:'knight',b:'bishop',p:'pawn',k:'king'}
const price={q:9,r:5,n:3,b:3,p:1,k:0}
const token=/\b(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?(?!\w)/g
const clean=s=>s.replace(/[+#]$/,'')
function detail(f){
 const side=sideName(f.color)
 const action=f.captured?' takes the '+names[f.captured]+' on '+f.to:' moves the '+names[f.piece]+' from '+f.from+' to '+f.to
 if(f.san.endsWith('#'))return side+' delivers checkmate.'
 if(f.san.startsWith('O-O'))return side+' castles and brings the rook into play.'
 return side+action+(f.san.endsWith('+')?' with check.':'.')
}
// Work from the actual board at each ply. This also catches a rook or bishop
// attack revealed by a different piece moving out of the way.
const freshAttacks=new WeakMap()
function threats(f){
 if(freshAttacks.has(f))return freshAttacks.get(f)
 const before=new Chess(f.before),after=new Chess(f.after),out=[]
 for(const p of after.board().flat()){
   if(!p||p.color===f.color||!['k','q','r'].includes(p.type))continue
   const previous=before.attackers(p.square,f.color)
   for(const a of after.attackers(p.square,f.color)){
     if(previous.includes(a)||(a===f.to&&previous.includes(f.from)))continue
     out.push({from:a,piece:after.get(a).type,target:p.square,type:p.type})
   }
 }
 out.sort((a,b)=>(price[b.type]||10)-(price[a.type]||10))
 freshAttacks.set(f,out)
 return out
}
function consequence(m,frames){
 if(m.tricky?.kind==='attack'){
   const target=m.tricky.targets[0],piece=new Chess(frames[0].after).get(target)
   return m.san+' attacks the '+names[piece.type]+' on '+target+'. Compare the replies '+m.tricky.reply+' and '+m.tricky.other+' to see how the defender can respond.'
 }
 if(!m.error||frames.length<2)return m.why
 const reply=frames[1]
 if(m.engine.san[0]?.endsWith('#'))return m.engine.san[0]+' was checkmate. After '+m.san+', '+sideName(reply.color)+' can keep playing with '+reply.san+'.'
 const mate=frames.find(f=>f.san.endsWith('#'))
 if(mate)return 'After '+m.san+', '+reply.san+(mate===reply?' is checkmate.':' starts a line ending in '+mate.san+'.')
 // Count the immediate exchange only. Stop at the first quiet move so that a
 // later, unrelated capture never looks like part of this trade.
 let end=1,material=0
 while(frames[end+1]?.captured)end++
 for(const f of frames.slice(0,end+1)){
   const swing=(price[f.captured]||0)+(f.promotion?price[f.promotion]-1:0)
   material+=f.color===frames[0].color?swing:-swing
 }
 const side=sideName(frames[0].color),foe=sideName(reply.color)
 const hit=threats(reply).find(t=>t.type!=='k')
 const threat=hit?' The '+names[hit.piece]+' on '+hit.from+' now attacks the '+names[hit.type]+' on '+hit.target+'.':''
 if(reply.captured||reply.san.endsWith('+')||threat){
   const lead='After '+m.san+', '+foe+' can play '+reply.san+(reply.captured?' to take the '+names[reply.captured]:'')+(reply.san.endsWith('+')?' with check.':'.')
   if(!frames[0].captured&&end===2&&frames[2].to===reply.to&&material<0){
     return lead+' Even after '+frames[2].san+', '+side+' has traded a '+names[reply.captured]+' for a '+names[frames[2].captured]+'.'
   }
   return lead+threat+(end>1&&material<=-2?' After '+frames[end].san+', '+side+' is down about '+(-material)+' points of material from this exchange.':'')
 }
 const before=new Chess(reply.before),after=new Chess(reply.after)
 if(before.attackers(reply.from,frames[0].color).includes(frames[0].to)&&!after.isAttacked(reply.to,frames[0].color)){
   return m.san+' attacks the '+names[reply.piece]+' on '+reply.from+', but '+reply.san+' moves it out of danger. Compare this with '+m.engine.san[0]+' before committing to the chase.'
 }
 if(m.why.includes('critical reply')||m.why.includes('strong reply')||m.why.startsWith('Compare ')){
   return 'After '+m.san+', '+reply.san+' is the engine’s strongest answer. '+explain(reply.before,reply.lan,frames[2]?.lan,frames.slice(2,5).map(x=>x.lan))
 }
 return m.why
}
function lesson(m,played){
 return [consequence(m,played),explain(m.fen,m.engine.pv[0],m.engine.pv[1],m.engine.pv.slice(1,4))]
}

export function decision(g,i){
 const m=g?.moves[i]
 if(!m?.engine?.pv?.length)return null
 const line=(label,moves,tint)=>({label,frames:playFrames(m.fen,moves),tint})
 const played=line('After '+m.san,[m.uci,...m.reply||[]],red)
 const best=line('Best line',m.engine.pv,green)
 const actual=line('In the game',g.moves.slice(i,i+8).map(x=>x.uci),blue)
 const alt=line('Alternative',m.engine.alt?.pv||[],green)
 const second=line('Second reply',[m.uci,m.tricky?.other].filter(Boolean),gold)
 const [summary,idea]=lesson(m,played.frames)
 return {m,played,best,actual,alt,second,summary,idea}
}

function diagramFor(f,focus,idea){
 const marks=[],arrows=[]
 const b=new Chess(f.after)
 const add=(s,c)=>marks.push([s,c])
 if(idea){
   for(const match of idea.matchAll(/\b[a-h][1-8]\b/g)){
     const sq=match[0]
     if(sq===f.to||marks.some(([s])=>s===sq))continue
     const p=b.get(sq),tint=p&&p.color!==f.color?red:blue
     add(sq,tint)
     if(b.attackers(sq,f.color).includes(f.to))arrows.push([f.to+sq,tint])
   }
   const pin=idea.match(/(?:through |pins )(?:the \w+ on )?([a-h][1-8]) to the king on ([a-h][1-8])/i)
   if(pin)arrows.push([pin[1]+pin[2],gold,true])
 }
 if(focus)add(focus,gold)
 return {marks,arrows}
}
export function frameFor(line,index,focus,idea){
 const f=line.frames[index]
 if(!f)return null
 const diagram=diagramFor(f,focus,idea)
 if(!diagram.arrows.length)diagram.arrows.push([f.lan,line.tint])
 // A move can also uncover an attack by a different piece.
 if(!idea){
   for(const t of threats(f)){
     diagram.arrows.push([t.from+t.target,red,true])
     diagram.marks.push([t.target,red])
   }
 }
 return {line,index,focus,fen:f.after,last:f.lan,diagram,trace:line.frames.slice(0,index+1).map(x=>x.san)}
}
function Link({view,frame,children,cls='inline-move'}){
 if(!frame)return children
 const {line,index,focus}=frame,f=line.frames[index]
 const selected=view.pin?.line===line&&view.pin.index===index&&view.pin.focus===focus
 return <button className={cls+(selected?' hot':'')} aria-pressed={selected}
 title={line.label+' · '+(focus?'Highlight '+focus:detail(f))}
 onPointerEnter={e=>{if(!view.pin&&e.pointerType==='mouse')view.peek(frame)}} onPointerLeave={()=>view.peek(null)}
 onFocus={e=>{if(e.currentTarget.matches(':focus-visible'))view.peek(frame)}} onBlur={()=>view.peek(null)}
 onClick={()=>view.choose(selected?null:frame)}>{children}</button>
}
export function BoardText({view,text,idea=false}){
 if(!view?.d||!text)return text
 const {best,played,actual,alt,second}=view.d
 const lines=idea?[best,played,alt,actual]:[played,best,actual,alt,second]
 const parts=[]
 let cursor=0,line=lines[0],index=0
 for(const match of text.matchAll(token)){
   const word=match[0],gap=text.slice(cursor,match.index)
   parts.push(gap)
   const isSquare=/^[a-h][1-8]$/.test(word)&&/(?:on|at|from|to|behind|guards|defends|targets|protects|covers|through|attacks|square|pins|along|off|away from|–)\s*$/i.test(gap)
   const candidates=[line,...lines.filter(l=>l!==line)]
   let frame
   if(!isSquare){
     for(const candidate of candidates){
       const j=candidate.frames.findIndex(f=>clean(f.san)===clean(word))
       if(j<0)continue
       line=candidate;index=j
       frame=frameFor(line,index,null,idea&&line===best&&index===0?text:null)
       break
     }
   }
   if(!frame&&/^[a-h][1-8]$/.test(word)){
     frame=idea?frameFor(best,0,word,text):frameFor(line,index,word)
   }
   parts.push(<Link key={match.index} frame={frame} view={view}>{word}</Link>)
   cursor=match.index+word.length
 }
 return <>{parts}{text.slice(cursor)}</>
}

export function GradeReason({m,view}){
 const t=m.tricky
 const near=m.grade==='Inaccuracy'&&m.loss<6
 const even=m.after>=47&&m.after<=53
 const cut={Inaccuracy:5,Mistake:10,Miss:10,Blunder:20}[m.grade]
 return <>
 {cut&&<div className="grade-reason"><Info size={14}/><span>
 {near?'Close call. ':''}{sideName(color(m.i))} lost {m.loss} win-chance points. {m.grade==='Miss'?'A winning chance slipped away':'Tempo flags '+(m.grade==='Inaccuracy'?'an inaccuracy':'a '+m.grade.toLowerCase())+' at '+cut}.
 {even?' The position is roughly even.':m.after>=75?' '+sideName(color(m.i))+' still has a large edge.':''}
 </span></div>}
 {t&&<div className="tricky-note"><Badge grade="Tricky"/> <span><b>Tricky</b> · {({fork:'A double attack',offer:'A piece offered for capture',mate:'A mate threat',attack:'An attack on a more valuable piece'})[t.kind]} on {t.targets.map((sq,i)=><React.Fragment key={sq}>{i?' and ':''}<Link view={view} frame={frameFor(view.d.played,0,sq)}>{sq}</Link></React.Fragment>)}. <Link view={view} frame={frameFor(view.d.played,1)}>{t.reply}</Link> gives {sideName(opp(color(m.i)))} about {t.gap} more win-chance points than <Link view={view} frame={frameFor(view.d.second,1)}>{t.other}</Link>. Tempo’s estimate uses Stockfish’s top two replies.</span></div>}
 </>
}
export function DecisionLines({view}){
 const {played,best,actual,alt,m}=view.d
 const different=played.frames[0].lan!==best.frames[0]?.lan
 const who=sideName(opp(color(m.i)))
 const reply=actual.frames[1]
 function row(line,score,label){
   return <div className="branch">
   <div className="line"><b>{label}</b><small title="Stockfish evaluation from White’s perspective">{cp(score)}{score!=null&&(Math.abs(score)<20?' · Even':score>0?' · White ahead':' · Black ahead')}</small></div>
   <div className="pv">{line.frames.slice(0,8).map((f,j)=><Link cls="line-step" key={j} view={view} frame={frameFor(line,j)}>{j===0||(j+m.i)%2===0?notation(m.i+j,f.san):f.san}</Link>)}</div>
   </div>
 }
 return <div className="decision-lines">
 {different&&played.frames.length>1&&row(played,m.nextCp,'After '+m.san+' · '+who+'’s best reply')}
 {row(best,m.engine.cp,different?'Stockfish’s choice':'Best line')}
 <div className="actual-reply">
 {reply?<>{who} played <Link view={view} frame={frameFor(actual,1)}>{reply.san}</Link>{reply.lan===played.frames[1]?.lan?' in the game, matching the engine.':' in the game.'}</>:<>The game ended here.</>}
 </div>
 {alt.frames.length>0&&<details><summary>Other candidate · {alt.frames[0].san}</summary>{row(alt,m.engine.alt.cp,'Another option')}</details>}
 </div>
}
export function BestIdea({view}){
 const {best,idea}=view.d
 if(!idea||!best.frames.length)return null
 return <div className="move-idea visual-idea"><Lightbulb size={16}/><div>
 <Link view={view} frame={frameFor(best,0,null,idea)} cls="idea-trigger">Why {best.frames[0].san} works <Eye size={15}/></Link>
 <p><BoardText view={view} text={idea} idea/></p>
 </div></div>
}
export function PreviewBar({view}){
 const {pin,choose,step}=view
 if(!pin)return null
 const {line,index,focus}=pin,f=line.frames[index]
 return <div className="preview-bar variant">
 <div className="line">
 <strong>{line.label} · {notation(view.d.m.i+index,f.san)}{focus?' · '+focus:''}</strong>
 <div className="row">
 <button className="icon" aria-label="Previous preview move" disabled={!index} onClick={()=>step(-1)}><ChevronLeft size={17}/></button>
 <button className="icon" aria-label="Next preview move" disabled={index===line.frames.length-1} onClick={()=>step(1)}><ChevronRight size={17}/></button>
 <button className="icon" aria-label="Close preview" title="Back to game (Esc)" onClick={()=>choose(null)}><X size={17}/></button>
 </div></div>
 <div className="move-idea" aria-live="polite">{detail(f)}</div>
 </div>
}
