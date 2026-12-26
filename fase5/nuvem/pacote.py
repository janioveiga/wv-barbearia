"""Gera o pacote de acesso com apenas os dois parâmetros públicos do navegador."""
from pathlib import Path
import json, re, zipfile
base=Path(__file__).resolve().parent
cfg={}
for line in (base/'.env').read_text().splitlines():
    k,_,v=line.partition('=')
    if k in ('SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY'):
        cfg[k]=v.strip()
if not re.fullmatch('https://[a-z0-9]{20}\\.supabase\\.co',cfg['SUPABASE_URL']) or not re.fullmatch('sb_publishable_[a-zA-Z0-9_-]+',cfg['SUPABASE_PUBLISHABLE_KEY']):
    raise ValueError('Confira a configuração pública')
with zipfile.ZipFile(base.parents[1]/'WV-Equipe.zip','w',zipfile.ZIP_DEFLATED) as z:
    for nome in ['app.js','index.html','estilo.css','iniciar.mjs','ACESSO.txt','Iniciar.cmd']:
        z.write(base/nome,nome)
    z.writestr('servidor.mjs',(base/'servidor.mjs').read_text().replace('../../wv/assets/WV.svg','WV.svg').replace('../../wv/assets/Inter.ttf','Inter.ttf').replace('../../wv/painel.html','painel.html'))
    z.write(base.parents[1]/'wv/painel.html','painel.html')
    z.write(base.parents[1]/'wv/assets/WV.svg','WV.svg')
    for nome in ['Inter.ttf','inter-LICENSE.txt']:
        z.write(base.parents[1]/'wv/assets'/nome,nome)
    z.writestr('publico.json',json.dumps(cfg))
