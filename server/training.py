from study import *
import datetime, random
def record(k,gid,ply,correct,move,hint=False):
    t=time.time()
    with connect() as db:
        db.execute('begin immediate')
        if hint or not move:
            db.execute("insert into practice_help values (?,?)",(t,'hint' if move else 'reveal'))
            correct=False
        prev=db.execute("select level from cards where k=?",(k,)).fetchone()
        level=min((prev[0] if prev else 0)+1,7) if correct else 0
        due=t+[600,86400,3*86400,7*86400,14*86400,30*86400,60*86400,90*86400][level]
        db.execute("insert into attempts values (?,?,?,?,?,?)",(t,k,gid,ply,int(correct),move))
        db.execute("""insert into cards(k,gid,ply,level,due) values (?,?,?,?,?) on conflict(k)
            do update set level=excluded.level,due=excluded.due,gid=excluded.gid,ply=excluded.ply""",(k,gid,ply,level,due))
    return due

def progress(gs,grades,attempts):
    rapid=[grades[g['id']] for g in gs.values() if g['kind']=='rapid' and grades.get(g['id'])]
    impact=Counter()
    for game in rapid[:30]:
        for r in game:
            if r['error']:impact[r['theme']]+=r['loss']
    theme=impact.most_common(1)[0][0] if impact else None
    def window(games):
        hits=[sum(r['grade']=='Blunder' and r['theme']==theme for r in game) for game in games]
        return dict(n=len(games),moves=sum(map(len,games)),affected=sum(n>0 for n in hits),
            hits=sum(hits),blunders=sum(r['grade']=='Blunder' for game in games for r in game))
    # Count the first attempt on each board, after earlier practice of the same theme.
    first=None; seen=set(); results=[]
    for t,k,gid,i,ok in attempts:
        if k in seen:continue
        seen.add(k)
        r=next((r for r in grades.get(gid) or [] if r['i']==i),None)
        if not r or not r['error'] or r['theme']!=theme:continue
        if first is None:first=t
        elif t-first>=86400:results.append(ok)
    return dict(theme=theme,recent=window(rapid[:30]),prior=window(rapid[30:60]),
                tested=len(results),passed=sum(results))

def daily_set(due,fresh,quiet):
    plan=[]; games=set(); boards=set()
    def take(pool,n,repeat=False):
        for c in pool:
            if n<=0 or len(plan)>=5:break
            k=key(c['fen'])
            if k in boards or (not repeat and c['gid'] in games):continue
            plan.append(c);games.add(c['gid']);boards.add(k);n-=1
    take(due,2)
    take(fresh,2)
    take(quiet,1)
    take(due+fresh+quiet,5)
    take(due+fresh+quiet,5,True)
    random.shuffle(plan)
    return plan

def schedule(gs,grades,ev):
    with connect() as db:
        cards={k:(gid,i,level,due,saved) for k,gid,i,level,due,saved in db.execute("select * from cards")}
        helped=dict(db.execute("select kind,count(*) from practice_help group by kind"))
        attempts=db.execute("select t,k,gid,ply,ok from attempts order by t").fetchall()
        history=db.execute("select t,ok from attempts union all select t,ok from study_log order by t desc").fetchall()
    today=datetime.date.today()
    daily=Counter(datetime.date.fromtimestamp(t) for t,ok in history)
    streak=int(today in daily)
    while today-datetime.timedelta(days=streak or 1) in daily:
        if not streak:streak=1
        streak+=1
    if today not in daily and streak:streak-=1
    due=[];saved=[];openings=[];tactics=[];other=[]; upcoming=[]
    def card(g,i,k):
        r=next((r for r in (grades.get(g['id']) or []) if r['i']==i),{})
        return {**ref(g,i),'theme':r.get('theme','Study position'),'phase':r.get('phase','Custom'),'loss':r.get('loss',0),'fen':g['moves'][i]['fen']}
    for k,(gid,i,l,d,s) in cards.items():
        if gid not in gs: continue
        c=dict(card(gs[gid],i,k),level=l,due=d)
        if s:saved.append(c)
        if d<=time.time(): due.append(c)
        else: upcoming.append(c)
    due.sort(key=lambda x:x['due'])
    stats=progress(gs,grades,attempts)
    counts=Counter(); best={}; quiet=[]
    for g,i,m,k in walk(gs.values()):
        if i<4 or k in cards or k not in ev:continue
        counts[k]+=1
    for j,g in enumerate(gs.values()):
        for r in grades.get(g['id']) or []:
            i=r['i'];m=g['moves'][i];k=key(m['fen'])
            if k in cards or k not in ev:continue
            if not r['error']:
                if (j<80 and i>=16 and r['grade'] in ('Best','Excellent','Good') and
                    20<r['prior']<80 and r['gap']<60 and ev[k]['san'] and
                    not any(x in ev[k]['san'][0] for x in 'x+#') and len(quiet)<200):
                    quiet.append(card(g,i,k))
                continue
            isopen=i<24 and counts[k]>1
            val=(min(36,r['loss'])+min(counts[k],12)*2+min(12,r['gap']/20))*(1+5/(1+j/22))
            if k in best and best[k][0]>=val:continue
            best[k]=(val,g,i,r,isopen)
    for k,(val,g,i,r,isopen) in sorted(best.items(),key=lambda p:-p[1][0]):
        dest=openings if isopen else tactics if r['gap']>=90 and r['loss']>=10 else other
        if len(dest)<40:dest.append(dict(card(g,i,k),n=counts[k]))
    fresh=sorted(openings+tactics+other,key=lambda c:(c['theme']==stats['theme'],c['ts'],c['loss']),reverse=True)
    random.shuffle(quiet)
    plan=daily_set(due,fresh,quiet)
    return dict(due=due,openings=openings,tactics=tactics,other=other,saved=saved,plan=plan,progress=stats,
        helped=helped,today=daily[today],total=len(history),success=sum(h[1] for h in history[:50]),streak=streak,
        upcoming=sorted(upcoming,key=lambda x:x['due'])[:20],
        week=[daily[today-datetime.timedelta(days=i)] for i in range(6,-1,-1)])
