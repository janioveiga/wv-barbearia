from pathlib import Path
import base64,sys
p=Path(__file__).resolve().parent
app=(p.parent/'index.html').read_text()
assert 'window.WV_NUVEM=true' not in app and app.count('startWV()</script>')==1
assets=p.parent/'assets'
def encode(name):
    return 'data:'+('font/ttf' if name.endswith('ttf') else 'image/svg+xml')+';base64,'+base64.b64encode((assets/name).read_bytes()).decode()
cover=(p/'capa.html').read_text()
for name in ['Barlow.ttf','maquina.svg','WV.svg']:
    cover=cover.replace('@@'+name,encode(name))
assert '@@' not in cover
# A demonstração não lê dados do navegador de quem apresenta.
app=app.replace('localStorage.', 'memoriaDemo.').replace('<script>const icons=', '''<script>const memoriaDemo={getItem(){return null},setItem(){},removeItem(){}};const icons=''')
app=app.replace('<body>', '<body>'+cover).replace('startWV()</script>',(p/'visita.js').read_text()+'</script>')
app=app.replace('<meta charset="utf-8">','''<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'">''')
app=app.replace('WV Barbearia • Monte Carmelo','WV • Da agenda ao caixa')
alvo=Path(sys.argv[1] if len(sys.argv)>1 else 'WV-Demo.html')
assert alvo.name not in ('index.html','painel.html')
alvo.write_text(app)
