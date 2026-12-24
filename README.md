# Tempo Chess

Free all-in-one app for chess improvements: free analysis, opening study, puzzles based on your mistakes. Integration with Chess.com and Lichess.

## Install

1. Download **Tempo-Setup** from the [latest release](https://github.com/darius-munteanu/tempo-chess/releases/latest). You need 64-bit Windows 10 or 11 with Microsoft Edge.
2. If Edge says it "isn't commonly downloaded", choose **⋯ → Keep**, then the arrow beside **Delete → Keep anyway**.

   <img src="docs/install-keep.png" alt="Edge downloads menu with Keep" width="400"> <img src="docs/install-keep-anyway.png" alt="Keep anyway under the Delete button" width="240">

3. Run it. If Windows shows "Windows protected your PC", choose **More info → Run anyway**.
4. Open **Tempo Chess** from the Start menu.
5. Type your Chess.com username and pick your profile, or choose **Log in with Chess.com**.

Tempo starts reviewing your games straight away. You can play while it works, and the game you just finished is always reviewed first. Updates install in the background, and Tempo tells you when to restart.

## What it does

![A game review in Tempo, with the board, key moves and accuracy](docs/review.png)

### Play, then analyse in one click

![A finished Chess.com game with an Analyse in Tempo button](docs/play.png)

Open **Play** to play on Chess.com inside Tempo, with ads removed and the cookie box answered with Reject All. When the game ends, press **Analyse in Tempo** and your review opens.

### Learn from your games

- **Free game analysis.** Every move is graded, from Brilliant to Blunder, with accuracy scores and the better move explained.
- **Puzzles from your own games.** Go back to real positions you played and find the move you missed.
- **Mistake practice.** See all your mistakes in one place and drill them.
- **Your line.** After a puzzle, move any piece to try your own idea and see what Stockfish thinks.
- **Openings.** Learn openings with short lessons, see how you do in each one, and practise the lines you play.
- **Lichess integration.** Find and import Lichess studies, look up moves in the Lichess opening explorer, and solve over 11,000 Lichess puzzles.

New games appear within seconds of finishing while Tempo is open. You can also import PGN files.

## AI coach

Press **Ask the coach** on any board to talk through the position. It explains Stockfish's moves in plain words. Ask what to do next, what your opponent is threatening, or "can I take that pawn?". Game reviews also have an **AI coach** tab for talking through the moves you played.

Install the AI coach from the bell in the top right and it understands questions in your own words. It's a 2.5 GB download that runs on your PC.

## Your data

Your games and practice history are saved on your PC in `%LOCALAPPDATA%\TempoChess`.

## Build from source

You need Node.js, Python 3.12 and, for the installer, [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.\installer\build.ps1 -SkipInstaller             # downloads Stockfish and builds the interface
.venv\Scripts\python -m unittest discover -s tests   # tests use a throwaway profile
.venv\Scripts\python server\server.py --app

.\installer\build.ps1                            # writes build\Tempo-Setup-<version>.exe
```

| Folder | Contents |
| --- | --- |
| `server` | Python server, game sync and analysis |
| `ui` | React interface |
| `extension` | Analyse in Tempo button and ad removal for the Tempo window |
| `assets` | Opening and puzzle data |
| `installer` | Build script and Windows installer |
| `tests` | Server tests |

Set `TEMPO_DATA` to use a different data folder. `server/build_reference.py` regenerates the opening samples in `assets`.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Tempo Chess is an independent project, separate from Chess.com and Lichess.
