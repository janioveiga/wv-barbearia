const {chromium}=require('playwright')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
;(async()=>{
 const pasta=path.resolve(process.argv[2]||'.')
 process.chdir(__dirname)
 const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
 const p=await b.newPage({viewport:{width:794,height:1123}})
 const pagina=s=>p.setContent(s.replaceAll(/[.][.][/]assets[/][a-zA-Z]+[.](ttf|svg)/g,x=>'data:'+(x.endsWith('svg')?'image/svg+xml':'font/ttf')+';base64,'+fs.readFileSync(x,'base64')))
 const imprimir=async nome=>{
  await p.evaluate(()=>document.fonts.ready)
  await p.pdf({path:path.join(pasta,'WV-'+nome+'.pdf'),preferCSSPageSize:true,printBackground:true})
 }
 await pagina(fs.readFileSync('apresentacao.html','utf8'))
 await imprimir('Apresentacao')
 if(!fs.existsSync('../../comercial-interno/roteiro.md'))return
 const paginas=fs.readFileSync('../../comercial-interno/roteiro.md','utf8').split('\n---\n')
 const conteudo=paginas.map((texto,i)=>'<section><div>WV &nbsp; / &nbsp; ROTEIRO DE VENDA &nbsp; &nbsp; • &nbsp; &nbsp; 0'+(i+1)+'</div>'+execFileSync('pandoc',['-f','gfm','-t','html'],{input:texto})+'</section>').join('')
 await pagina('<style>@page{size:A4;margin:17mm}body{font:11.8pt/1.46 Inter;color:#191919;margin:0}section+section{break-before:page}div{font:9pt Inter;letter-spacing:1.3pt;border-bottom:1pt solid;padding-bottom:10pt}h1,h2{font:32pt/1.04 Barlow;margin:16pt 0 10pt}h2{font-size:16pt;margin-bottom:4pt}p{margin:0 0 7pt}strong{font:13pt Barlow}@font-face{font-family:Inter;src:url(../assets/Inter.ttf)}@font-face{font-family:Barlow;src:url(../assets/Barlow.ttf)}</style>'+conteudo)
 await imprimir('Roteiro')
 execFileSync('pandoc',['../../comercial-interno/roteiro.md','-t','plain','--wrap=none','-o',path.join(pasta,'WV-Textos.txt')])
 }finally{await b.close()}
})()
