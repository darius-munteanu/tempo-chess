# Tempo Chess

Free analysis for your Chess.com games. Tempo reviews every game with Stockfish on your own PC, then helps you practise the moves you got wrong.

## Install

1. Download **Tempo-Setup** from the [latest release](https://github.com/darius-munteanu/tempo-public/releases/latest) and run it. It needs 64-bit Windows 10 or 11.
2. Open **Tempo Chess** from the Start menu.
3. Type your Chess.com username and pick your profile when it appears. No password needed.

Windows may say "Windows protected your PC" because the installer isn't signed. Choose **More info → Run anyway**.

Your first review can take a while if you have a lot of games. You can use the app while it runs.

## What it does

![A game review in Tempo, with the board, key moves and accuracy](docs/review.png)

- **Free game analysis.** Every move is graded, from Brilliant to Blunder, with accuracy scores and the better move explained.
- **Puzzles from your own games.** Go back to real positions you played and find the move you missed.
- **Mistake practice.** See all your mistakes in one place and drill them. The ones you get wrong come back later.
- **Openings.** Learn openings with short lessons, see how you do in each one, and practise the lines you play.
- **Lichess integration.** Import Lichess studies, look up moves in the Lichess opening explorer, and solve over 11,000 Lichess puzzles.

New games are added automatically while Tempo is running. You can also import PGN files.

## AI coach

Every game review has an **AI coach** tab where you can talk through your moves. Ask why a move was bad, or what would have happened if you'd played something else.

It works straight away using Stockfish's notes. For better answers, click **Install AI coach** in the top right. This is a 2.5 GB download that runs on your PC.

## Privacy

Your games and practice history stay on your PC, in `%LOCALAPPDATA%\TempoChess`. There is no tracking. Tempo only goes online to get your games from Chess.com, use Lichess features, or download the AI coach.

Closing the window leaves Tempo running in the background. To stop it, click your initials and choose **Shut down local server**.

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
| `assets` | Opening and puzzle data |
| `installer` | Build script and Windows installer |
| `tests` | Server tests |

Set `TEMPO_DATA` to use a different data folder. `server/build_reference.py` regenerates the opening samples in `assets`.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Tempo Chess is not affiliated with Chess.com or Lichess.
