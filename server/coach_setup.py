"""Download the optional coach model on request. Files are pinned by checksum, and downloads resume."""
import hashlib, shutil, threading, traceback, zipfile
import requests
import coach

FOLDER=coach.MODEL.parent
RUNTIME=('https://github.com/ggml-org/llama.cpp/releases/download/b13171/llama-b13171-bin-win-vulkan-x64.zip',
    39010051,'71436f810fce3195ce5f90603184cc14da31f5401c60d1624ef8c723ff74a0cd')
MODEL=('https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/a06e946bb6b655725eafa393f4a9745d460374c9/Qwen3-4B-Instruct-2507-Q4_K_M.gguf',
    2497281120,'3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597')
TOTAL=RUNTIME[1]+MODEL[1]
_guard=threading.Lock()
_cancel=threading.Event()
_state=dict(step='',done=0,error='')

class Cancelled(Exception):pass

def status():
    part=sum(p.stat().st_size for p in FOLDER.glob('*.part')) if not _state['step'] and FOLDER.exists() else 0
    return dict(_state,total=TOTAL,installed=coach.available(),partial=part>0)

def download(item,path,before):
    url,size,digest=item
    part=path.with_name(path.name+'.part')
    have=part.stat().st_size if part.exists() else 0
    if have>size:
        part.unlink();have=0
    if have<size:
        with requests.get(url,headers={'Range':f'bytes={have}-'} if have else {},stream=True,timeout=(10,60)) as r:
            r.raise_for_status()
            if have and r.status_code!=206:have=0  # The host ignored the range, so start again.
            with open(part,'ab' if have else 'wb') as f:
                for block in r.iter_content(1<<20):
                    if _cancel.is_set():raise Cancelled()
                    f.write(block)
                    have+=len(block)
                    _state['done']=before+have
    _state.update(step='Checking the download',done=before+size)
    with open(part,'rb') as f:actual=hashlib.file_digest(f,'sha256').hexdigest()
    if actual!=digest:
        part.unlink()
        raise RuntimeError('The download was damaged. Please try again.')
    part.replace(path)

def install():
    try:
        FOLDER.mkdir(parents=True,exist_ok=True)
        have=sum(p.stat().st_size for p in FOLDER.glob('*.part'))
        if shutil.disk_usage(FOLDER).free<TOTAL-have+500_000_000:
            raise RuntimeError('Not enough disk space. The coach needs about 3 GB free.')
        if not coach.SERVER.exists():
            archive=FOLDER/'runtime.zip'
            download(RUNTIME,archive,0)
            fresh=FOLDER/'llama.new'
            shutil.rmtree(fresh,ignore_errors=True)
            with zipfile.ZipFile(archive) as z:z.extractall(fresh)
            shutil.rmtree(coach.SERVER.parent,ignore_errors=True)
            fresh.replace(coach.SERVER.parent)
            archive.unlink()
        if not coach.MODEL.exists():
            _state.update(step='Downloading',done=RUNTIME[1])
            download(MODEL,coach.MODEL,RUNTIME[1])
        _state.update(step='Starting the coach',done=TOTAL)
        coach.verify()
    except Cancelled:pass
    except requests.RequestException:
        traceback.print_exc()
        _state['error']='The download was interrupted. Check your connection, then resume.'
    except Exception as e:
        traceback.print_exc()
        _state['error']=str(e)[:200]
    finally:
        _state['step']=''
        _guard.release()

def begin():
    if not _guard.acquire(False):return False
    _cancel.clear()
    _state.update(step='Downloading',done=0,error='')
    threading.Thread(target=install,daemon=True).start()
    return True

def cancel():
    _cancel.set()

def remove():
    """Delete the model, runtime and any partial downloads."""
    if not _guard.acquire(False):return False
    try:
        coach.release(True)
        for p in [coach.MODEL,*FOLDER.glob('*.part'),FOLDER/'runtime.zip']:p.unlink(missing_ok=True)
        for p in (coach.SERVER.parent,FOLDER/'llama.new'):shutil.rmtree(p,ignore_errors=True)
        _state.update(done=0,error='')
        return True
    finally:_guard.release()
