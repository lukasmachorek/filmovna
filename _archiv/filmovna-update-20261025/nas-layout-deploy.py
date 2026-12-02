import pathlib,subprocess,os,shutil,tempfile,json,sys
ROOT=pathlib.Path('/DATA/AppData/filmovna');STAGE=pathlib.Path('/home/pi/filmovna-update-20261025')
def run(args,capture=False):return subprocess.run(args,cwd=ROOT,check=True,text=True,stdout=subprocess.PIPE if capture else None,env={**os.environ,'BUILDKIT_PROGRESS':'plain','COMPOSE_PROGRESS':'plain'}).stdout
if sys.argv[1:]==['prepare']:
 backup=pathlib.Path(tempfile.mkdtemp(prefix='layout-',dir=ROOT/'.backups'));tag='filmovna:rollback-'+backup.name
 run(['docker','image','tag','filmovna:local',tag]);(backup/'image.txt').write_text(tag)
 for name,target in {'app.js':'public/app.js','styles.css':'public/styles.css','package.json':'package.json','README.md':'README.md'}.items():
  dest=ROOT/target;(backup/target).parent.mkdir(exist_ok=True,parents=True);shutil.copy2(dest,backup/target);shutil.copy2(STAGE/name,dest)
 print('Backup: '+str(backup),flush=True);run(['docker','compose','build','filmovna'])
 run(['docker','run','--rm','--network','none','filmovna:local','node','--check','/app/public/app.js'])
elif sys.argv[1:]==['activate']:
 script="import {Store} from '/app/server/storage.js';const s=new Store('/data');console.log(JSON.stringify(s.jobs().filter(j=>['queued','resolving','downloading','verifying','importing'].includes(j.status)).map(j=>j.id)));s.close()"
 active=json.loads(run(['docker','exec','filmovna','node','--input-type=module','-e',script],True))
 if active:
  for name,target in [('app.js','/app/public/app.js'),('styles.css','/app/public/styles.css'),('package.json','/app/package.json')]:run(['docker','cp',str(STAGE/name),'filmovna:'+target])
  print('Static files updated without interrupting active downloads. New image is built for future recreation.',flush=True)
 else:run(['docker','compose','up','-d','--no-build','--pull','never','filmovna'])
else:raise SystemExit('Use prepare or activate')
