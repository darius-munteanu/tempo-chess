"""Starts the newest installed version. Shortcuts point here, so they survive updates."""
import runpy, sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
root=HERE.parent/'versions'/(HERE.parent/'current.txt').read_text().strip()
sys.path[:]=[str(root/'server'),str(root/'packages')]+[p for p in sys.path if Path(p).resolve() not in (HERE,HERE.parent/'packages')]
runpy.run_path(str(root/'server'/Path(__file__).name),run_name='__main__')
