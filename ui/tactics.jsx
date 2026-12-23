import {AnalysisText,InlineLine} from './preview'
import {Why} from './tryboard'
import {Similar} from './familiar'
import React,{useMemo,useState,useEffect,useRef} from 'react'
import {ArrowRight,ChevronLeft,ChevronRight,Eye,EyeOff,Lightbulb,Target,Shield,Focus,ChessKnight,ChessRook,ChessPawn,RotateCcw,Swords,Undo2,X,ScanSearch,CircleHelp,Check} from 'lucide-react'
import {api,Loading,Dot,cp,notation} from './ui'
import {explain} from './teaching'
import {CoachText} from './notation'
import {caseStudy,inspectPosition,playFrames,moveHeadline,forcingMoves,who,green,red,gold,blue} from './strategy'
import './tactics.css'

const icons={'Centre':Focus,'Outposts':ChessKnight,'King safety':Shield,'Loose pieces':ScanSearch,'Pawn breaks':ChessPawn,'Rook files':ChessRook}
const timeLabel=n=>n>=60?Math.floor(n/60)+'m '+Math.floor(n%60)+'s':n+'s'
const reasoning=(frames,i)=>explain(frames[i].before,frames[i].lan,frames[i+1]?.lan,frames.slice(i+1,i+4).map(m=>m.lan))
function plansFor(fen,v,position,current,next){
 const frames=playFrames(fen,v?.pv)
 const study=caseStudy(fen)
 const us=position.s,them=position.them
 if(study)return study
 if(!frames.length)return {cards:[]}
 const first=frames[0]
 const response=frames[1]
 const path=frames.slice(0,8).map(m=>m.lan)
 const cards=[{side:us,label:'Plan',title:moveHeadline(first),text:reasoning(frames,0),
    moves:path,marks:[[first.to,green]],arrows:[[first.lan,green]],caption:'Stockfish · '+first.san}]
 if(response){
   cards.push({side:them,label:'Reply',title:moveHeadline(response),text:'After '+first.san+', look for '+response.san+'. '+reasoning(frames,1),
    moves:path,marks:[[response.to,red]],arrows:[[first.lan,green],[response.lan,red,true]],caption:'After '+first.san+' · '+response.san})
 }
 if(current?.uci&&current.uci!==first.lan){
   const actual=[current.uci,...(next?.engine?.pv||current.reply||[]).slice(0,6)]
   const example=playFrames(fen,actual)
   const swing=current.error?'This cost about '+current.loss+' points of estimated win chance. ':''
   const why=reasoning(example,0)
   const diff=example[1]?' After '+current.san+', '+who(them)+' can reply '+example[1].san+'.':''
   cards.push({side:us,label:'Played '+current.san,title:current.error?'What the move allowed':'Compare the game move',caption:current.grade+' · '+current.san,text:swing+why+diff,moves:actual,marks:[[first.to,green]],arrows:[[current.uci,gold],[first.lan,green]]})
 }
 if(v?.alt?.pv?.length){
   const second=playFrames(fen,v.alt.pv)
   if(second[0]&&!cards.some(c=>c.moves[0]===second[0].lan))cards.push({side:us,label:'Try '+second[0].san,title:moveHeadline(second[0]),caption:'Alternative · '+cp(v.alt.cp),text:reasoning(second,0),moves:v.alt.pv.slice(0,8),arrows:[[second[0].lan,blue]]})
 }
 return {title:position.check?'Meet the check':moveHeadline(first),topic:first.captured||first.san.includes('+')?'Forcing moves':'Position study',cards}
}

export function TacticsPanel({fen,v,draw,ply,g,variant,undo,back,train,toast}){
 const position=useMemo(()=>inspectPosition(fen),[fen])
 const current=!variant?g.moves[ply]:null
 const next=!variant?g.moves[ply+1]:null
 const book=useMemo(()=>plansFor(fen,v,position,current,next),[fen,v,current,next])
 const [choice,select]=useState(0),[step,seek]=useState(0),[map,show]=useState(-1),[conceal,hide]=useState(false)
 const [ghost,peek]=useState(null)
 const [extra,put]=useState(null),[busy,wait]=useState(false),[ink,paint]=useState(true)
 const [candidate,pick]=useState('')
 const cache=useRef({}),mounted=useRef(true),request=useRef(0)
 const card=extra||book.cards[choice]||book.cards[0]
 const topic=position.themes[map]
 const walk=useMemo(()=>playFrames(fen,card?.moves),[fen,card])
 const frame=walk[step-1]
 const header=useRef()
 const ranked=useMemo(()=>forcingMoves(position.moves),[position])
 const s=position.s
 const origin=ply+'|'+fen
 function focusTop(){const p=header.current?.closest('.review-body');if(p)p.scrollTop=0}
 function reset(){request.current++;wait(false);peek(null);seek(0);show(-1);put(null);pick('');paint(true)}
 function choose(i){reset();select(i);focusTop()}
 function mapTo(i){seek(0);show(i===map?-1:i);paint(true)}
 useEffect(()=>{mounted.current=true;focusTop();return()=>{mounted.current=false}},[])
 useEffect(()=>{
   if(ghost&&ink){draw({origin,...ghost});return}
   const diagram=!ink||conceal||frame?null:topic||card
   draw({origin,fen:frame?.after||fen,last:frame?.lan,step,diagram,trace:walk.slice(0,step).map(m=>m.san)})
 },[origin,frame,topic,card,step,ink,conceal,walk,ghost])
 useEffect(()=>{
   const key=e=>{
     if(!step||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('[data-square],[role=dialog]')||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return
     if(!['Escape','ArrowLeft','ArrowRight'].includes(e.key))return
     e.preventDefault();e.stopImmediatePropagation()
     seek(e.key==='Escape'?0:Math.max(0,Math.min(walk.length,step+(e.key==='ArrowLeft'?-1:1))))
   }
   window.addEventListener('keydown',key,true)
   return()=>window.removeEventListener('keydown',key,true)
 },[walk,step])
 async function check(u){
   if(!u)return
   const ticket=++request.current
   pick(u);wait(true);seek(0);show(-1)
   try{
     const move=position.moves.find(m=>m.lan===u)
     const answer=cache.current[u]||await api('position',{fen:move.after,deep:true})
     cache.current[u]=answer
     if(!mounted.current||request.current!==ticket)return
     const line=[u,...answer.pv.slice(0,7)],frames=playFrames(fen,line)
     const cost=(v.cp-answer.cp)*(s==='w'?1:-1)
     const message=cost>=100?'A risky choice':cost>=45?'Compare carefully':'Worth considering'
     const known=caseStudy(fen)?.cards.find(c=>c.moves[0]===move.san)
     const why=known?.text||reasoning(frames,0)
     const reply=frames[1]&&!why.includes(frames[1].san)?' Look at '+frames[1].san+' in reply.':''
     put({side:s,label:move.san,title:move.san+' · '+message,caption:'White evaluation  '+cp(v.cp)+' → '+cp(answer.cp),
       text:why+reply,moves:line,arrows:[[u,gold],...(frames[1]?[[frames[1].lan,red,true]]:[])],marks:[[move.to,gold]]})
     paint(true);focusTop()
   }catch(e){toast(e.message)}finally{if(request.current===ticket)wait(false)}
 }
 const canTrain=current?.engine&&current.i===ply
 const cardColor=card?.side===s?'go':'risk'
 return <section className="strategy" ref={header}>
 <div className="line strategy-top">
 <span><Dot side={s}/>{+fen.split(' ')[5]}. {who(s)} to move</span>
 {current?.spent>0&&<span>{timeLabel(current.spent)} here</span>}
 <button className="link" onClick={()=>paint(!ink)} title={ink?'Hide arrows':'Show arrows'} aria-label={ink?'Hide arrows':'Show arrows'}>{ink?<Eye size={15}/>:<EyeOff size={15}/>} Arrows</button>
 </div>
 {!variant&&<Similar g={g} ply={ply}/>}
 {variant&&<div className="played-path"><p><InlineLine fen={variant.root} moves={variant.moves}/></p><Why title="You tried" fen={variant.before} line={[variant.last,...v?.pv||[]]} peek={peek}/><div className="line"><button className="link" onClick={undo}><Undo2 size={15}/>Undo</button><button className="link gold" onClick={back}>Back to game</button></div></div>}
 {position.terminal?<div className="think-card"><h2>{position.mate?'Checkmate':'Game over'}</h2><p>Step back a move and look for the last chance to change the result.</p></div>:!card?<Loading text="Checking both sides…"/>:<>
 <div className="idea-title"><span>{book.topic}</span><b title="Evaluation for White">{cp(v?.cp)}</b></div>
 <h2>{conceal?'Find a plan':<AnalysisText text={book.title} fen={fen} moves={card.moves}/>}</h2>
 {conceal?<div className="think-card"><Lightbulb size={21}/><h3>{book.prompt||'What would you play here?'}</h3><p>Scan for checks and loose pieces. Choose a target and predict the opponent’s best reply. You can play a candidate directly on the board.</p>
 <button className="primary" onClick={()=>hide(false)}>Show the plans <ArrowRight size={16}/></button></div>:<>
 <div className="plan-pills">{book.cards.map((r,j)=><button key={j} className={!extra&&choice===j?'on':''} onClick={()=>choose(j)}><Dot side={r.side}/>{r.label}</button>)}</div>
 <div className={'think-card '+cardColor}>
 <div className="line"><span className="strategy-label"><Dot side={card.side}/>{who(card.side)}{card.side===g.side?' · You':''}</span>
 <small><AnalysisText fen={fen} text={card.caption||card.title} moves={card.moves}/></small></div>
 <p><CoachText key={(candidate||choice)+'|'+card.title} m={{fen,uci:walk[0]?.lan,reply:walk.slice(1).map(x=>x.lan),engine:v}} hover={peek} text={card.text}/></p>
 <div className="plan-steps">{walk.map((m,j)=><button key={j} title={'Show '+m.san} className={j+1===step?'on':''} onPointerEnter={()=>peek({fen:m.before,last:'preview',diagram:{arrows:[[m.lan,m.color===s?green:red]]}})} onPointerLeave={()=>peek(null)} onClick={()=>{peek(null);show(-1);seek(j+1)}}>{(m.color==='w'||!j)&&<small>{m.before.split(' ')[5]}{m.color==='w'?'.':'…'}</small>}{m.san}</button>)}</div>
 {frame?<div className="step-explain"><div className="line"><button title="Return to position" className="link" onClick={()=>seek(0)}><RotateCcw size={14}/>Position</button>
 <div className="row"><button className="icon" aria-label="Previous idea move" onClick={()=>seek(step-1)}><ChevronLeft size={17}/></button><small>{step} / {walk.length}</small><button aria-label="Next idea move" className="icon" disabled={step>=walk.length} onClick={()=>seek(step+1)}><ChevronRight size={17}/></button></div></div>
 <p><InlineLine fen={fen} moves={card.moves} start={step-1} count={1}/> · <AnalysisText fen={fen} moves={card.moves} anchor={step} text={card.notes?.[step-1]||reasoning(walk,step-1)}/></p></div>:<button className="link demo" onClick={()=>{show(-1);seek(1)}}>Play through the idea <ArrowRight size={14}/></button>}
 </div>
 <div className="line map-head"><h3>Read the board</h3><small>Choose a principle</small></div>
 <div className="map-grid">{position.themes.map((t,i)=>{const Icon=icons[t.title];return <button className={i===map?'on':''} key={t.title} onClick={()=>mapTo(i)}><Icon size={16}/>{t.title}</button>})}</div>
 {topic&&<div className="board-note"><div className="line"><b>{topic.title}</b><button className="icon" aria-label="Close board map" onClick={()=>show(-1)}><X size={16}/></button></div>
 <p><AnalysisText fen={fen} text={topic.summary}/></p>
 {topic.cells&&<div className="grid-square">{topic.cells.map(x=><div key={x.sq}><b style={{color:x.c}}><AnalysisText fen={fen} text={'on '+x.sq}/></b><span>{x.mine.length} vs {x.enemy.length}</span></div>)}</div>}
 <small>{topic.cells?who(s)+' attackers first. Counts include pinned pieces.':'Geometric patterns. Test a move to check the tactics.'}</small></div>}
 <section className="try-strip"><label htmlFor="candidate">Play on the board or choose a move</label>
 <select value={candidate} id="candidate" disabled={busy||!v} onChange={e=>check(e.target.value)}><option disabled value="">{busy?'Analysing…':'Check a move'}</option>
 {ranked.map(m=><option key={m.lan} value={m.lan}>{m.san}{m.san.includes('+')?'  ·  check':m.captured?'  ·  capture':''}</option>)}</select></section>
 <div className="line idea-footer"><button className="link" onClick={()=>{choose(0);hide(true)}}><CircleHelp size={15}/>Think first</button>
 {canTrain&&<button className="link gold" onClick={()=>train([{gid:g.id,i:ply}])}><Target size={15}/>Practise this position</button>}</div>
 </>}
 </>}
 </section>
}
