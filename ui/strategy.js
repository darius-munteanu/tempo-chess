import {openingLessons} from './openingLessons.js'
import {Chess} from 'chess.js'
export const green='#50e5bb',red='#ff8176',gold='#ffcf5c',blue='#8bc7ff'
export const who=s=>s==='w'?'White':'Black'
export const other=s=>s==='w'?'b':'w'
const value={p:1,n:3,b:3,r:5,q:9,k:40}
const noun={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'}
const dx=(a,b)=>Math.abs(a.charCodeAt(0)-b.charCodeAt(0))
const dy=(a,b)=>Math.abs(+a[1]-b[1])
const centre=['d4','e4','d5','e5']
const all=b=>b.board().flat().filter(Boolean)
export function playFrames(fen,line=[]){
 const b=new Chess(fen),arr=[]
 for(const move of line){
  try{arr.push(b.move(move))}catch{break}
 }
 return arr
}
function openings(b,m){
 const t=new Chess(m.after)
 const team=m.color
 const ps=all(t)
 const opp=other(team)
 const changed=ps.filter(p=>p.color===team&&p.type!=='k'&&p.square!==m.to&&t.attackers(p.square,team).includes(m.to)&&!b.attackers(p.square,team).includes(m.from))
 const shield=changed.find(p=>t.isAttacked(p.square,opp))
 const move=m.san
 if(m.san.includes('#'))return 'Finish the attack'
 if(b.inCheck())return 'Get out of check first'
 if(m.san.includes('+'))return 'Use a forcing check'
 if(m.captured)return 'Calculate the exchange on '+m.to
 if(shield)return 'Reinforce the '+noun[shield.type]+' on '+shield.square
 if(move.startsWith('O-O'))return 'Secure the king'
 if(m.piece==='p'&&centre.includes(m.to))return 'Fight for the centre'
 if(m.piece==='p'&&ps.some(p=>p.type==='p'&&p.color===opp&&t.attackers(p.square,team).includes(m.to)))return 'Challenge the pawn chain'
 if(m.piece==='n'&&'3456'.includes(m.to[1]))return 'Activate the knight'
 if(m.piece==='b')return 'Improve the bishop'
 if(m.piece==='r')return 'Find a job for the rook'
 if(m.piece==='k')return 'Improve the king'
 if(m.piece==='q')return 'Reposition the queen'
 return 'Change the pawn structure'
}
export function moveHeadline(m){return openings(new Chess(m.before),m)}

function squaresMap(b,ps,s,them){
 const cells=centre.map(sq=>{
   const mine=b.attackers(sq,s),enemy=b.attackers(sq,them),occupant=b.get(sq)
   return {sq,mine,enemy,occupant,c:mine.length>enemy.length?green:mine.length<enemy.length?red:gold}
 })
 const contact=cells.filter(x=>x.occupant).sort((a,b)=>b.mine.length+b.enemy.length-a.mine.length-a.enemy.length)
 const focus=contact[0]||[...cells].sort((a,b)=>b.mine.length+b.enemy.length-a.mine.length-a.enemy.length)[0]
 const label=focus.occupant?who(focus.occupant.color)+' has a '+noun[focus.occupant.type]+' on '+focus.sq:focus.sq+' is empty'
 const ds=focus.occupant?.color===s?focus.mine:focus.enemy
 const info=focus.occupant&&ds.length?' It is defended from '+ds.join(', ')+'.':''
 return {title:'Centre',summary:label+'.'+info+' Count pressure before pushing a pawn. A pinned defender may be unable to move.',cells,marks:cells.map(x=>[x.sq,x.c]),arrows:[...focus.mine.map(p=>[p+focus.sq,green]),...focus.enemy.map(p=>[p+focus.sq,red])]}
}

function knightMap(b,ps,s,them,moves){
 const knights=ps.filter(p=>p.color===s&&p.type==='n')
 if(!knights.length)return null
 const jumps=moves.filter(m=>m.piece==='n'&&!m.captured)
 const candidates=[...jumps.map(m=>[m.from,m.to]),...knights.map(p=>[p.square,p.square])]
 const scores=candidates.map(([from,to])=>{
   const guards=b.attackers(to,s).filter(q=>b.get(q).type==='p')
   const challengers=ps.filter(p=>p.type==='p'&&p.color===them&&dx(p.square,to)===1&&(them==='b'?+p.square[1]>+to[1]:+p.square[1]<+to[1]))
   const hit=challengers.some(p=>dy(p.square,to)===1)
   const forward=s==='w'?+to[1]:9-Number(to[1])
   const score=(guards.length?6:0)+(challengers.length?0:4)+(hit?-15:0)+(centre.includes(to)?5:0)+(forward>=4&&forward<=6?4:0)+(from===to?1:0)-(b.isAttacked(to,them)?2:0)
   return {from,to,guards,challengers,hit,score,forward}
 }).sort((a,b)=>b.score-a.score)
 const x=scores[0]
 if(!x)return null
 const stay=x.from===x.to
 const solid=x.forward>=4&&x.guards.length&&!x.challengers.length
 const post=solid?'A possible outpost. ':x.hit?'An enemy pawn already attacks this square. ':''
 const target=stay?'The knight is on '+x.to+'. ':'Consider the route '+x.from+'–'+x.to+'. '
 const defended=x.guards.length?'A pawn on '+x.guards[0]+' guards it. ':'It has no support from a pawn. '
 const risk=x.challengers.length?'The '+x.challengers.map(p=>p.square).join(' and ')+' pawn'+(x.challengers.length>1?'s':'')+' could challenge it if the way is clear.':'No enemy pawn on an adjacent file can chase it by advancing.'
 const arrows=[...(stay?[]:[[x.from+x.to,gold]]),...x.guards.map(p=>[p+x.to,green,true])]
 const before=ps.find(p=>p.square===x.from)
 let trap=''
 if(!stay&&before){
   const after=new Chess(b.fen());after.move(x.from+x.to)
   const exposed=ps.find(p=>p.color===s&&value[p.type]>=3&&p.square!==x.from&&after.isAttacked(p.square,them)&&!b.isAttacked(p.square,them)&&!after.isAttacked(p.square,s))
   if(exposed){
     const hunter=after.attackers(exposed.square,them)[0]
     trap=' First protect the '+noun[exposed.type]+' on '+exposed.square+'. Moving the knight uncovers an attack from '+hunter+'.'
     arrows.push([hunter+exposed.square,red,true])
   }
 }
 return {title:'Outposts',summary:target+post+defended+risk+trap+(trap?'':' Check what the knight leaves behind.'),marks:[[x.to,gold],...x.challengers.map(p=>[p.square,red])],arrows}
}
function safety(b,ps,s,them,moves){
 const k=ps.find(p=>p.type==='k'&&p.color===them)?.square
 if(!k)return null
 const checks=moves.filter(m=>m.san.includes('+')||m.san.includes('#'))
 const cover=ps.filter(p=>p.color===them&&p.type==='p'&&dx(k,p.square)<=1&&dy(k,p.square)===1)
 const involved=ps.filter(p=>p.color===s&&!['k','p'].includes(p.type)&&cover.some(t=>b.attackers(t.square,s).includes(p.square)))
 const summary=who(them)+'’s king is on '+k+'. '+(cover.length?'Nearby pawns on '+cover.map(p=>p.square).join(', ')+'. ':'There is little pawn cover. ')+(checks.length?'Legal checks include '+checks.slice(0,4).map(m=>m.san).join(', ')+'. Calculate the reply and a second threat before sacrificing.':'No check is available. Improve a piece or open a line before trying to attack.')
 return {title:'King safety',summary,marks:[[k,red],...cover.map(p=>[p.square,gold]),...involved.map(p=>[p.square,green])],arrows:checks.slice(0,3).map(m=>[m.lan,green])}
}
function loose(b,ps,s,them){
 const targets=ps.filter(p=>!['p','k'].includes(p.type)&&!b.isAttacked(p.square,p.color))
 const sorted=targets.sort((a,c)=>Number(b.isAttacked(c.square,other(c.color)))-Number(b.isAttacked(a.square,other(a.color)))||value[c.type]-value[a.type])
 const show=sorted.slice(0,6)
 const describe=p=>who(p.color)+' '+noun[p.type]+' on '+p.square
 const top=show[0],arrows=[]
 if(top)for(const sq of b.attackers(top.square,other(top.color)))arrows.push([sq+top.square,top.color===s?red:green])
 return {title:'Loose pieces',summary:show.length?'Undefended pieces include '+show.map(describe).join(', ')+'. '+(arrows.length?'The first is under attack. Look for a forcing reply before taking it.':'They are not under direct attack. Look for a check that also attacks a loose piece.'):'All non-pawn pieces except kings have at least one geometric defender. Can you distract a defender with a check?',marks:show.map(p=>[p.square,p.color===s?red:green]),arrows}
}
function breaksMap(b,ps,s,them,moves){
 const options=moves.filter(m=>m.piece==='p'&&!m.captured&&!m.promotion).map(m=>{
   const t=new Chess(m.after)
   const hits=ps.filter(p=>p.color===them&&p.type==='p'&&t.attackers(p.square,s).includes(m.to))
   return {m,hits}
 }).filter(t=>t.hits.length).sort((a,b)=>b.hits.length-a.hits.length)
 if(!options.length)return null
 const {m,hits}=options[0]
 return {title:'Pawn breaks',summary:m.san+' challenges '+hits.map(p=>p.square).join(' and ')+'. Work out which file opens if the pawns trade. Check the square you leave behind and ask which rook can use the new file first.',marks:hits.map(p=>[p.square,red]),arrows:[[m.lan,gold],...hits.map(p=>[m.to+p.square,green,true])]}
}
function filesMap(b,ps,s,them){
 const rooks=ps.filter(p=>p.color===s&&p.type==='r')
 if(!rooks.length)return null
 const files=[...'abcdefgh'].filter(f=>!ps.some(p=>p.type==='p'&&p.color===s&&p.square[0]===f))
 const open=files.filter(f=>!ps.some(p=>p.type==='p'&&p.square[0]===f))
 const semi=files.filter(f=>!open.includes(f))
 const file=rooks.find(p=>files.includes(p.square[0]))?.square[0]||open[0]||semi[0]
 const marks=file?[...Array(8)].map((_,i)=>[file+(i+1),gold]):[]
 return {title:'Rook files',summary:(open.length?'Open files · '+open.join(', ')+'. ':'No fully open file. ')+(semi.length?'Half-open for '+who(s)+' · '+semi.join(', ')+'. ':'')+(file?'Look down the '+file+'-file. What blocks a rook from entering the seventh rank or reaching an enemy pawn?':'Choose which pawn exchange would activate a rook without exposing your king.'),marks,arrows:[]}
}
export function inspectPosition(fen){
 const b=new Chess(fen),ps=all(b),s=b.turn(),them=other(s)
 const moves=b.moves({verbose:true})
 const args=[b,ps,s,them,moves]
 return {s,them,terminal:b.isGameOver(),mate:b.isCheckmate(),check:b.inCheck(),moves,
     themes:[squaresMap,knightMap,safety,loose,breaksMap,filesMap].map(fn=>fn(...args)).filter(Boolean)}
}
export function forcingMoves(moves){
 const rating=m=>(m.san.includes('#')?100:m.san.includes('+')?25:0)+(m.captured?value[m.captured]*2:0)
 return [...moves].sort((a,b)=>rating(b)-rating(a))
}


// Original annotated examples. Match the position and castling rights, including transpositions.
const patterns=openingLessons(green,red,gold,blue)
export function caseStudy(fen){
 const p=patterns.find(x=>fen.split(' ').slice(0,4).join(' ')===x.fen)
 if(!p)return null
 return {...p,cards:p.cards.map(c=>({...c,moves:c.line.split(' ')}))}
}
