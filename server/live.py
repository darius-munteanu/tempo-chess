"""Pick up a finished game within seconds, before the cached public archives list it.

Reads the same public pages chess.com shows any visitor. These addresses are
undocumented and can change, so sync.py remains the source of truth and later
replaces each record with the official one. Unfinished games are never kept.
"""
import datetime, json, time
import chess, chess.pgn, requests
import sync

ARCHIVE='https://www.chess.com/callback/games/extended-archive'
GAME='https://www.chess.com/callback/live/game/'
PRESENCE='https://www.chess.com/callback/user/popup/'
FAST=5       # while the player is online, or a game is being watched
IDLE=30      # otherwise, and between presence checks
PAUSE=60     # first pause after a refusal, doubled up to PAUSE_MAX
PAUSE_MAX=180
TCN='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?'

class Refused(Exception):pass

def decode_moves(text):
    """chess.com's two-character moves. Values past 63 encode a promotion."""
    if len(text)%2:raise ValueError('Incomplete move list')
    for i in range(0,len(text),2):
        start=TCN.index(text[i])
        end=TCN.find(text[i+1])
        promotion=None
        if end<0:
            n='{~}(^)[_]@#$'.index(text[i+1])
            promotion=[chess.QUEEN,chess.KNIGHT,chess.ROOK,chess.BISHOP][n//3]
            end=start+(8 if start>=32 else -8)+n%3-1
        yield chess.Move(start,end,promotion)

def record(data):
    """A finished standard live game in the monthly archive's format, or None."""
    g=data['game']
    h=g['pgnHeaders']
    if g.get('isFinished') is not True or h.get('Result') not in ('1-0','0-1','1/2-1/2'):return None
    if not g.get('isLiveGame') or g.get('type')!='chess' or h.get('FEN',chess.STARTING_FEN)!=chess.STARTING_FEN:return None
    if not g.get('endTime') or not g.get('moveList'):return None
    if sync.USER not in (h['White'].lower(),h['Black'].lower()):return None
    game=chess.pgn.Game()
    for name in ('Event','Site','Date','White','Black','Result','ECO','WhiteElo','BlackElo','TimeControl','Termination'):
        if h.get(name) is not None:game.headers[name]=str(h[name])
    clocks=[int(t)/10 for t in (g.get('moveTimestamps') or '').split(',') if t]
    node=game
    board=game.board()
    for i,move in enumerate(decode_moves(g['moveList'])):
        move=board.parse_uci(move.uci())  # Checks legality and normalises castling.
        board.push(move)
        node=node.add_variation(move)
        if i<len(clocks):node.set_clock(clocks[i])
    control=str(h.get('TimeControl',''))
    base,_,inc=control.partition('+')
    pace=int(base)+40*int(inc or 0)
    return dict(url='https://www.chess.com/game/live/'+str(g['id']),uuid=g.get('uuid',''),pgn=str(game),
        end_time=int(g['endTime']),time_control=control,rules='chess',rated=bool(g.get('isRated')),
        time_class='bullet' if pace<180 else 'blitz' if pace<600 else 'rapid')

class Missing(Refused):
    """Chess.com has no page for this game yet. That is normal early in a game."""

class Pickup:
    def __init__(self):
        self.http=requests.Session()
        self.http.headers['User-Agent']=sync.AGENT
        self.ignored=set()
        self.unfinished=''  # The player's own game still in progress, if one was seen.
        self.missing={}  # When each unpublished game was first asked for.
        self.online=False
        self.presence_at=0
        self.pause=PAUSE

    def get(self,url,**params):
        r=self.http.get(url,params=params,timeout=(4,8),allow_redirects=False)
        # A block page can arrive with status 200, so insist on JSON.
        if r.status_code==404:raise Missing(404)
        if r.status_code!=200:raise Refused(r.status_code)
        try:return r.json()
        except ValueError:raise Refused('not JSON')

    def check(self,known,watching=False,target=''):
        """New finished records. `known` holds the archived game IDs."""
        if not watching and time.monotonic()-self.presence_at>=IDLE:
            self.online=self.get(PRESENCE+sync.USER).get('onlineStatus') not in ('offline',None)
            self.presence_at=time.monotonic()
        self.unfinished=''
        ids=[target] if target and target not in self.ignored else [str(g['id']) for g in self.get(ARCHIVE,locale='en',username=sync.USER,gameType='recent',page=1)['data'][:5] if g.get('isLive')]
        found=[]
        for gid in ids:
            if gid in known or gid in self.ignored:continue
            try:data=self.get(GAME+gid)
            except Missing:
                # Assume the open game is being played, so the coach stays locked. A wrong address gives up after an hour.
                if gid==target:
                    if time.monotonic()-self.missing.setdefault(gid,time.monotonic())<3600:self.unfinished=gid
                    else:self.ignored.add(gid)
                continue
            if data['game'].get('isFinished') is not True:
                names=[str(data['game'].get('pgnHeaders',{}).get(c,'')).lower() for c in ('White','Black')]
                if sync.USER in names:self.unfinished=gid
                continue
            try:row=record(data)
            except (ValueError,KeyError,IndexError):row=None
            if row:found.append(row)
            else:self.ignored.add(gid)  # A variant or unreadable. Leave it to the archive.
        return found

def store(rows):
    """Add records to their UTC month. An official record already there wins."""
    added=0
    for row in rows:
        month=datetime.datetime.fromtimestamp(row['end_time'],datetime.timezone.utc).strftime('%Y-%m')
        path=sync.HISTORY/(month+'.json')
        old=json.loads(path.read_text('utf8')) if path.exists() else []
        if any(g['url']==row['url'] for g in old):continue
        added+=sync.merge(path,old,[row])[0]
    return added
