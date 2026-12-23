import React,{useMemo,useState} from 'react'
import {Chess} from 'chess.js'
import {playFrames,caseStudy,green,red,gold,blue,who,other} from './strategy'
import {explain} from './teaching'
const pcs={n:'knight',r:'rook',b:'bishop',p:'pawn',q:'queen',k:'king'}
export function previewMove(fen,line,index){
 if(!fen)return null
 const frames=playFrames(fen,line.slice(0,index+1))
 const m=frames[index]
 if(!m)return null
 return {fen:m.before,diagram:{arrows:[[m.lan,m.color==='w'?green:gold]],marks:[[m.to,m.color==='w'?green:gold]]},last:frames[index-1]?.lan||'preview',trace:frames.slice(0,index).map(m=>m.san)}
}
const token=/\b(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?(?![a-zA-Z0-9])/g
function fragments(text,m){
 const result=[]
 const origin=m.fen
 const lines=[[m.uci,...m.reply||[]],m.engine?.pv||[],m.engine?.alt?.pv||[]].map(line=>playFrames(origin,line))
 let cursor=0,b=new Chess(origin),path=[]
 for(const match of text.matchAll(token)){
  const gap=text.slice(cursor,match.index)
  const word=match[0]
  if(gap)result.push(gap)
  cursor=match.index+word.length
  if(/[a-zA-Z]|\.\s+(?=[^\d])|\n/.test(gap)){b=new Chess(origin);path=[]}
  const clean=word.replace(/[+#]$/,'')
  const cell=/^[a-h][1-8]$/.test(word)&&/(?:on|at|from|to|behind|guards|defends|targets|through|attacks|square)\s+$/i.test(gap)
  let frame
  if(!cell){
   const attempt=board=>board.moves({verbose:true}).find(x=>x.san.replace(/[+#]$/,'')===clean)
   let x=attempt(b)
   if(!x&&path.length){b=new Chess(origin);path=[];x=attempt(b)}
   if(x){
      frame=previewMove(origin,[...path,x.lan],path.length)
      b.move(x.lan);path.push(x.lan)
   }else{
      for(const moves of lines){
        const i=moves.findIndex(t=>t.san.replace(/[+#]$/,'')===clean)
        if(i<0)continue
        path=moves.slice(0,i+1).map(t=>t.lan);b=new Chess(moves[i].after)
        frame=previewMove(origin,path,i);break
      }
   }
  }
  if(!frame&&/^[a-h][1-8]$/.test(word))frame={fen:origin,diagram:{marks:[[word,gold]]},last:'preview'}
  result.push(frame?{word,frame}:word)
 }
 if(cursor<text.length)result.push(text.slice(cursor))
 return result
}
export function CoachText({text,m,hover}){
 const [pin,lock]=useState(null)
 const segments=useMemo(()=>fragments(text.replace('Stockfish’s first choice. ',''),m),[text,m])
 return <span className="coach-copy">{segments.map((x,i)=>typeof x==='string'?x:<button type="button" className={'inline-move '+(pin===i?'hot':'')} key={i}
  onPointerEnter={()=>hover(x.frame)} onPointerLeave={()=>hover(pin==null?null:segments[pin].frame)}
  onFocus={()=>hover(x.frame)} onBlur={()=>{hover(null);lock(null)}}
  title="Preview on board" onClick={()=>{lock(pin===i?null:i);hover(pin===i?null:x.frame)}}>{x.word}</button>)}</span>
}
export function planAnswer(m,question){
 const q=question.toLowerCase()
 if(!/idea|plan|attack|tactic|purpose|principle|trying|what.*do|outpost|what.*want|why.*play|reason/.test(q))return null
 if(/\b(?:[KQRBN][a-h1-8]?x?[a-h][1-8]|O-O)\b/.test(question))return null
 const fen=m.fen,p=caseStudy(fen),v=m.engine
 if(p){
  return {message:p.cards.slice(0,2).map(card=>who(card.side)+' · '+card.title+'\n'+card.text+'\n'+card.moves.join(' ')).join('\n\n')}
 }
 const frames=playFrames(fen,v?.pv)
 if(!frames.length)return null
 const explainAt=i=>explain(frames[i].before,frames[i].lan,frames[i+1]?.lan,frames.slice(i+1,i+4).map(f=>f.lan))
 const us=frames[0].color
 let parts=[who(us)+' · '+frames[0].san+'\n'+explainAt(0)]
 if(frames[1])parts.push(who(other(us))+' · '+frames[1].san+'\n'+explainAt(1))
 if(v.pv.length)parts.push('Try this line\n'+v.san.slice(0,7).join(' '))
 return {message:parts.join('\n\n')}
}
export function quizArrows(fen,text){
 const b=new Chess(fen),legal=b.moves({verbose:true}),arrows=[],marks=[]
 for(const tokenMatch of text.matchAll(token)){
   const san=tokenMatch[0]
   const route=text.slice(tokenMatch.index-1,tokenMatch.index).match(/[–-]/)||text.slice(tokenMatch.index+san.length,tokenMatch.index+san.length+1).match(/[–-]/)
   const move=!route&&legal.find(m=>m.san.replace(/[+#]/g,'')===san)
   if(move)arrows.push([move.lan,green])
   else if(/^[a-h][1-8]$/.test(san))marks.push([san,gold])
 }
 for(const x of text.matchAll(/\b([a-h][1-8])[–-]([a-h][1-8])\b/g))arrows.push([x[1]+x[2],red,true])
 if(text.includes('h4–h5')&&b.get('h2')?.type==='p')arrows.push(['h2h4',red,true])
 if(text.includes('g7 bishop')&&text.includes('b2'))arrows.push(['g7b2',gold,true])
 return {arrows,marks}
}
