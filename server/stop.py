"""Shut down a running Tempo server and wait for it. Used by the installer and uninstaller."""
import socket, time, urllib.request
PORT=8771
def listening():
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(('127.0.0.1',PORT))==0
if __name__=='__main__':
    try:
        base=f'http://127.0.0.1:{PORT}/api/'
        if urllib.request.urlopen(base+'ping',timeout=3).read()==b'"tempo"':
            urllib.request.urlopen(urllib.request.Request(base+'stop',b'{}',{'X-Tempo':'local','Content-Type':'application/json'}),timeout=5).read()
            for _ in range(40):
                if not listening():break
                time.sleep(.25)
            time.sleep(2)  # Stockfish finishes its current position before closing.
    except OSError:pass
