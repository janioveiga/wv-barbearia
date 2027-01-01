from pathlib import Path
import sys, shutil
base=Path(__file__).resolve().parent
out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
for nome in ['Inter.ttf','Barlow.ttf','inter-LICENSE.txt','barlowcondensed-LICENSE.txt']:
    shutil.copy(base.parent/'assets'/nome,out/nome)
shutil.copy(base/'index.html',out/'index.html')
shutil.copy(base.parent/'assets/corte-vega.png',out/'corte-vega.png')
app=(base.parent/'index.html').read_text()
import base64,json,re
logo='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 163 54"><path fill="#ffffff" fill-rule="evenodd" d="M0 1H13L21 36L30 1H43L28 53H14ZM46 1H78V12H58V22H75V32H58V42H78V53H46ZM119 17H107V14Q107 10 101 10Q95 10 95 16V38Q95 44 101 44Q108 44 108 38V32H101V22H119V50Q111 54 101 54Q83 54 83 38V16Q83 0 101 0Q119 0 119 15ZM121 53L136 1H149L163 53H150L148 43H136L134 53ZM138 33H146L142 14Z"/></svg>\n'
(out/'VEGA.svg').write_text(logo)
assets=base.parent/'assets'
shape=logo.split('>',1)[1].split('</svg>')[0]
art=(assets/'maquina.svg').read_text().replace((assets/'WV.svg').read_text().strip().split('>',1)[1].split('</svg>')[0],shape).replace('translate(42 230) scale(.33)','translate(40 230) scale(.28)')
assert shape in art
(out/'maquina.svg').write_text(art)
ico='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180"><rect width="180" height="180" rx="32" fill="#111"/><g transform="translate(9 63)">'+shape+'</g></svg>'
(out/'icone.svg').write_text(ico)
app=app.replace(json.dumps((assets/'WV.svg').read_text()),json.dumps(logo)).replace(json.dumps((assets/'maquina.svg').read_text()),json.dumps(art))
app=app.replace(base64.b64encode((assets/'icone.svg').read_bytes()).decode(),base64.b64encode(ico.encode()).decode())
app=re.sub(r'\bWV\b','VEGA',app)
assert json.dumps(logo) in app and json.dumps(art) in app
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
app=app.replace('Os avisos pelo WhatsApp ainda não estão ativos.', 'O envio de mensagens está desativado nesta demonstração.')
app=app.replace('Neste piloto, você pode salvar suas preferências.', 'Salve suas preferências de avisos.')
app=app.replace('A agenda local usa o catálogo fixo. Edite os serviços no protótipo avulso.', 'A agenda local usa um catálogo fixo.')
assert 'sb_publishable_' not in app and '.supabase.co' not in app
(out/'painel.html').write_text(app)
