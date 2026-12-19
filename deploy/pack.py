"""Prepare an allowlisted, self-contained runtime. Run from the project root."""
import hashlib,os,tarfile
from pathlib import Path
base=Path.cwd().resolve()
out=base/'.release'
out.mkdir(exist_ok=True)
files=[Path(f) for f in ['package.json','games.js','chess.js','variants.js','stones.js','server/arena.mjs','server/private.mjs','server/compute.mjs','server/service.mjs','server/assist.mjs','server/public-room.mjs','fan-rules.js','server/thread.mjs','server/welcome.html']]
for root in ['node_modules/ws','dist','server/runtime']:
    files.extend(f for f in Path(root).rglob('*') if f.is_file())
assert Path('dist/index.html') in files and Path('node_modules/ws/index.js') in files
assert len(files)>65
assert len(set(files))==len(files)
with tarfile.open(out/'runtime.tar.gz','w:gz',compresslevel=5) as z:
    for f in sorted(files):
        assert not f.is_symlink() and f.resolve().is_relative_to(base)
        assert not any(c.startswith('.') or c in ('server-data','arena-data','vaults') for c in f.parts)
        assert not any(c in f.as_posix() for c in ('players.json','enter.txt','access.sha256','config.json','site.env','.pem','.key'))
        z.add(f,arcname=f.as_posix(),recursive=False)
print(len(files),'files; runtime archive sha256',hashlib.sha256((out/'runtime.tar.gz').read_bytes()).hexdigest())
