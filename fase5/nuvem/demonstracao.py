"""Prévia privada de instalação. Nenhum arquivo do banco é servido."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from instalar import montar,base
from previa import personalizar
from pathlib import Path
import json
cfg=json.loads((base/'exemplo-instalacao.json').read_text())
cfg.update(barbearia='VEGA',cor='#252525')
with TemporaryDirectory() as tmp:
    montar(cfg,Path(tmp))
    pasta=Path(tmp)/'site/fase5/nuvem'
    arquivos={'/'+nome:('image/png',(pasta/nome).read_bytes()) for nome in ['180.png','192.png','512.png']}
    arquivos['/app.webmanifest']=('application/manifest+json',(pasta/'app.webmanifest').read_bytes())
    arquivos['/instalar.js']=('text/javascript',(pasta/'instalar.js').read_bytes())
pagina=personalizar('VEGA','#252525','#151515')
pagina=pagina.replace('<title>','<link rel="manifest" href="/app.webmanifest"><link rel="apple-touch-icon" href="/180.png"><script defer src="/instalar.js"></script><title>',1)
pagina=pagina.replace('VEGA · Demonstração com exemplos fictícios','''Use dados fictícios · <button hidden id="instalar" aria-controls="ajuda-instalar" style="color:inherit;text-decoration:underline;min-height:38px">Instalar aplicativo</button><p hidden id="ajuda-instalar">No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início. No Chrome para Android, procure Instalar aplicativo no menu.</p>''')
arquivos['/']=('text/html; charset=utf-8',pagina.encode())
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        item=arquivos.get(urlsplit(self.path).path)
        if not item:return self.send_error(404)
        tipo,body=item
        self.send_response(200)
        self.send_header('Content-Type',tipo)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Content-Security-Policy',"default-src 'self'; connect-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src data: 'self'; font-src data:; base-uri 'none'; form-action 'none'")
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*args):pass
if __name__=='__main__':ThreadingHTTPServer(('0.0.0.0',3000),Handler).serve_forever()
