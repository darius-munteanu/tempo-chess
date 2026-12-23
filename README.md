# Tempo Chess

Tempo downloads your public Chess.com games, reviews them with Stockfish on your own computer, and turns your mistakes into practice.

## Install

1. Download **Tempo-Setup** from the Releases page and run it. It needs 64-bit Windows 10 or 11, but no administrator rights.
2. Open **Tempo Chess** from the Start menu.
3. Enter your Chess.com username. No password is needed. You can also continue without an account and import PGN files.

Windows may show "Windows protected your PC" because the installer is not code-signed yet. Compare its SHA-256 checksum with the one in the release notes, then choose **More info → Run anyway**.

The first review of a large archive can take hours. You can use Tempo while it runs, and it continues from where it stopped.

## What it does

- **Game review** grades every move, compares the lines on the board and lets you retry key decisions.
- **My patterns** finds opening positions and setups you reach repeatedly, and the themes that cost you the most.
- **Mistakes** lists every graded error with filters, and trains them in sets.
- **Openings** has nine short courses, an explorer, your own saved lines and Lichess study import.
- **Practice** schedules spaced repetition from your games and includes 11,923 Lichess puzzles.
- **Games** syncs automatically about every 30 seconds while Tempo runs. Chess.com can take a while to publish a finished game.

Press **Ctrl+K** to find a game or page. Closing the window leaves Tempo running in the background. To stop it, select your initials, then **Shut down local server**. You can switch Chess.com accounts in the same place. Each account keeps separate games and history.

## Privacy

Games, analysis and training history stay in `%LOCALAPPDATA%\TempoChess`. The server only accepts connections from your own computer. Tempo contacts Chess.com to fetch public games. It contacts Lichess only when you import a study, sign in or use the live explorer. If you install the AI coach, it downloads from GitHub and Hugging Face. There is no telemetry.

## How scores work

Move accuracy uses the [Lichess win-chance formula](https://lichess.org/page/accuracy). A drop of 5 points is an inaccuracy, 10 is a mistake or missed win, and 20 is a blunder. The rating estimate is only an illustration. Scores will differ from Chess.com's.

## Optional AI coach

The coach works straight away using Stockfish's notes. To let a local model choose the most useful notes, select your initials, then **Install AI coach**. Tempo downloads about 2.5 GB: [Qwen3 4B Instruct 2507](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) and [llama.cpp](https://github.com/ggml-org/llama.cpp). It runs on your computer, using an NVIDIA, AMD or Intel graphics card if possible and the processor otherwise. You can pause, resume or remove it in the same place.

## Build from source

You need Node.js, Python 3.12 and, for the installer, [Inno Setup 6](https://jrsoftware.org/isinfo.php).

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.\build.ps1 -SkipInstaller                       # downloads Stockfish and builds the interface
.venv\Scripts\python -m unittest discover        # tests use a throwaway profile
.venv\Scripts\python server.py --app

.\build.ps1                                      # writes build\Tempo-Setup-<version>.exe
```

Set `TEMPO_DATA` to use a different data folder. `build_reference.py` regenerates the opening samples in `assets`.

## Licence

GPL-3.0-or-later. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Tempo Chess is not affiliated with Chess.com or Lichess.
