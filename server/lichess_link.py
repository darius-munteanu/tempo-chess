"""Optional, user-initiated Lichess sign-in. No password or permanent token is stored."""
import requests,threading,time,secrets,base64,hashlib,json,re,chess
from urllib.parse import urlencode
from fastapi import HTTPException
from fastapi.responses import RedirectResponse
import engine
from library import key

session={}
lock=threading.Lock()
client="tempo-local-chess-study"
headers={'User-Agent':'Tempo local chess study / 1.0'}
ready_at=0

def call(method,url,**args):
    global ready_at
    with lock:
        if time.time()<ready_at:raise HTTPException(429,'Lichess requested a pause. Retry in a minute.')
        try:
            r=requests.request(method,url,timeout=18,allow_redirects=False,headers={**headers,**args.pop('headers',{})},**args)
        except requests.RequestException:raise HTTPException(503,'Cannot reach Lichess. Your offline reference is still available.')
        if r.status_code==429:
            ready_at=time.time()+65
            raise HTTPException(429,'Lichess requested a pause. Retry in a minute.')
        return r

def login(port):
    verifier=secrets.token_urlsafe(56)
    state=secrets.token_urlsafe(30)
    digest=hashlib.sha256(verifier.encode()).digest()
    redirect=f'http://127.0.0.1:{port}/lichess/callback'
    session.update(pkce=(verifier,state,redirect,time.monotonic()))
    return {'url':'https://lichess.org/oauth?'+urlencode(dict(client_id=client,response_type='code',redirect_uri=redirect,
        state=state,code_challenge_method='S256',code_challenge=base64.urlsafe_b64encode(digest).decode().rstrip('=')))}

def callback(state:str='',code:str='',error:str=''):
    pkce=session.get('pkce')
    if not pkce or not secrets.compare_digest(pkce[1].encode(),state.encode()) or time.monotonic()-pkce[3]>600:
        raise HTTPException(400,'Invalid or expired request. Reconnect from Tempo.')
    session.pop('pkce',None)
    if error or not code:return RedirectResponse('/?auth=cancelled#openings',303)
    r=call('POST','https://lichess.org/api/token',data=dict(grant_type='authorization_code',code=code,code_verifier=pkce[0],client_id=client,redirect_uri=pkce[2]))
    if r.status_code!=200 or not r.json().get('access_token'):return RedirectResponse('/?auth=failed#openings',303)
    session['access']=r.json()['access_token']
    return RedirectResponse('/?auth=ok#openings',303)

def disconnect():
    token=session.pop('access',None)
    session.pop('pkce',None)
    if token:
        try:call('DELETE','https://lichess.org/api/token',headers={'Authorization':'Bearer '+token})
        except HTTPException:pass
    return True

def study_pgn(link):
    m=re.fullmatch(r'(?:https?://)?(?:www\.)?lichess\.org/study/([a-zA-Z0-9]{8})(?:/[a-zA-Z0-9]{8})?/?(?:[?#].*)?',link.strip())
    if not m:raise HTTPException(400,'Use a public lichess.org/study link or choose a PGN file.')
    r=call('GET',f'https://lichess.org/api/study/{m[1]}.pgn',params=dict(variations='true',comments='true',clocks='false'),stream=True)
    with r:
        if r.status_code!=200:raise HTTPException(400,'This study is unavailable. Try exporting the study PGN instead.')
        raw=bytearray()
        for block in r.iter_content(32768):
            raw.extend(block)
            if len(raw)>3500000:raise HTTPException(400,'Please export a smaller selection of chapters.')
        return raw.decode('utf-8-sig',errors='replace'),'https://lichess.org/study/'+m[1]

def search_studies(query):
    query=' '.join(str(query).split())[:80]
    if len(query)<2:return []
    if not session.get('access'):raise HTTPException(401,'Log in to Lichess to search studies.')
    r=call('GET','https://lichess.org/study/search',params=dict(q=query,order='popular'),headers={'Accept':'application/json'})
    try:
        if r.status_code!=200:raise ValueError()
        found=r.json()['paginator']['currentPageResults']
        # Lichess also matches chapters and topics. Put matching titles first.
        plain=lambda t:t.lower().replace('defence','defense').replace('-',' ')
        found.sort(key=lambda s:not all(w in plain(s['name']) for w in plain(query).split()))
        return [dict(id=s['id'],name=s['name'],likes=s.get('likes',0),owner=(s.get('owner') or {}).get('name',''),
                     updated=s.get('updatedAt',0)//1000) for s in found if s.get('visibility','public')=='public']
    except (ValueError,KeyError,TypeError):raise HTTPException(502,'Lichess search is unavailable. Paste a study link instead.')

def standard_moves(board,data):
    """Explorer represents castling as king-to-rook, even in standard chess."""
    return {board.parse_uci(u).uci():counts for u,counts in data.items()}

def live(board,pool,refresh=False):
    if pool not in ('rapid','masters'):raise HTTPException(400,'Choose rapid or masters.')
    k=key(board.fen())
    with engine.connect() as db:
        db.execute('create table if not exists live_cache(k text, pool text, created real, body text,primary key(k,pool))')
        stored=db.execute('select created,body from live_cache where k=? and pool=?',(k,pool)).fetchone()
        if stored and not refresh:return dict(data=standard_moves(board,json.loads(stored[1])),at=stored[0],cached=True)
        token=session.get('access')
        if not token and pool=='rapid':raise HTTPException(401,'Connect Lichess for live rapid results. Offline samples work without an account.')
        args=dict(fen=board.fen(),moves=18,topGames=0)
        if pool=='rapid':args.update(speeds='rapid',ratings='1000,1200,1400',recentGames=0)
        endpoint='lichess' if pool=='rapid' else 'masters'
        r=call('GET','https://explorer.lichess.org/'+endpoint,params=args,headers={'Authorization':'Bearer '+token} if token else {})
        if r.status_code in (401,403):
            if token:session.pop('access',None)
            raise HTTPException(401,'Lichess needs sign-in for this lookup. Connect from Openings.')
        if r.status_code!=200:raise HTTPException(502,'Explorer is unavailable for this position.')
        data=standard_moves(board,{m['uci']:[int(m[x]) for x in ('white','draws','black')] for m in r.json()['moves']})
        t=time.time()
        db.execute("insert or replace into live_cache values(?,?,?,?)",(k,pool,t,json.dumps(data)))
    return dict(data=data,at=t,cached=False)
