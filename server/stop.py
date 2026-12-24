"""Close Tempo's window and server, and wait for them. Used by the installer and uninstaller."""
import os, socket, subprocess, time, urllib.request
from paths import DATA, PORT
def listening():
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(('127.0.0.1',PORT))==0
def close_window():
    """The browser keeps Tempo's profile locked while its window is open. Other windows are left alone."""
    script="""$p=Get-CimInstance Win32_Process -Filter "Name='msedge.exe' or Name='chrome.exe'" | Where-Object { $_.CommandLine -and ($_.CommandLine.Contains($env:TEMPO_DATA_FOLDER+'\\browser') -or $_.CommandLine.Contains($env:TEMPO_DATA_FOLDER+'\\chrome')) }
$p | ForEach-Object { $w=Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; if($w.MainWindowHandle -ne 0){ $null=$w.CloseMainWindow() } }
if($p){ Wait-Process -Id $p.ProcessId -Timeout 5 -ErrorAction SilentlyContinue; Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }"""
    subprocess.run(['powershell','-NoProfile','-Command',script],env={**os.environ,'TEMPO_DATA_FOLDER':str(DATA)},
        creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),timeout=30)
if __name__=='__main__':
    try:close_window()
    except (OSError,subprocess.SubprocessError):pass
    try:
        base=f'http://127.0.0.1:{PORT}/api/'
        if urllib.request.urlopen(base+'ping',timeout=3).read()==b'"tempo"':
            urllib.request.urlopen(urllib.request.Request(base+'stop',b'{}',{'X-Tempo':'local','Content-Type':'application/json'}),timeout=5).read()
            for _ in range(40):
                if not listening():break
                time.sleep(.25)
            time.sleep(2)  # Stockfish finishes its current position before closing.
    except OSError:pass
