"""Serial, incremental downloads of finished games from the Chess.com PubAPI."""
import base64, datetime, json, os, re, time
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit
import requests

ROOT = Path(__file__).resolve().parents[1]
# Personal data lives outside the program folder, so upgrades never touch it.
DATA = Path(os.environ.get('TEMPO_DATA') or Path(os.environ.get('LOCALAPPDATA') or Path.home()) / 'TempoChess')
CONFIG = DATA / 'config.json'
USERNAME = re.compile(r'[A-Za-z0-9_-]{3,25}')

def configured():
    """The saved Chess.com name, '' for PGN-only use, or None before first-run setup."""
    try: name = json.loads(CONFIG.read_text('utf-8'))['user']
    except (OSError, ValueError, KeyError, TypeError): return None
    return name.lower() if isinstance(name, str) and (not name or USERNAME.fullmatch(name)) else None

SETUP_DONE = configured() is not None
USER = configured() or ''
# Each account has separate games and training history. The prefix avoids reserved Windows names.
PROFILE = DATA / 'profiles' / ('chesscom-' + USER if USER else 'local')
HISTORY = PROFILE / 'history'
HISTORY.mkdir(exist_ok=True, parents=True)
BASE = f"https://api.chess.com/pub/player/{USER}/games/"
AGENT = 'TempoChess/1.0'
INTERVAL = 30
WATCH_INTERVAL = 10
WATCH_SECONDS = 3600
# Validators are kept only for successfully merged snapshots.
validators = {}
LINK = re.compile(r'\[Link "https://www\.chess\.com/game/(?:live/|daily/)?([a-zA-Z0-9-]+)"\]')
retry_at = 0

def stamp(name):
    path = HISTORY/name
    try: return int(path.read_text())
    except (OSError,ValueError): return 0

def write(path, text):
    temp = path.with_suffix('.tmp')
    temp.write_text(text, encoding='utf8')
    temp.replace(path)

def get(session, suffix, game=''):
    global retry_at
    if time.time() < retry_at:
        raise RuntimeError('Chess.com requested a pause. Tempo will retry automatically.')
    headers = {}
    if suffix in validators and (not game or isinstance(game,dict)):
        headers['If-None-Match'] = validators[suffix]
    response = session.get(BASE+suffix, params=game if isinstance(game,dict) else {'game':game} if game else None, headers=headers, timeout=(4,10))
    if response.status_code == 304: return None
    if response.status_code == 429:
        delay = response.headers.get('Retry-After','')
        retry_at = time.time()+max(90,int(delay) if delay.isdigit() else 300)
        raise RuntimeError('Chess.com rate limit reached. Tempo will retry automatically.')
    if response.status_code == 404 and suffix != 'archives': return None
    response.raise_for_status()
    return response

def find_player(name):
    """Return the canonical username, or None if Chess.com has no such player."""
    r = requests.get('https://api.chess.com/pub/player/'+name.lower(), headers={'User-Agent':AGENT}, timeout=(4,10))
    if r.status_code == 404: return None
    r.raise_for_status()
    return r.json()['username']

def picture(url):
    """Return a profile picture as a data URL, so the page never contacts another site."""
    parts = urlsplit(url or '')
    if parts.scheme != 'https' or parts.hostname != 'images.chesscomfiles.com': return ''
    try:
        with requests.get(url, headers={'User-Agent':AGENT}, timeout=(4,6), stream=True, allow_redirects=False) as r:
            kind = r.headers.get('Content-Type','').split(';')[0]
            if r.status_code != 200 or kind not in ('image/jpeg','image/png','image/gif','image/webp'): return ''
            data = r.raw.read(1_000_001, decode_content=True)
            return '' if len(data) > 1_000_000 else f'data:{kind};base64,'+base64.b64encode(data).decode()
    except requests.RequestException: return ''

@lru_cache(maxsize=64)
def preview(name):
    """Public details that help someone recognise their account. None if there is no such player."""
    root = 'https://api.chess.com/pub/player/'+name
    r = requests.get(root, headers={'User-Agent':AGENT}, timeout=(4,8))
    if r.status_code == 404: return None
    r.raise_for_status()
    player = r.json()
    ratings = {}
    try:
        stats = requests.get(root+'/stats', headers={'User-Agent':AGENT}, timeout=(4,8)).json()
        ratings = {k:stats['chess_'+k]['last']['rating'] for k in ('rapid','blitz','bullet') if stats.get('chess_'+k,{}).get('last')}
    except (requests.RequestException, ValueError, KeyError, TypeError): pass
    return dict(user=player['username'], url=player.get('url',''), online=player.get('last_online',0),
        ratings=ratings, picture=picture(player.get('avatar')))

def save_user(name):
    write(CONFIG, json.dumps({'user': name.lower()}))

def merge(dest, old, rows):
    """An older cached copy must never remove a game we already imported."""
    if not isinstance(rows,list): raise ValueError('Invalid monthly archive')
    by_url = {r['url']:r for r in old}
    before = len(by_url)
    for row in rows:
        if row.get('url') and row.get('end_time') and row.get('pgn'):
            by_url[row['url']] = row
    combined = sorted(by_url.values(),key=lambda r:r['end_time'])
    if combined == old: return 0,False
    write(dest,json.dumps(combined))
    return len(combined)-before,True

def live_suffix(control):
    if not re.fullmatch(r'[1-9]\d{0,4}(?:\+\d{1,4})?',str(control)):return None
    base,_,inc=str(control).partition('+')
    return f'live/{base}/{inc or "0"}'

def identities(rows):
    ids=set()
    for r in rows:
        ids.add(r['url'].split('/')[-1])
        if r.get('uuid'):ids.add(r['uuid'])
        # The time-control archive has the UUID only inside its PGN.
        elif (link:=LINK.search(r.get('pgn',''))):ids.add(link[1])
    return ids

def fetch(progress=print, full=False, target='',manual=False,watch=''):
    if not USER: raise RuntimeError('No Chess.com account is set up.')
    now = datetime.datetime.now(datetime.timezone.utc).date()
    current = now.strftime('%Y/%m')
    prev = (now.replace(day=1)-datetime.timedelta(days=1)).strftime('%Y/%m')
    history = full or time.time()-stamp('last_history') >= 86400
    added,changed,lag = 0,False,False
    with requests.Session() as session:
        session.headers['User-Agent'] = AGENT
        def month(suffix, recent=False):
            nonlocal added,changed,lag
            dest = HISTORY/(suffix.replace('/','-')+'.json')
            old = json.loads(dest.read_text('utf8')) if dest.exists() else []
            missing = []
            ids = identities(old) if recent else set()
            quick = recent and (manual or watch or target)
            if recent and not quick:
                # The PGN and JSON archives have separate publication caches.
                try:
                    pgn = get(session,suffix+'/pgn')
                    if pgn is not None:
                        missing = [i for i in LINK.findall(pgn.text) if i not in ids]
                except requests.RequestException:
                    pass  # The structured archive can still be available.
            hint = missing[0] if missing else ''
            if quick:
                # A cached monthly URL can lag behind the finished game, even with
                # If-None-Match. Ask for one snapshot per watch interval, including
                # the game ID if known. These query keys are cache hints, never
                # server-side filters. Still verify the returned records ourselves.
                hint={'check':int(time.time())//WATCH_INTERVAL}
                if target:hint['game']=target
            monthly_error=None
            r=None
            try:
                r = get(session,suffix,hint)
                rows = r.json()['games'] if r is not None else []
                rows=[g for g in rows if g.get('end_time') and g.get('pgn') and
                      not re.search(r'\[Result "\*"\]',g['pgn'])]
            except (requests.RequestException,ValueError,KeyError) as exc:
                if not recent:raise
                monthly_error=exc
                rows=[]
            other = None
            if recent:
                known = ids | identities(rows)
                control = watch or next((g.get('time_control') for g in reversed(old)
                    if g.get('time_class') in ('rapid','blitz','bullet')),None)
                if not watch and missing and any(i not in known for i in missing):
                    for block in pgn.text.split('[Event '):
                        link=LINK.search(block)
                        tc=re.search(r'\[TimeControl "([0-9+]+)"\]',block)
                        if link and link[1] not in known and tc:
                            control=tc[1]
                            break
                path=live_suffix(control)
                found = target in known if target else any(g['url'].split('/')[-1] not in ids and
                    (not watch or live_suffix(g.get('time_control'))==live_suffix(watch)) for g in rows if g.get('url'))
                if path and not found and (watch or manual or target or missing or not known.difference(ids)):
                    try:
                        other=get(session,path)
                        if other is not None:
                            extra=other.json()['games']
                            # Only take finished standard games from this UTC month.
                            # Prefer the richer monthly record when both feeds have it.
                            incoming=[]
                            for g in extra:
                                if not (g.get('end_time') and g.get('pgn') and g.get('url') and g.get('rules')=='chess'):continue
                                if g['url'].split('/')[-1] in known:continue
                                if datetime.datetime.fromtimestamp(g['end_time'],datetime.timezone.utc).strftime('%Y/%m')!=suffix:continue
                                if not re.search(r'\[Result "(?:1-0|0-1|1/2-1/2)"\]',g['pgn']):continue
                                incoming.append(g)
                            rows=rows+incoming
                            known.update(identities(incoming))
                    except (requests.RequestException,ValueError,KeyError):
                        other=None  # Monthly records are still usable.
                lag |= any(i not in known for i in missing)
            if monthly_error and not rows:raise monthly_error
            count,dirty = merge(dest,old,rows)
            if recent and r is not None and not monthly_error:
                etag=getattr(r,'headers',{}).get('ETag')
                if isinstance(etag,str):validators[suffix]=etag
            if other is not None:
                etag=getattr(other,'headers',{}).get('ETag')
                if isinstance(etag,str):validators[path]=etag
            added += count
            changed |= dirty
        month(current,True)
        if history or now.day <= 2:
            month(prev)
        if history:
            progress('Checking archive history')
            links = get(session,'archives').json()['archives']
            for link in reversed(links):
                suffix = link.removeprefix(BASE)
                if not re.fullmatch(r'\d{4}/\d{2}',suffix) or suffix in (current,prev):continue
                if not full and (HISTORY/(suffix.replace('/','-')+'.json')).exists():continue
                progress('Downloading '+suffix)
                month(suffix)
            write(HISTORY/'last_history',str(int(time.time())))
    write(HISTORY/'last_sync',str(int(time.time())))
    return dict(added=added,changed=changed,lag=lag)

if __name__=='__main__': print(fetch())
