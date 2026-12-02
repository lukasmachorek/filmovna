import pathlib,subprocess,os,json,tempfile,shutil,sys,sqlite3
ROOT=pathlib.Path('/DATA/AppData/filmovna');STAGE=pathlib.Path('/home/pi/filmovna-update-20261025')
env={**os.environ,'BUILDKIT_PROGRESS':'plain','COMPOSE_PROGRESS':'plain'}
def run(args,capture=False):
 return subprocess.run(args,check=True,cwd=ROOT,env=env,text=True,stdout=subprocess.PIPE if capture else None).stdout
files={'index.js':'server/index.js','storage.js':'server/storage.js','providers.js':'server/providers.js','discovery.js':'server/discovery.js','discovery.test.js':'test/discovery.test.js','app.js':'public/app.js','styles.css':'public/styles.css','index.html':'public/index.html','package.json':'package.json','README.md':'README.md'}
if sys.argv[1:]==['prepare']:
 backup=pathlib.Path(tempfile.mkdtemp(prefix='discovery-',dir=ROOT/'.backups'))
 tag='filmovna:rollback-'+backup.name
 run(['docker','image','tag','filmovna:local',tag]);(backup/'image.txt').write_text(tag+'\n')
 # SQLite backup includes committed WAL changes without interrupting downloads.
 with sqlite3.connect(str(ROOT/'data/filmovna.sqlite')) as src,sqlite3.connect(str(backup/'filmovna.sqlite')) as dst:src.backup(dst)
 shutil.copy2(ROOT/'data/secret.key',backup/'secret.key');os.chmod(backup/'filmovna.sqlite',0o600)
 for source,target in files.items():
  dest=ROOT/target
  if dest.exists():
   (backup/target).parent.mkdir(parents=True,exist_ok=True);shutil.copy2(dest,backup/target)
  shutil.copy2(STAGE/source,dest)
 print('Backup: '+str(backup),flush=True)
 run(['docker','compose','config','--quiet'])
 run(['docker','compose','build','filmovna'])
 run(['docker','run','--rm','--network','none','--user','65534:65534','--cap-drop','ALL','--security-opt','no-new-privileges','-v',str(ROOT/'test')+':/app/test:ro','filmovna:local','node','--test','--test-concurrency=1','/app/test/core.test.js','/app/test/download-progress.test.js','/app/test/transfer.test.js','/app/test/discovery.test.js'])
elif sys.argv[1:]==['activate']:
 check="import {Store} from '/app/server/storage.js';const s=new Store('/data');console.log(JSON.stringify(s.jobs().map(j=>({id:j.id,status:j.status,bytes:j.bytes,total:j.total,refreshed:j.refreshed}))));s.close()"
 jobs=json.loads(run(['docker','exec','filmovna','node','--input-type=module','-e',check],True));print(json.dumps(jobs),flush=True)
 if any(j['status'] in ['queued','resolving','downloading','verifying','importing'] for j in jobs):raise SystemExit('Active jobs; keeping the current container running.')
 run(['docker','compose','up','-d','--no-build','--pull','never','filmovna'])
 print('Discovery activated.',flush=True)
else:raise SystemExit('Use prepare or activate')
