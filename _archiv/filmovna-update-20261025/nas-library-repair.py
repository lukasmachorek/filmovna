import json, os, pathlib, shutil, subprocess, sys, tempfile
import yaml

ROOT = pathlib.Path('/DATA/AppData/filmovna')
JELLY = pathlib.Path('/var/lib/casaos/apps/jellyfin/docker-compose.yml')
FILM = pathlib.Path('/var/lib/casaos/apps/filmovna/docker-compose.yml')
def run(args):
    return subprocess.run(args,check=True,text=True,stdout=subprocess.PIPE,env={**os.environ,'AppID':'jellyfin','COMPOSE_PROGRESS':'plain'}).stdout
for path in [JELLY, FILM]:
    if path.exists():
        doc = yaml.safe_load(path.read_text())
        print(json.dumps({'config':str(path),'services':{k:{x:v.get(x) for x in ['image','build','user','volumes']} for k,v in doc['services'].items()}}),flush=True)
if sys.argv[1:] != ['deploy']:
    sys.exit(0)
doc = yaml.safe_load(JELLY.read_text())
resolved = json.loads(run(['docker','compose','-f',str(JELLY),'config','--format','json']))
actual = json.loads(run(['docker','inspect','jellyfin']))[0]
expected_mounts = {m['Destination']:m['Source'] for m in actual['Mounts']}
configured_mounts = {m['target']:m['source'] for m in resolved['services']['jellyfin']['volumes']}
if expected_mounts != configured_mounts or resolved['services']['jellyfin']['image'] != actual['Config']['Image']:
    raise SystemExit('Compose does not match the running Jellyfin container; unchanged.')
services = doc['services']
if list(services) != ['jellyfin']:
    raise SystemExit('Unexpected Jellyfin services; unchanged.')
service = services['jellyfin']
volumes = service.setdefault('volumes',[])
if any((v.get('target') if isinstance(v,dict) else v.split(':')[1]) == '/usb-hdd/movies' for v in volumes):
    raise SystemExit('Movies target already configured; unchanged.')
source = pathlib.Path('/mnt/usb-hdd/media/movies')
if source.resolve(strict=True) != source:
    raise SystemExit('Unexpected media path; unchanged.')
check = "import {Store} from '/app/server/storage.js';import {jellyfinHeaders} from '/app/server/providers.js';const s=new Store('/data');const r=await fetch(s.get('config').jellyfinUrl+'/Sessions',{headers:jellyfinHeaders(s.secret('jellyfinKey'))});if(!r.ok)throw Error('Session check failed');console.log((await r.json()).filter(x=>x.NowPlayingItem).length);s.close()"
active = int(run(['docker','exec','filmovna','node','--input-type=module','-e',check]).strip())
if active:
    raise SystemExit('Jellyfin playback active; no restart performed.')
backup = pathlib.Path(tempfile.mkdtemp(prefix='jellyfin-',dir=ROOT/'.backups'))
shutil.copy2(JELLY,backup/'docker-compose.yml')
volumes.append({'type':'bind','source':str(source),'target':'/usb-hdd/movies','read_only':True,'bind':{'create_host_path':False}})
JELLY.write_text(yaml.safe_dump(doc,allow_unicode=True,sort_keys=False))
run(['docker','compose','-f',str(JELLY),'config','--quiet'])
print('Jellyfin configuration backup: '+str(backup),flush=True)
print(run(['docker','compose','-f',str(JELLY),'up','-d','--no-build','--pull','never','jellyfin']),flush=True)
print('Movies mounted read-only at existing Jellyfin library path.',flush=True)
