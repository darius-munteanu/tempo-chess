import React,{useState,useRef,useEffect} from 'react'
import {ChartSpline,ScanSearch,ListChecks,Library,Target,History,Search,ArrowRight,CornerDownLeft,Crosshair,Swords} from 'lucide-react'
import {Modal,Dot,opp,fmtDate,result} from './ui'

export const pages=[
 ['play',Swords,'Play','Play on Chess.com and review the game here'],
 ['review',ChartSpline,'Game review','Go through the game move by move'],
 ['deep',ScanSearch,'My patterns','Deep review of repeated positions and patterns'],
 ['mistakes',ListChecks,'Mistakes','Retry errors from your games'],
 ['openings',Library,'Openings','Study an opening or test a line'],
 ['practice',Target,'Practice','Work on due and saved positions'],
 ['games',History,'Games','Search your archive or import PGN'],
 ['patterns',Crosshair,'Pattern training','Solve tactics in new positions']
]
export function currentPage(){
 const hash=location.hash.slice(1)
 return pages.some(([key])=>key===hash)?hash:'review'
}
export function currentGame(games){
 const id=location.hash.slice(1)
 const saved=history.state?.review
 if(saved&&(!id||id===saved.gid)&&games.some(g=>g.id===saved.gid))return saved
 const params=new URLSearchParams(location.search)
 const move=params.get('move')?.match(/^([1-9]\d{0,3})([wb])$/)
 if(move&&games.some(g=>g.id===id))return {gid:id,i:(Number(move[1])-1)*2+Number(move[2]==='b')}
 const hint=params.get('ideas')
 return {gid:games.find(g=>g.id===id)?.id||games[0]?.id,ideas:hint!==null&&/^\d+$/.test(hint)?Number(hint):null}
}
export function gameId(q){
 return q.trim().match(/^(?:(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:analysis\/)?game\/(?:live\/|daily\/)?)?(\d{5,16})(?:[\/?#].*)?$/i)?.[1]
}
export function indexGames(games){
 return games.map(g=>({...g,searchText:[g.w,g.b,g.name,g.eco,g.id,fmtDate(g.ts),g.kind,result(g)].join(' ').toLowerCase()}))
}
export function matchGames(data,query){
 const term=query.trim().toLowerCase(),id=gameId(term)
 if(!term)return data
 if(id)return data.filter(g=>g.id===id)
 const parts=term.split(/\s+/)
 return data.filter(g=>parts.every(p=>g.searchText.includes(p)))
}

export function QuickFind({data,close,go,open,archive,getGame}){
 const [q,search]=useState(''),[index,select]=useState(0)
 const active=useRef()
 const term=q.trim().toLowerCase()
 const games=matchGames(data,q)
 const actions=pages.filter(([k,I,name,detail])=>term?(name+' '+detail).toLowerCase().includes(term):['practice','mistakes','openings'].includes(k))
 const list=games.slice(0,term?7:3).map(g=>({
   key:g.id,title:g[opp(g.side)],subtitle:g.name.split(':')[0]+' · '+fmtDate(g.ts),
   icon:<Dot side={g.side}/>,suffix:<span className={'result '+result(g)}>{result(g)}</span>,run:()=>open(g.id)
 }))
 const id=gameId(q)
 if(id&&!games.length){
   list.push({key:'get',title:'Get game '+id,subtitle:'Check Chess.com now and wait for the finished result',icon:<Search size={17}/>,run:()=>getGame(id)})
 }else if(term&&(games.length>7||!games.length&&!actions.length)){
   list.push({key:'search',title:games.length?'See all '+games.length+' games':'Search the game archive',subtitle:q,icon:<Search size={17}/>,run:()=>archive(q)})
 }
 for(const [k,Icon,title,subtitle] of actions)list.push({key:k,title,subtitle,icon:<Icon size={18}/>,run:()=>go(k)})
 const selected=Math.min(index,list.length-1)
 useEffect(()=>{active.current?.scrollIntoView({block:'nearest'})},[selected,q])
 function run(item){close();item.run()}
 function key(e){
   if(e.key==='Enter'){e.preventDefault();run(list[selected])}
   if(['ArrowDown','ArrowUp'].includes(e.key)){
     e.preventDefault()
     select((selected+(e.key==='ArrowDown'?1:-1)+list.length)%list.length)
   }
 }
 return <Modal title="Quick find" close={close}>
 <div className="finder">
 <label className="search"><Search size={18}/><input data-initial-focus role="combobox" aria-label="Find a game or page" aria-controls="matches" aria-expanded="true" aria-activedescendant={'match-'+selected} placeholder="Find a game, paste a Chess.com link or open a page…" value={q} onChange={e=>{search(e.target.value);select(0)}} onKeyDown={key}/></label>
 <div className="finder-title">{id&&!games.length?'Get a missing game':term?games.length+' matching game'+(games.length===1?'':'s'):'Recent games and shortcuts'}</div>
 <div id="matches" role="listbox" aria-label="Search results">
 {list.map((item,i)=><button key={item.key} role="option" tabIndex={-1} id={'match-'+i} aria-selected={i===selected} ref={i===selected?active:null} onClick={()=>run(item)}>
 <span>{item.icon}</span><div className="grow"><b>{item.title}</b><small>{item.subtitle}</small></div>{item.suffix}<ArrowRight size={16}/>
 </button>)}
 </div>
 <div className="finder-help">↑ ↓ Choose <CornerDownLeft size={14}/> Open <kbd>Esc</kbd> Close</div>
 </div></Modal>
}
