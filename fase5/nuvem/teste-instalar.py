import base64,re,tempfile,json,subprocess,sys
from pathlib import Path
from PIL import Image
base=Path(__file__).resolve().parent
cfg=json.loads((base/'exemplo-unidade.json').read_text())
cfg.update(dominio='alfa.example',cor='#352a88',faixa='#010203',inicio='08:00',fim='18:30',whatsapp='5538999999999',franquia=300)
with tempfile.TemporaryDirectory() as tmp:
    destino=Path(tmp)/'loja'
    def instalar(ok,**mudancas):
        p=subprocess.run([sys.executable,base/'instalar.py',destino],input=json.dumps(cfg|mudancas),text=True)
        assert (p.returncode==0)==ok
    for erro in [dict(dominio='loja.org/path'),dict(fim='08:20'),dict(franquia=-1),dict(cor='red'),dict(barbearia='<script>')]:
        instalar(False,**erro)
        assert not destino.exists()
    instalar(True)
    instalar(False)
    site=destino/'site/fase5/nuvem'
    assert json.loads((site/'app.webmanifest').read_text())['name']==cfg['barbearia']
    assert Image.open(site/'512.png').size==(512,512)
    assert cfg['whatsapp'] not in ''.join(p.read_text() for p in site.glob('*.js'))
    assert 'WV Barbearia' not in (destino/'site/wv/painel.html').read_text()
    carga=re.findall("cfg jsonb:=convert_from\\(decode\\('([a-zA-Z0-9+/=]+)'",(destino/'banco.sql').read_text())
    assert json.loads(base64.b64decode(carga[-1]))['turno']['start']==480
    subprocess.run(['node',base/'teste-pwa.mjs',site],check=True)
