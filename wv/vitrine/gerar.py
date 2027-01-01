from pathlib import Path
import sys, shutil
base=Path(__file__).resolve().parent
out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
for nome in ['Inter.ttf','Barlow.ttf','maquina.svg','WV.svg','icone.png','inter-LICENSE.txt','barlowcondensed-LICENSE.txt']:
    shutil.copy(base.parent/'assets'/nome,out/nome)
shutil.copy(base/'index.html',out/'index.html')
app=(base.parent/'index.html').read_text()
assert 'window.WV_NUVEM=true' not in app and app.count('startWV()</script>')==1
app=app.replace('localStorage.', 'demoWV.').replace('<script>const icons=', '<script>const demoWV={getItem(){return null},setItem(){},removeItem(){}};const icons=')
app=app.replace('<meta charset="utf-8">','''<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">''')
app=app.replace('<body>','''<body><div style="background:#242424;color:white;display:flex;align-items:center;flex-wrap:wrap;justify-content:center;gap:4px 20px;padding:4px 12px;text-align:center;font-size:14px"><a href="./" style="padding:12px 0;color:white">Visão geral</a><span>Demonstração · Use dados fictícios</span><button onclick="location.reload()" style="color:white">Reiniciar</button></div>''')
app=app.replace('startWV()</script>',"""const entradaWV=location.hash.slice(1)
if(entradaWV==='reserva')role='Cliente'
if(entradaWV==='barbeiro')role='Barbeiro'
page=({agenda:1,clientes:2,metricas:3,ajustes:4,feedback:5})[entradaWV]||0
if(typeof page!=='number')page=0
if(page===3)metPeriod='Semana'
startWV()</script>""")
assert 'sb_publishable_' not in app and '.supabase.co' not in app
(out/'painel.html').write_text(app)
