# WV • Apresentação comercial

A partir da raiz, com as ferramentas de desenvolvimento já disponíveis, use uma pasta de saída separada.

```sh
mkdir -p downloads/capturas
python3 wv/comercial/gerar.py downloads/WV-Demo.html
node wv/comercial/testar.cjs downloads/WV-Demo.html downloads/capturas
python3 wv/comercial/telas.py downloads/capturas downloads/WV-Telas.pdf
node wv/comercial/imprimir.cjs downloads
```

O HTML usa a demonstração fictícia de wv/index.html. O roteiro principal acompanha uma pendência de R$ 45 e a baixa do recebimento. Reinicie entre apresentações. A opção de exploração livre permite mudar o perfil. Não use senhas ou dados reais. Caso o visualizador bloqueie scripts locais, apresente o PDF das telas.

Os números da apresentação dependem dos exemplos da versão atual. Confira os valores novamente se fizer alguma mudança no catálogo ou nas despesas de exemplo. Os testes usam Chromium com toque simulado e interceptação local da página. Os PDFs são estáticos.
