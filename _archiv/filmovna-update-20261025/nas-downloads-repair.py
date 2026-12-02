import json, os, pathlib, re, shutil, subprocess, tempfile
ROOT=pathlib.Path('/DATA/AppData/filmovna')
STAGE=pathlib.Path('/home/pi/filmovna-update-20261025')
def run(args):
    return subprocess.run(args,check=True,text=True,stdout=subprocess.PIPE,env={**os.environ,'COMPOSE_PROGRESS':'plain'},cwd=ROOT).stdout
info=json.loads(run(['docker','inspect','filmovna']))[0]
mounts={m['Destination']:m for m in info['Mounts']}
if mounts['/data']['Source'] != str(ROOT/'data') or mounts['/movies']['Source']!='/mnt/usb-hdd/media/movies':
    raise SystemExit('Unexpected mounts; unchanged.')
check="import {Store} from '/app/server/storage.js';const s=new Store('/data');console.log(s.jobs().filter(j=>['queued','resolving','downloading','verifying','importing'].includes(j.status)).length);s.close()"
if int(run(['docker','exec','filmovna','node','--input-type=module','-e',check])):
    raise SystemExit('Downloads pending; unchanged.')
old=ROOT/'data/downloads'
if old.is_symlink() or any(old.iterdir()):
    raise SystemExit('Existing download files present; unchanged.')
target=pathlib.Path('/mnt/usb-hdd/media/.filmovna-downloads')
if target.exists():
    raise SystemExit('Working folder already exists; unchanged.')
owner=pathlib.Path('/mnt/usb-hdd/media/movies').stat()
backup=pathlib.Path(tempfile.mkdtemp(prefix='downloads-',dir=ROOT/'.backups'))
for filename in ['compose.yaml','.env','scripts/install.sh','.env.example']:
    path=ROOT/filename
    if path.exists():
        (backup/filename).parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(path,backup/filename)
target.mkdir(mode=0o700)
os.chown(target,owner.st_uid,owner.st_gid)
env=(ROOT/'.env').read_text()
if re.search(r'^DOWNLOADS_PATH=',env,re.M):
    raise SystemExit('DOWNLOADS_PATH already configured; unchanged.')
(ROOT/'.env').write_text(env.rstrip()+'\nDOWNLOADS_PATH="'+str(target)+'"\n')
for source,dest in [('compose.yaml','compose.yaml'),('install.sh','scripts/install.sh'),('.env.example','.env.example')]:
    shutil.copy2(STAGE/source,ROOT/dest)
run(['bash','-n','scripts/install.sh'])
run(['docker','compose','config','--quiet'])
print('Downloads configuration backup: '+str(backup),flush=True)
print(run(['docker','compose','up','-d','--no-build','--pull','never','filmovna']),flush=True)
print('Working downloads use the USB disk.',flush=True)
