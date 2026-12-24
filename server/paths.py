"""Where Tempo keeps its files. Standard library only, because the loading page needs it at once."""
import os
from pathlib import Path

PORT = 8771
ROOT = Path(__file__).resolve().parents[1]
# Installed copies live in <app>\versions\<number>, so an update can be added while Tempo runs.
APP = ROOT.parents[1] if ROOT.parent.name == 'versions' else ROOT
INSTALLED = (APP / 'unins000.exe').exists()
LAUNCH = APP / 'server' / 'server.py'
# Personal data lives outside the program folder, so upgrades never touch it.
DATA = Path(os.environ.get('TEMPO_DATA') or Path(os.environ.get('LOCALAPPDATA') or Path.home()) / 'TempoChess')
CONFIG = DATA / 'config.json'
# One fixed folder, because the browser remembers where the extension was loaded from.
EXTENSION = DATA / 'extension' if INSTALLED else ROOT / 'extension'
DATA.mkdir(parents=True, exist_ok=True)
