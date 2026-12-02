import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = pathlib.Path('/DATA/AppData/filmovna').resolve(strict=True)
STAGE = pathlib.Path('/home/pi/filmovna-update-20261025').resolve(strict=True)

def run(args, capture=False):
    return subprocess.run(args, cwd=ROOT, check=True, text=True, stdout=subprocess.PIPE if capture else None).stdout

info = json.loads(run(['docker', 'inspect', 'filmovna'], True))[0]
mounts = {m['Destination']: m for m in info['Mounts']}
movies = pathlib.Path(mounts['/movies']['Source']).resolve(strict=True)
data = pathlib.Path(mounts['/data']['Source']).resolve(strict=True)
if ROOT != pathlib.Path('/DATA/AppData/filmovna') or data != ROOT / 'data' or movies != pathlib.Path('/mnt/usb-hdd/media/movies'):
    raise SystemExit('Unexpected paths; stopping without changes.')
if not mounts['/movies']['RW']:
    raise SystemExit('Movies mount is read-only; stopping without changes.')
owner = movies.stat()
print(json.dumps({'image': info['Config']['Image'], 'user': info['Config']['User'], 'moviesOwner': f'{owner.st_uid}:{owner.st_gid}', 'movies': str(movies), 'data': str(data)}), flush=True)
check = "import {Store} from '/app/server/storage.js';const s=new Store('/data');console.log(JSON.stringify({jobs:s.jobs().map(j=>({id:j.id,status:j.status})),connections:{prehraj:Boolean(s.secret('prehrajCookies')),tmdb:Boolean(s.secret('tmdbToken')),jellyfin:Boolean(s.secret('jellyfinKey'))}}));s.close()"
status = json.loads(run(['docker', 'exec', 'filmovna', 'node', '--input-type=module', '-e', check], True))
print(json.dumps(status), flush=True)
if any(j['status'] in ['resolving', 'downloading', 'verifying', 'importing'] for j in status['jobs']):
    raise SystemExit('A download is active. Wait before updating.')
if sys.argv[1:] != ['deploy']:
    raise SystemExit(0)
if os.geteuid() != 0:
    raise SystemExit('Run this repair with sudo.')
files = {'index.js': 'server/index.js', 'providers.js': 'server/providers.js', 'compose.yaml': 'compose.yaml', 'install.sh': 'scripts/install.sh', 'package.json': 'package.json', 'README.md': 'README.md', 'core.test.js': 'test/core.test.js', '.dockerignore': '.dockerignore'}
for source, target in files.items():
    if not (STAGE / source).is_file() or not (ROOT / target).parent.is_dir():
        raise SystemExit('Missing source or destination: ' + source)
(ROOT / '.backups').mkdir(exist_ok=True, mode=0o700)
backup = pathlib.Path(tempfile.mkdtemp(prefix='repair-', dir=ROOT / '.backups'))
for source, target in files.items():
    old = ROOT / target
    if old.exists():
        (backup / target).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(old, backup / target)
shutil.copy2(ROOT / '.env', backup / '.env')
print('Backup: ' + str(backup), flush=True)
run(['docker', 'stop', '--time', '180', 'filmovna'])
(backup / 'data').mkdir(mode=0o700)
for name in ['secret.key', 'filmovna.sqlite', 'filmovna.sqlite-wal', 'filmovna.sqlite-shm']:
    old = data / name
    if old.exists():
        shutil.copy2(old, backup / 'data' / name)
for source, target in files.items():
    shutil.copy2(STAGE / source, ROOT / target)
env_path = ROOT / '.env'
env = env_path.read_text()
for name, value in [('PUID', owner.st_uid), ('PGID', owner.st_gid)]:
    pattern = re.compile(r'^' + name + r'=.*$', re.M)
    env = pattern.sub(name + '=' + str(value), env) if pattern.search(env) else env.rstrip() + '\n' + name + '=' + str(value) + '\n'
env_path.write_text(env)
for current, dirs, names in os.walk(data, followlinks=False):
    os.chown(current, owner.st_uid, owner.st_gid, follow_symlinks=False)
    for name in dirs + names:
        os.chown(pathlib.Path(current) / name, owner.st_uid, owner.st_gid, follow_symlinks=False)
run(['bash', '-n', 'scripts/install.sh'])
run(['docker', 'compose', 'build', 'filmovna'])
run(['docker', 'compose', 'up', '-d', '--no-build', '--pull', 'never', 'filmovna'])
print('Repair deployed. Original film permissions were preserved.', flush=True)
