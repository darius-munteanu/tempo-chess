# Tempo Chess

Free all-in-one app for chess improvement: free analysis, opening study and puzzles based on your mistakes. Integrates with Chess.com and Lichess.

## Install

1. Download **Tempo-Setup** from the [latest release](https://github.com/darius-munteanu/tempo-chess/releases/latest) and run it. It needs 64-bit Windows 10 or 11.
2. Open **Tempo Chess** from the Start menu.
3. Type your Chess.com username and pick your profile when it appears. No password needed.

Windows may say "Windows protected your PC" because the installer isn't signed. Choose **More info → Run anyway**.

Your first review can take a while if you have a lot of games. You can use the app while it runs.

Updates download in the background. When **Update ready** appears at the top, click it and Tempo reopens on the new version.

## What it does

![A game review in Tempo, with the board, key moves and accuracy](docs/review.png)

### Play, then analyse in one click

![A finished Chess.com game with an Analyse in Tempo button](docs/play.png)

Open **Play** to play on Chess.com inside the Tempo window, using your normal account. When the game ends, press **Analyse in Tempo** and your review opens.

- **No adverts.** Chess.com's ads are hidden in the Tempo window. Your normal browser isn't changed.
- **Fair play.** Tempo never analyses a game in progress, and the coach is locked until it ends.

### Learn from your games

- **Free game analysis.** Every move is graded, from Brilliant to Blunder, with accuracy scores and the better move explained.
- **Puzzles from your own games.** Go back to real positions you played and find the move you missed.
- **Mistake practice.** See all your mistakes in one place and drill them. The ones you get wrong come back later.
- **Your line.** After a puzzle, move any piece to try your own idea and see what Stockfish thinks.
- **Openings.** Learn openings with short lessons, see how you do in each one, and practise the lines you play.
- **Lichess integration.** Find and import Lichess studies, look up moves in the Lichess opening explorer, and solve over 11,000 Lichess puzzles.

New games appear within seconds of finishing while Tempo is open. You can also import PGN files.

## AI coach

Press **Ask the coach** on any board to talk through the position. Ask what to do next, what your opponent is threatening, or "what if I play Nf3?". Game reviews also have an **AI coach** tab for talking through the moves you played.

It works straight away using Stockfish's notes. For better answers, open **Ask the coach** and click **Install AI coach**. This is a 2.5 GB download that runs on your PC.

## Privacy

Your games and practice history stay on your PC, in `%LOCALAPPDATA%\TempoChess`. There is no tracking. Tempo only goes online to get your games from Chess.com, use Lichess features, check GitHub for updates, or download the AI coach.

Tempo has its own Microsoft Edge window, so your Chess.com login there is separate from your normal browser. Tempo never sees your password.

Closing the window closes Tempo. An unfinished review carries on next time.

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

GPL-3.0-or-later. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Tempo Chess is not affiliated with Chess.com or Lichess.
