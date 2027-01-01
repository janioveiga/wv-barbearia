"""Demonstração de marca sem dados de conta, clientes ou catálogo real."""
from pathlib import Path
import sys,json,re,base64
def estilo(cor):
    if not isinstance(cor,str) or not re.fullmatch('#[a-fA-F0-9]{6}',cor):
        raise ValueError('Cor inválida.')
    rgb=[int(cor[i:i+2],16)/255 for i in (1,3,5)]
    luz=sum(w*(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x,w in zip(rgb,[.2126,.7152,.0722]))
    return 'background-color:'+cor+'!important;color:'+('black' if luz>.179 else 'white')+'!important'

def personalizar(nome,cor='#185c50',faixa='#222222'):
    if not isinstance(nome,str) or not re.fullmatch(r'[\w À-ÿ.\-]{1,60}',nome) or not any(x.isalnum() for x in nome):
        raise ValueError('Use nome com letras, números, espaços, ponto ou hífen.')
    nome=' '.join(nome.split())
    raiz=Path(__file__).resolve().parents[2]
    assets=raiz/'wv/assets'
    sigla=''.join(w[0] for w in nome.split()[:2]).upper()
    marca=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 130 54"><text x="65" y="44" fill="white" text-anchor="middle" font-size="50" font-weight="bold" font-family="sans-serif">{sigla}</text></svg>'
    art=re.sub('<g transform="translate\\(42 230.*?</g>','',(assets/'maquina.svg').read_text())
    s=(raiz/'wv/index.html').read_text()
    for arquivo,novo in [('WV.svg',marca),('maquina.svg',art)]:
        original=json.dumps((assets/arquivo).read_text())
        assert original in s
        s=s.replace(original,json.dumps(novo))
    s=s.replace(base64.b64encode((assets/'icone.svg').read_bytes()).decode(),base64.b64encode(marca.encode()).decode())
    s=s.replace('WV Barbearia • Monte Carmelo',nome).replace('Monte Carmelo, Montes Claros',nome).replace('WV Barbearia',nome).replace('Demonstração WV','Demonstração').replace("'WV-'+","'dados-'+")
    s=s.replace('localStorage.', 'memoriaLocal.').replace('<script>const icons=', '<script>const memoriaLocal={getItem(){return null},setItem(){},removeItem(){}};const icons=')
    s=s.replace('</style>', 'html body button.primary{'+estilo(cor)+'}</style>',1)
    return s.replace('<body>', '<body><div style="text-align:center;padding:10px;'+estilo(faixa)+'">'+nome+' · Demonstração com exemplos fictícios</div>')
if __name__=='__main__':
    dados=json.load(sys.stdin)
    print(personalizar(dados['barbearia'],dados.get('cor','#185c50'),dados.get('faixa','#222222')))
