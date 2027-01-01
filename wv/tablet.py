"""Gera uma demonstração portátil a partir de index.html, sem alterar o painel conectado."""
from pathlib import Path
import sys

base = Path(__file__).parent
html = (base/'index.html').read_text()
assert '<div id="root">' in html and 'window.WV_NUVEM=true' not in html
guia = (base/'roteiro-tablet.html').read_text()
alvo = Path(sys.argv[1] if len(sys.argv)>1 else 'WV-Tablet.html')
if alvo.resolve().name in ('index.html','painel.html'):
    raise ValueError('Use outro nome para a demonstração.')
alvo.write_text(html.replace('<div id="root">',guia+'<div id="root">',1))
