import pathlib, shutil, subprocess, tempfile, os, json
ROOT=pathlib.Path('/DATA/AppData/filmovna')
STAGE=pathlib.Path('/home/pi/filmovna-update-20261025')
info=json.loads(subprocess.check_output(['docker','inspect','filmovna']))[0]
if info['State']['Status']!='running': raise SystemExit('Filmovna is not running')
backup=pathlib.Path(tempfile.mkdtemp(prefix='download-stats-',dir=ROOT/'.backups'))
files={'app.js':'public/app.js','styles.css':'public/styles.css','download-progress.test.js':'test/download-progress.test.js','README.md':'README.md'}
for source,target in files.items():
    dest=ROOT/target
    if dest.exists():
        (backup/target).parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(dest,backup/target)
    shutil.copy2(STAGE/source,dest)
subprocess.run(['docker','cp',str(ROOT/'public/app.js'),'filmovna:/app/public/.app-update.js'],check=True)
subprocess.run(['docker','cp',str(ROOT/'public/styles.css'),'filmovna:/app/public/.styles-update.css'],check=True)
subprocess.run(['docker','exec','--user','0','filmovna','node','--input-type=module','-e',"import {renameSync} from 'node:fs';renameSync('/app/public/.app-update.js','/app/public/app.js');renameSync('/app/public/.styles-update.css','/app/public/styles.css');"],check=True)
print('Live UI updated without restarting the download. Backup: '+str(backup),flush=True)
subprocess.run(['docker','compose','build','filmovna'],cwd=ROOT,check=True,env={**os.environ,'BUILDKIT_PROGRESS':'plain','COMPOSE_PROGRESS':'plain'})
print('Image updated for future recreation; the current container was not restarted.',flush=True)
