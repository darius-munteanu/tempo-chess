"""Import first in every test. Points Tempo at a throwaway profile with an invented player."""
import atexit, json, os, shutil, sys, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'server'))
USER='exampleplayer'
folder=tempfile.mkdtemp(prefix='tempo-test-')
atexit.register(shutil.rmtree,folder,True)
os.environ['TEMPO_DATA']=folder
(Path(folder)/'config.json').write_text(json.dumps({'user':USER}))

def record(moves,white=USER,black='opponent',n=1):
    result=moves.split()[-1]
    return dict(url=f'https://www.chess.com/game/live/{n}',end_time=1700000000+n,time_class='rapid',rules='chess',
        pgn=f'[White "{white}"]\n[Black "{black}"]\n[WhiteElo "1000"]\n[BlackElo "1000"]\n[Result "{result}"]\n[TimeControl "600"]\n\n{moves}')
