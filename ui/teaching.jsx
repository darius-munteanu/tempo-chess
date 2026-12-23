import {AnalysisText} from './preview'
import {caseStudy} from './strategy'
import React,{useState,useEffect,useRef,useMemo} from 'react'
import {Chess} from 'chess.js'
import {ChevronLeft,ChevronRight,RotateCcw,Lightbulb,BookOpen,ArrowRight,Plus,Eye,Check,X} from 'lucide-react'
import {api,notation,sideName} from './ui'
const names={p:'pawn',n:'knight',b:'bishop',r:'rook',k:'king',q:'queen'}
const worth={k:30,q:9,r:5,b:3,n:3,p:1}
const has=(b,s,p)=>b.get(s)?.type===p[1]&&b.get(s).color===p[0]
const at=(t,s)=>'the '+names[t]+' on '+s
const files='abcdefgh'
const square=(i,r)=>files[i]+r
function lineTactic(a,m){
 if(!'qrb'.includes(m.piece))return
 const dirs=[[-1,0],[0,1],[1,0],[0,-1],[-1,-1],[-1,1],[1,-1],[1,1]]
 for(const [dx,dy] of dirs){
   if((m.piece==='r'&&dx&&dy)||(m.piece==='b'&&(!dx||!dy)))continue
   const targets=[]
   let x=files.indexOf(m.to[0])+dx,y=Number(m.to[1])+dy
   while(x>=0&&x<8&&y>0&&y<=8){
     const s=square(x,y),p=a.get(s)
     if(p){
       if(p.color===m.color)break
       targets.push({...p,s})
       if(targets.length===2)break
     }
     x+=dx;y+=dy
   }
   if(targets.length!==2)continue
   const [first,back]=targets
   if(back.type==='k'){
     const mobile=a.moves({verbose:true}).find(x=>x.from===first.s)
     return 'The '+names[m.piece]+' on '+m.to+' pins '+at(first.type,first.s)+' to the king on '+back.s+'. '+(mobile?'It can move along this line, but moving off it would expose the king to check.':'That '+names[first.type]+' has no legal move here. Moving it would leave the king in check.')
   }
   if(first.type==='k'&&'qrbn'.includes(back.type))return 'A skewer. The king must get out of check. If it moves off the line, look behind it at '+at(back.type,back.s)+'. Check whether the opponent can block or capture instead.'
   if(back.type==='q'&&first.type!=='q')return 'A relative pin. Moving '+at(first.type,first.s)+' could expose the queen on '+back.s+'. It is still legal to move it, so check for a forcing reply before counting on a gain.'
 }
}
function targeted(b,sq,colour){
 return b.board().flat().filter(p=>p&&p.color!==colour&&b.attackers(p.square,colour).includes(sq)).sort((a,b)=>worth[b.type]-worth[a.type])
}
function special(b,a,m){
 const yes=(s,p)=>has(a,s,p),u=m.lan
 const modern=yes('g6','bp')&&yes('g7','bb')
 if(u==='h4h5'&&modern&&yes('h1','wr'))return 'The pawn on h5 attacks g6. If White takes there, the pawn leaves the h-file and the rook on h1 can look up the board towards Black’s king. Check which black pawn can take back and where the rook could enter.'
 if(u==='g7g6'&&yes('f8','bb')&&b.moveNumber()<6)return 'Black makes room on g7 for the bishop. The idea is to let White put pawns in the centre, then attack the pawns once they are harder to move. White can use this time to build a centre with d4.'
 if(u==='f8g7'&&modern&&b.moveNumber()<10){
   if(yes('f6','bn'))return 'The bishop protects the king’s future home. The knight on f6 blocks the diagonal for now. If it moves, check whether the bishop gains a target on d4.'
   if(yes('d4','wp')&&!a.get('e5'))return 'The bishop puts pressure on d4 from a safe distance. That pawn supports an e5 advance. If White pushes e5 and blocks the diagonal, look for …d6 to challenge the front pawn or …c5 to attack its base on d4.'
   if(yes('e5','wp'))return 'The pawn on e5 blocks the bishop’s diagonal. The bishop backs a future attack on that pawn. Look at …d6 to challenge it and reopen the route towards d4.'
   return 'From g7 the bishop looks along f6–e5–d4. White may build a centre there. Leave the g8 knight flexible until you know whether White can chase it with e5. Your next decision is how to challenge the centre.'
 }
 if(modern&&u==='d7d6'&&yes('e5','wp')){
   const options=a.moves({verbose:true}).find(x=>x.from==='e5'&&x.to==='d6')
   let recapture=''
   if(options){
     const t=new Chess(a.fen());t.move(options)
     const replies=t.moves({verbose:true}).filter(x=>x.to==='d6').map(x=>x.san)
     if(replies.length)recapture=' If White takes, compare '+replies.join(' and ')+'.'
   }
   return 'The e5 pawn shuts in the g7 bishop and takes f6 away from a knight. Challenge it now, while White must decide whether to trade or defend it. Moving that pawn can reopen the bishop’s diagonal towards d4.'+recapture
 }
 if(modern&&u==='c7c5'&&yes('d4','wp'))return 'Attack the base of White’s centre. The d4 pawn supports e5. If it takes on c5, check whether e5 is still defended. If it advances, look at the squares it no longer controls.'
 if(modern&&u==='e4e5')return 'White gains space, takes f6 away from a knight and blocks the bishop on g7. The pawn is also a target. Before Black castles, compare attacking e5 directly with undermining its support on d4.'
 if(modern&&u==='d7d6'&&!a.get('e5'))return 'The pawn controls e5. That makes it harder for White to chase a knight from f6. It also opens a path for the bishop on c8. Check whether White can safely push e5 anyway.'
 if(modern&&u==='h2h4')return 'The h-pawn can advance to h5 and make contact with g6. Black should compare the time needed to meet that threat with the time available to break in the centre.'
 if(u==='e8g8'&&modern&&yes('e5','wp'))return 'Castling normally helps king safety, but White’s e5 pawn still restricts Black. Look for a quick h4–h5 against g6. Compare dealing with the centre before putting the king on this wing.'
 if(u==='d2d4'&&modern&&!a.get('e5')&&!a.get('f6'))return 'White claims more space and supports e5. Trace the g7 bishop’s diagonal to d4. This central pawn is now a potential target, so count its defenders before assuming it is safe.'
 if(u==='g1f3'&&yes('e4','wp')&&b.moveNumber()<5)return 'The knight helps White contest d4 and e5 and clears g1 for castling. It does not defend e4. Check whether Black can put pressure on that pawn.'
 if(u==='b1c3'&&yes('e4','wp'))return 'The knight adds a defender to e4 and helps control d5. It also blocks the c-pawn. White is choosing quick piece development over supporting d4 with c3 for now.'
 if(u==='d2d3'&&yes('e4','wp')&&b.moveNumber()<7)return 'The d-pawn backs up e4 and frees the c1 bishop. The bishop on f1 now has less room along that diagonal. Consider g3 and Bg2 if you want a King’s Indian Attack setup.'
 if(u==='f1g2'&&yes('g3','wp'))return 'The bishop will shelter a castled king and influence the long diagonal. Before moving the knight from f3 later, look at which central squares the bishop will see.'
 if(u==='f1e1'&&yes('e4','wp')&&yes('d2','wn'))return 'Support a possible e5 push and leave f1 available to the knight on d2. The knight can then head towards the king while clearing a path for the c1 bishop.'
 if(u==='f1c4'&&yes('f7','bp')&&!a.get('d5')&&!a.get('e6'))return 'The bishop points towards f7 while clearing the way to castle. Count the defenders of f7 before thinking about a sacrifice. If Black covers it, use the time to prepare d4.'
 if(u==='f1b5'&&yes('c6','bn')&&yes('e5','bp'))return 'The knight on c6 helps defend e5. The bishop is asking it a question. Before exchanging, calculate whether Black can recover a pawn by attacking your e4 pawn in turn.'
 if(u==='c2c3'&&yes('d2','wp'))return 'The pawn can support d4, letting you recapture there with a pawn. The price is that c3 is no longer free for the knight. Work out its route before committing.'
 if(u==='e2e4'&&b.moveNumber()===1)return 'White claims d5 and f5 and opens paths for the queen and f1 bishop. Look at Black’s reply before deciding whether to build a second central pawn on d4 or defend e4 first.'
 if(u==='e7e5'&&b.moveNumber()===1)return 'Black matches White’s central space and controls d4. A knight on f3 can develop while attacking e5, so Black should already consider how to defend it.'
 if(u==='e7e6'&&yes('e4','wp')&&b.moveNumber()===1)return 'Black prepares to challenge e4 with …d5. The trade-off is that the bishop on c8 has less space. White can build a broad centre with d4 or support e4 with d3.'
}
function forcingSequence(a,m,line){
 if(!line?.length)return ''
 const t=new Chess(a.fen())
 try{
   const response=t.move(line[0])
   if(t.isCheckmate())return 'The reply '+response.san+' ends the game immediately. Check which escape squares your king has before making this move.'
   if(response.captured&&response.to!==m.to&&worth[response.captured]>=3&&!t.moves({verbose:true}).some(r=>r.to===response.to)){
     const start=new Chess(m.before)
     const before=start.attackers(response.to,response.color)
     const from=sideName(m.color)+'’s '+names[m.piece]+' on '+m.from
     const consequence=sideName(response.color)+' can play '+response.san+' and take '+at(response.captured,response.to)+' without an immediate recapture.'
     if(!before.includes(response.from)&&'rbq'.includes(response.piece))return from+' was blocking the line from '+response.from+' to '+response.to+'. Once it moves, '+consequence+' Before improving a piece, check what it keeps safe.'
     if(start.attackers(response.to,m.color).includes(m.from))return from+' was defending '+response.to+'. After '+m.san+', '+consequence+' Can you add a defender first?'
     return 'Look at the opponent’s most forcing capture. '+consequence+' Compare that gain with what '+m.san+' threatens.'
   }
   if(response.to===m.to&&response.captured&&worth[m.piece]>worth[response.piece]&&!a.isCheck()){
      const recapture=t.moves({verbose:true}).filter(r=>r.to===m.to)
      if(!recapture.length)return 'Look at '+at(response.piece,response.from)+'. After '+m.san+' it can play '+response.san+', taking your '+names[m.piece]+' without an immediate recapture. Check the safety of the destination before moving.'
   }
   if(a.isCheck()&&response.piece==='k'&&response.to===m.to&&response.captured&&line[1]){
     const threat=t.move(line[1])
     const loose=targeted(t,threat.to,threat.color).find(x=>x.type!=='k'&&!t.isAttacked(x.square,t.turn())&&worth[x.type]>=3)
     if(t.isCheck()&&loose)return 'Draw the king to '+response.to+'. If '+response.san+', then '+threat.san+' forks the king and '+at(loose.type,loose.square)+'. The check buys time to take the loose piece. Calculate that second check before giving up the '+names[m.piece]+'.'
   }
   if(!a.isCheck()&&line[1]&&line[2]&&t.isCheck()){
     const defence=t.move(line[1]),finish=t.move(line[2])
     if(t.isCheckmate())return 'Check the opponent’s forcing moves first. After '+response.san+' '+defence.san+' '+finish.san+', your king has no escape. Go back one move and look for a way to break this sequence.'
   }
 }catch{}
 return ''
}
export function explain(fen,u,reply,line){
 if(!u)return ''
 const b=new Chess(fen),a=new Chess(fen)
 let m
 try{m=a.move(u)}catch{return ''}
 const lesson=caseStudy(fen)?.cards.find(c=>c.moves[0]===m.san)
 if(lesson)return lesson.text
 const piece=names[m.piece],them=a.turn(),me=m.color
 const targets=targeted(a,m.to,me).filter(t=>t.type!=='k')
 const check=a.isCheck()
 if(a.isCheckmate())return 'Checkmate. Trace the king’s escape squares. The defender cannot move to safety, take the checking piece or block the check.'
 if(a.isStalemate())return 'Stalemate. The king is safe but there are no legal moves. Remember to leave an escape square when you still need a move to give checkmate.'
 const motif=forcingSequence(a,m,line)||(b.moveNumber()<14&&special(b,a,m))||lineTactic(a,m)
 if(motif)return motif
 if(m.promotion)return 'The pawn becomes a '+names[m.promotion]+(check?' with check.':'.')+' Now check whether the opponent can capture the new piece or force a draw.'
 if(check&&!m.isKingsideCastle()&&!m.isQueensideCastle()){
    const king=a.board().flat().find(p=>p?.type==='k'&&p.color===them)
    const checks=a.attackers(king.square,me)
    if(checks.length>=2)return 'Double check. Both '+checks.join(' and ')+' attack the king. The king itself must move, so look for a follow-up on its escape square.'
    if(checks.length===1&&checks[0]!==m.to)return 'A discovered check. Moving the '+piece+' off '+m.from+' opens the line from '+checks[0]+' to the king. While the opponent answers that check, what can the '+piece+' do next?'
 }
 if(m.isKingsideCastle()||m.isQueensideCastle())return 'The king leaves the centre and the rook enters play. Before opening a file, check which pawns cover your king and which enemy pieces can reach them.'
 const strong=targets.filter(p=>worth[p.type]>worth[m.piece]||!a.isAttacked(p.square,them))
 if(m.piece!=='k'&&((check&&strong.length)||(strong.length>=2))){
   const attack=strong.slice(0,2).map(t=>at(t.type,t.square)).join(' and ')
   return (check?'A fork with check. The king must be made safe, so ':'A double attack. ')+attack+(strong.length>1?' are':' is')+' under attack. Check whether the opponent can remove your '+piece+' or defend both targets before you count the material.'
 }
 if(m.captured){
   let answer=null
   if(reply)try{answer=new Chess(a.fen()).move(reply)}catch{}
   const recaptures=a.moves({verbose:true}).filter(x=>x.to===m.to&&x.captured)
   const lead='Take '+at(m.captured,m.to)+(check?' with check. ':'. ')
   if(!check&&strong[0]){
     const target=strong[0]
     const free=!a.isAttacked(target.square,them)
     return sideName(me)+' takes '+at(m.captured,m.to)+' and attacks '+at(target.type,target.square)+'. '+(free?'That second target is loose. The opponent must decide whether to save it or create a stronger threat.':'The '+piece+' is worth less than its target, so it may gain time even if that target is defended.')+(answer?' Compare the reply '+answer.san+'.':'')
   }
   if(answer&&answer.to===m.to&&answer.captured)return lead+'Expect '+answer.san+' in return. Count what each side has traded, then check which piece or file is newly exposed.'
   if(check)return lead+'This gains time because the opponent must meet the check before carrying out another threat.'
   if(!recaptures.length)return lead+'There is no immediate legal recapture on '+m.to+'. Check the opponent’s forcing replies before deciding that the gain is permanent.'
   return lead+'Calculate '+recaptures.map(x=>x.san).slice(0,3).join(' or ')+' before moving. Compare the value of the pieces that come off and which lines open up.'
 }
 if(check)return 'Check limits the opponent to '+a.moves().length+' legal '+(a.moves().length===1?'reply':'replies')+'. Calculate where the king can go and which squares stop being defended after the response.'
 if(b.isCheck())return m.piece==='k'?'Meet the check by moving the king. Look at the next possible checks before you try to win anything.':'The '+piece+' blocks the check. It may now be pinned to the king, so test whether the opponent can attack it again.'
 const rescued=b.isAttacked(m.from,them)&&!a.isAttacked(m.to,them)
 if(strong[0])return 'The '+piece+' attacks '+at(strong[0].type,strong[0].square)+'. The opponent may have to spend a move protecting it. Look for what that defender would leave behind.'
 if(rescued&&!b.isAttacked(m.from,me))return 'The '+piece+' was attacked and undefended on '+m.from+'. It is safe from immediate capture on '+m.to+'. Check whether the escape also creates a threat.'
 const defs=a.board().flat().filter(p=>p&&p.color===me&&p.square!==m.to&&a.isAttacked(p.square,them)&&a.attackers(p.square,me).includes(m.to)&&!b.attackers(p.square,me).includes(m.from))
 if(defs.length){
   const sq=defs[0].square
   const lead='The '+piece+' on '+m.to+' now defends '+at(defs[0].type,sq)+'.'
   for(const take of a.moves({verbose:true}).filter(x=>x.to===sq)){
     const test=new Chess(a.fen())
     test.move(take.lan)
     if(test.moves({verbose:true}).some(x=>x.from===m.to&&x.to===sq))return lead+' If the '+names[take.piece]+' on '+take.from+' takes it, the '+piece+' can take back on '+sq+'.'
   }
   return lead
 }
 if(targets.length)return 'Put pressure on '+at(targets[0].type,targets[0].square)+'. A defended piece may still tie down the defender. Look for a second target before exchanging.'
 const center=['d4','e4','d5','e5'].filter(s=>a.attackers(s,me).includes(m.to))
 const dev='nb'.includes(m.piece)&&m.from[1]===(me==='w'?'1':'8')
 if(center.length){
   const lead=(dev?'Bring a new piece into the game. ':'')+'The '+piece+' on '+m.to+' controls '+center.join(' and ')+'. '
   for(const step of a.moves({verbose:true})){
     if(!center.includes(step.to)||step.captured||!['p','n'].includes(step.piece))continue
     const test=new Chess(a.fen())
     test.move(step.lan)
     const take=test.moves({verbose:true}).find(x=>x.from===m.to&&x.to===step.to)
     if(take)return lead+'If '+sideName(them)+' moves the '+names[step.piece]+' from '+step.from+' to '+step.to+', the '+piece+' can take it there.'+(test.isAttacked(step.to,them)?' The square is defended, so this could lead to an exchange.':'')
   }
   return lead+'That gives '+sideName(me)+' support for a future move into the centre.'
 }
 if(m.piece==='r')return 'Trace the '+m.to[0]+'-file from the rook. Which pawn or piece is in the way? Compare opening that file with bringing your second rook across.'
 if(m.piece==='k')return 'The king reaches '+m.to+'. Count the squares it can safely reach next and whether it can get in front of a passed pawn.'
 if(m.piece==='p')return 'This pawn cannot go back. Compare the squares it used to protect on '+m.from+' with the ones it controls from '+m.to+'. Test whether the opponent can enter the gap.'
 return (dev?'Develop the '+piece+' from the back rank. ':'Trace the '+piece+'’s new lines from '+m.to+'. ')+'Find the opponent’s strongest check or capture, then compare what happens if you ignore it.'
}

export function MoveIdea({fen,u,reply,note,line}){
 const why=useMemo(()=>note||explain(fen,u,reply,line),[fen,u,reply,note,line])
 if(!why)return null
 return <div className="move-idea"><Lightbulb size={16}/><p><AnalysisText fen={fen} text={why} anchor={1} moves={[u,...(line||[reply])].filter(Boolean)}/></p></div>
}

export function useReplay(){
 const [frame,show]=useState(null)
 const [ghost,peek]=useState(null)
 function close(){show(null);peek(null)}
 useEffect(()=>{
  if(!frame)return
  const key=e=>{
    if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return
    if(e.key==='Escape')close()
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();frame.seek(frame.i+(e.key==='ArrowLeft'?-1:1))}
  }
  window.addEventListener('keydown',key)
  return()=>window.removeEventListener('keydown',key)
 },[frame])
 return {frame,show,close,ghost,peek}
}
export function Walk({replay,fen,moves,label,notes={},extend=false,compact=false,initial=0}){
 const [extra,add]=useState([]),[busy,wait]=useState(false),[err,warn]=useState('')
 const key=label+fen+moves.join(',')
 const b=new Chess(fen)
 const frames=[]
 for(const u of [...moves,...extra]){
   try{frames.push(b.move(u))}catch{break}
 }
 const active=replay.frame?.key===key
 const i=active?replay.frame.i:-1
 const ends=b.isGameOver()
 function select(j,all=frames){
   if(j<0||j>all.length)return
   replay.peek(null)
   const f=all[j-1]
   replay.show({key,i:j,fen:f?.after||fen,last:f?.lan,seek:n=>select(n,all)})
 }
 async function more(){
   wait(true)
   try{
     const v=await api('position',{fen:b.fen()})
     if(!v.pv?.length){warn('End of line');return}
     const plus=v.pv.slice(0,6)
     const newFrames=plus.map(u=>b.move(u))
     add(prev=>[...prev,...plus])
     if(active)select(frames.length+1,[...frames,...newFrames])
   }catch(e){warn(e.message)}finally{wait(false)}
 }
 if(!frames.length)return null
 const current=frames[i-1]
 return <div className={'walk '+(active?'selected ':'')+(compact?'compact':'')} data-line={label}>
 <div className="line walk-head"><b>{label}</b>{active?<button className="link" onClick={replay.close}>Back to drill <X size={14}/></button>:<small>Click a move</small>}</div>
 <div className="walk-strip"><button aria-label={'Start of '+label} onClick={()=>select(0)} className={i===0?'lit':''}><RotateCcw size={13}/></button>
 {frames.map((m,k)=><button key={k} className={i===k+1?'lit':''} title={'Explain '+m.san} onPointerEnter={()=>replay.peek({fen:m.before,diagram:{arrows:[[m.lan,'#50e5bb']]}})} onPointerLeave={()=>replay.peek(null)} onClick={()=>select(k+1)}>{(m.color==='w'||!k)&&<small>{m.before.split(' ')[5]}{m.color==='w'?'.':'…'}</small>}{m.san}</button>)}
 {extend&&!ends&&frames.length<28&&<button disabled={busy} onClick={more} title="Extend with Stockfish" aria-label="Extend with Stockfish">{busy?'…':<Plus size={15}/>}</button>}</div>
 {active&&<>
 <div className="line walk-controls"><button aria-label="Previous explanation" onClick={()=>select(i-1)} disabled={!i}><ChevronLeft size={17}/>Back</button><small>{i} / {frames.length}</small><button aria-label="Next explanation" disabled={i>=frames.length} onClick={()=>select(i+1)}>Next <ChevronRight size={17}/></button></div>
 {current?<MoveIdea fen={current.before} u={current.lan} reply={frames[i]?.lan} note={notes[i+initial]} line={frames.slice(i,i+3).map(f=>f.lan)}/>:<p>Before the first move. Find a candidate and predict the reply.</p>}
 </>}
 {err&&<small>{err}</small>}</div>
}

const plans={
 modern:['Modern Defence · Black','Let White build a centre, then attack the pawns that hold it together. The bishop on g7 sees f6, e5 and d4 in a straight line. When White pushes e5, ask which pawn keeps it there.','Strike with …d6 against e5 or …c5 against d4. If the g7 bishop is still blocked, check whether exchanging a pawn would free it. Castle when it is safe.','White can take space with h4–h5. Before castling into that attack, see if a central break is more urgent.'],
 italian:['Italian Game · White','The bishop on c4 eyes f7. Develop and castle so the king is safe when the central files open.','Use c3 to support d4. If e4 comes under pressure first, d3 can defend it while you finish development.','Count defenders before a sacrifice on f7. Against a quick …d5, calculate the exchange in the centre first.'],
 spanish:['Ruy Lopez · White','The b5 bishop pressures a knight that usually defends e5. That can force Black to spend time on the queenside.','Castle, protect e4 with Re1 and prepare c3 and d4. Keep a retreat square ready for the bishop.','Taking the knight does not automatically win e5. Check for a counterattack on e4 and any queen checks.'],
 indian:['Indian defences · Black','Against d4, the knight on f6 stops an easy e4. Black can then choose how to develop the bishops.','If you put the bishop on g7, compare …e5 and …c5 to hit the centre. Against a pawn on d5, find where your knight will go.','A locked centre with White pawns on d5 and e4 can allow kingside play. If the centre can open, protect the king before a wing attack.'],
 sicilian:['Sicilian Defence · White','Black’s c5 controls d4 from the flank. Opening the centre can give you activity in exchange for a central pawn.','Use the knight on f3 to support d4. After …cxd4, a knight recapture brings a piece into the centre.','Watch the c-file and the e4 pawn. Before launching a wing attack, calculate Black’s checks and the …d5 break.'],
 french:['French Defence · White','Black will challenge e4 with …d5. Choose whether to exchange, advance or defend the pawn.','If e5 closes the centre, hold d4 against …c5. That pawn is the base of the chain. A quieter choice is d3 and a King’s Indian Attack setup.','Watch for …Qb6 attacking d4 and b2 together. A central pawn can need defence more urgently than a kingside attack.'],
 scandi:['Scandinavian · White','Black attacks e4 immediately. After exd5, a queen recapture gives you a chance to develop with tempo.','If the queen is on d5, Nc3 can attack it. Put a pawn on d4 and finish developing while Black repositions the queen.','Chasing the queen with the same piece can waste the time you just won. Look for checks before pushing another pawn.'],
 caro:['Caro–Kann · White','Black prepares …d5 with a c-pawn ready to recapture. Decide whether you want space with e5 or an open centre.','In a closed structure, support d4 and watch for …c5. Develop the kingside so your king can leave the centre.','Black’s light-squared bishop can often escape to f5. Decide whether to challenge it or keep developing.'],
 alekhine:['Alekhine Defence · Black','Invite the e-pawn to advance by attacking it. The advanced pawn can become a target, but it gains time by chasing the knight.','Keep a safe retreat for the knight. Challenge e5 with …d6 and look at which central pawn supports it.','If White declines the chase, stop moving the knight and develop. If the centre opens, check your king first.'],
 kia:['King’s Indian Attack · White','The kingside is the e–h half of the board, on your right as White. Use d3 and Nd2 to hold e4, put a bishop on g2 and castle. The setup gives you choices.','If Black castles short and e5 can hold, e5 can drive a knight away from f6. Re1 vacates f1 so the d2 knight can swing towards the king. Only then consider h4–h5.','If Black trades on e4, check the open d-file first. If Black plays …c5 with …g6, consider c3 and d4. A wing attack takes time.'],
}
export function planKey(c){return c.id==='study-3dc5372d2e71ee9b'?'kia':c.id}
export function Plan({course:c,fen=c.fen}){
 const plan=plans[planKey(c)]
 if(!plan)return null
 return <details className="plan-box"><summary><Lightbulb size={16}/>How to play this opening <ChevronRight size={17}/></summary>
 <h4>{plan[0]}</h4><p><AnalysisText fen={fen} text={plan[1]}/></p><b>Build the plan</b><p><AnalysisText fen={fen} text={plan[2]}/></p><b>When to change course</b><p><AnalysisText fen={fen} text={plan[3]}/></p></details>
}
export function LastIdea({c,moves,note}){
 if(!moves.length)return null
 const b=new Chess(c.fen)
 for(const u of moves.slice(0,-1))b.move(u)
 return <MoveIdea fen={b.fen()} u={moves.at(-1)} note={note}/>
}
