from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
root = Path(__file__).resolve().parent
web = [p for p in Path('dist').rglob('*') if p.is_file()]
source = [p for p in Path('.').iterdir() if p.is_file() and (p.suffix in ['.py','.cmd','.mjs','.js','.css','.html','.md'] or p.name in ('package.json','package-lock.json'))]
source += [p for p in Path('public').rglob('*') if p.is_file()]
source += [p for p in Path('server').iterdir() if p.suffix in ['.mjs','.md','.html','.py'] or p.name=='config.example.json']
source += [Path(p) for p in ['Dockerfile','compose.yaml','.dockerignore','.gitignore','.gitattributes']]
run=web+[Path(p) for p in ['server/arena.mjs','server/private.mjs','server/assist.mjs','server/public-room.mjs','fan-rules.js','server/compute.mjs','server/thread.mjs','server/welcome.html','server/ARENA.md','server/coach.mjs','server/service.mjs','server/README.md','server/config.example.json','games.js','variants.js','chess.js','stones.js','launch.mjs','start-local.cmd','start-lan.cmd','package.json','README.md']]+[p for p in Path('node_modules/ws').rglob('*') if p.is_file()]
run += [p for p in Path('server/runtime').rglob('*.cjs') if p.is_file()]
source += [p for p in Path('deploy').iterdir() if p.is_file() and p.name in ('site.example.env','public.example.env','wanqi.conf','wanqi.service','wanqi-public.service','wanqi-publish.conf','wanqi-voice.service','wanqi-coach.service','pack.py','setup.md')]
for name,files,base in [('wanqi-web-v3.2.zip',web,Path('dist')),('wanqi-source-v3.2.zip',source,Path('.')),('wanqi-lan-v3.2.zip',run,Path('.'))]:
 with ZipFile(name,'w',ZIP_DEFLATED) as z:
  for p in files:
   assert root in p.resolve().parents and not any(x in str(p) for x in ['arena-data','.private','players.json']) and ('.env' not in str(p) or p in (Path('deploy/site.example.env'),Path('deploy/public.example.env')))
   if p.is_symlink():raise ValueError(p)
   z.write(p,p.relative_to(base))
 with ZipFile(name) as z:
  assert z.testzip() is None
  print(name,len(z.namelist()),Path(name).stat().st_size)
