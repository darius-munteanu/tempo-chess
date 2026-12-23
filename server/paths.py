"""Where Tempo keeps its files. Standard library only, because the loading page needs it at once."""
import os
from pathlib import Path

PORT = 8771
ROOT = Path(__file__).resolve().parents[1]
# Personal data lives outside the program folder, so upgrades never touch it.
DATA = Path(os.environ.get('TEMPO_DATA') or Path(os.environ.get('LOCALAPPDATA') or Path.home()) / 'TempoChess')
CONFIG = DATA / 'config.json'
DATA.mkdir(parents=True, exist_ok=True)
