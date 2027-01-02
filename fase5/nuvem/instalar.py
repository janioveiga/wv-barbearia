"""Prepara uma instalação privada, sem conexão ao banco nem publicação."""
import base64,json,os,re,shutil,sys,tempfile
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageOps
from unidade import gerar,base
from previa import estilo

def hora(valor):
    if not re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]',valor):
        raise ValueError('Hora inválida.')
    return int(valor[:2])*60+int(valor[3:])

def montar(c,raiz):
    dominio=c.pop('dominio')
    if not re.fullmatch(r'(?=.{4,246}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}',dominio):
        raise ValueError('Informe o domínio sem protocolo ou caminho.')
    inicio,fim=hora(c.pop('inicio')),hora(c.pop('fim'))
    tel=c.pop('whatsapp')
    limite=c.pop('franquia')
    if not re.fullmatch('55[1-9][0-9]{9,10}',tel) or type(limite)!=int or not 0<=limite<=100000:
        raise ValueError('Confira o número com 55 e DDD e a franquia mensal.')
    logo=c.pop('logo',None)
    nome=c['barbearia']
    if not re.fullmatch(r'[\w À-ÿ.\-]{1,60}',nome) or not any(x.isalnum() for x in nome):
        raise ValueError('Nome inválido.')
    cor=c.get('cor','#202020')
    faixa=c.get('faixa','#101010')
    css='header{'+estilo(faixa)+'}form button,body button.primary{'+estilo(cor)+'}'
    sql=gerar(c,inicio=inicio,fim=fim)
    (raiz/'banco.sql').write_text(sql)
    (raiz/'operacao.txt').write_text(f'{nome}\nhttps://{dominio}\nWhatsApp +{tel}\nFranquia planejada de {limite} avisos pagos por mês. Envios bloqueados até validar número, consentimentos, tarifa e orçamento.\n')
    site=raiz/'site'
    app=site/'fase5/nuvem'
    assets=site/'wv/assets'
    for p in [app,assets]: p.mkdir(parents=True)
    for item in ['Inter.ttf','inter-LICENSE.txt','lucide-LICENSE.txt']:
        shutil.copy(base/'../../wv/assets'/item,assets)
    img=Image.new('RGB',(512,512),faixa)
    sigla=''.join(x[0] for x in nome.split()[:2]).upper()
    if logo:
        with Image.open(logo,formats=['PNG','JPEG']) as src:
            if src.width*src.height>16000000: raise ValueError('Logo muito grande.')
            marca=ImageOps.contain(src.convert('RGBA'),(400,400))
            img.paste(marca,((512-marca.width)//2,(512-marca.height)//2),marca)
    else:
        font=ImageFont.truetype(str(assets/'Inter.ttf'),192)
        ImageDraw.Draw(img).text((256,256),sigla,font=font,anchor='mm',fill='white' if 'white' in estilo(faixa) else 'black')
    for n in [180,192,512]: img.resize((n,n),Image.Resampling.LANCZOS).save(app/f'{n}.png')
    uri='data:image/png;base64,'+base64.b64encode((app/'192.png').read_bytes()).decode()
    for arq,url in [('app','/'),('reservas','/cliente')]:
        manifest=dict(name=nome,short_name=nome[:20],lang='pt-BR',id=url,start_url=url,scope='/',display='standalone',background_color='#090909',theme_color=faixa,icons=[dict(src=f'/{n}.png',sizes=f'{n}x{n}',type='image/png') for n in [192,512]])
        (app/(arq+'.webmanifest')).write_text(json.dumps(manifest,ensure_ascii=False))
    for f in ['servidor.mjs','instalar.js','cliente.js','cliente.css','meus-dados.js','cadastro.html','app.js','estilo.css','index.html']:
        texto=(base/f).read_text()
        if f=='index.html':
            texto=texto.replace('/WV.svg','/192.png').replace('width="76"','width="52"').replace('para a WV.', 'para este aplicativo.')
            texto=texto.replace('<title>',f'<link rel="manifest" href="/app.webmanifest"><link rel="apple-touch-icon" href="/180.png"><meta name="theme-color" content="{faixa}"><script defer src="/instalar.js"></script><title>')
            texto=texto.replace('</header>',f'<button hidden id="instalar" aria-controls="ajuda-instalar" aria-expanded="false">Instalar aplicativo</button></header><p hidden id="ajuda-instalar">No iPhone ou iPad, abra no Safari, toque em Compartilhar e escolha Adicionar à Tela de Início. No Android, procure Instalar aplicativo ou Adicionar à tela inicial no menu do navegador.</p>').replace('Equipe · Ambiente',nome+' · Ambiente')
        if f=='cadastro.html': texto=texto.replace('WV',nome)
        if f=='estilo.css': texto+='\n'+css+'#instalar{font-size:14px;background:transparent;color:inherit;border:0}'
        if f!='servidor.mjs': texto=texto.replace('WV Barbearia',nome)
        (app/f).write_text(texto)
    painel=(base/'../../wv/painel.html').read_text()
    painel=re.sub(r'const logo=.*?;const art=',lambda _: 'const logo='+json.dumps(f'<img src="{uri}" width="44" height="44" alt="">')+';const art=',painel,count=1)
    if uri not in painel: raise ValueError('Confira o logotipo do painel.')
    (site/'wv/painel.html').write_text(painel.replace('WV Barbearia',nome).replace('Monte Carmelo, Montes Claros',nome).replace('</style>',css+'</style>',1))
    (app/'unidade.mjs').write_text(f"""import {{iniciar}} from './servidor.mjs'
const modo=process.argv[2]||'--equipe'
if(!['--equipe','--local','--reservas'].includes(modo))throw Error('Modo inválido')
const reservas=modo==='--reservas'
const origem=reservas?'https://{dominio}':'https://equipe.{dominio}'
const porta=Number(process.env.PORT||3000)
if(!Number.isInteger(porta)||porta<1||porta>65535)throw Error('Porta inválida')
iniciar({{...process.env,WV_MFA:'sim',WV_ORIGEM_HTTPS:origem}},porta,
 modo==='--local'?{{equipe:true,cadastro:true}}:reservas?{{somenteCliente:true,cadastro:true,proxyPrivado:true}}:{{somenteEquipe:true,proxyPrivado:true}})
""")

if __name__=='__main__':
    os.umask(0o077)
    try:
        destino=Path(sys.argv[1]).absolute()
        if destino.exists() or destino.is_symlink() or destino.resolve().is_relative_to(base.parents[1]):
            raise ValueError('Escolha uma pasta nova fora do repositório.')
        with tempfile.TemporaryDirectory(dir=destino.parent) as temp:
            montar(json.load(sys.stdin),Path(temp))
            Path(temp).rename(destino)
    except (ValueError,KeyError,TypeError,OSError,IndexError) as e:
        sys.exit(f'Instalação interrompida. {e}')
