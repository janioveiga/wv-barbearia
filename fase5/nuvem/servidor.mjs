import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const arquivos=new Map([['/painel',['../../wv/painel.html','text/html']],['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/estilo.css',['estilo.css','text/css']],['/WV.svg',['../../wv/assets/WV.svg','image/svg+xml']]])
arquivos.set('/Inter.ttf',['../../wv/assets/Inter.ttf','font/ttf'])
arquivos.set('/cliente',arquivos.get('/'))
arquivos.set('/meus-dados.js',['meus-dados.js','text/javascript'])
arquivos.set('/cliente.js',['cliente.js','text/javascript'])
arquivos.set('/cliente.css',['cliente.css','text/css'])
for(const nome of ['192.png','512.png','180.png'])arquivos.set('/'+nome,[nome,'image/png'])
for(const nome of ['app.webmanifest','reservas.webmanifest'])arquivos.set('/'+nome,[nome,'application/manifest+json'])
arquivos.set('/instalar.js',['instalar.js','text/javascript'])
// Servido como script separado para respeitar a política de segurança da página.
// Nunca enviar mensagens, pilhas de execução, URLs nem conteúdo de requisições.
function observarPagina(){
 const enviar=window.fetch.bind(window)
 const ultimos=new Map()
 function avisar(tipo){
  const agora=Date.now()
  if(agora-ultimos.get(tipo)<60000)return
  ultimos.set(tipo,agora)
  enviar('/monitor',{method:'POST',mode:'same-origin',redirect:'error',credentials:'omit',
   headers:{'X-Vega-Erro':tipo}}).catch(()=>{})
 }
 window.addEventListener('error',e=>avisar(e.target===window?'execucao':'recurso'),true)
 window.addEventListener('unhandledrejection',()=>avisar('promessa'))
 window.fetch=async(...args)=>{
  try{
   const resposta=await enviar(...args)
   if(resposta.status>=500)avisar('servico')
   if(resposta.status===429)avisar('limite')
   return resposta
  }catch(e){
   if(e?.name!=='AbortError')avisar('rede')
   throw e
  }
 }
}
const tipos=new Set(['execucao','recurso','promessa','servico','limite','rede'])
export function iniciar(env,porta=3000,{somenteEquipe=false,somenteCliente=false,acesso=false,cadastro=false,equipe=false,avisos=false,feedback=false,proxyPrivado=false,registrarErro=e=>console.error(JSON.stringify(e))}={}){
 // Somente para um servidor HTTPS no mesmo computador. Nunca confiar em X-Forwarded-Host.
 if(somenteCliente&&(!proxyPrivado||somenteEquipe||acesso||equipe||avisos||feedback||env.WV_MFA!=='sim'))
  throw Error('O domínio do cliente exige HTTPS e recursos da equipe desligados.')
 const recursosCliente=new Set(['/cliente','/app.js','/estilo.css','/cliente.js','/cliente.css','/meus-dados.js','/monitor.js','/config','/Inter.ttf','/192.png','/180.png','/512.png','/reservas.webmanifest','/instalar.js'])
 let hostExterno
 if(proxyPrivado){
  if(!somenteEquipe&&!somenteCliente)throw Error('Modo HTTPS restrito à equipe.')
  const origem=env.WV_ORIGEM_HTTPS
  const destino=URL.parse(origem)
  if(!destino||destino.protocol!=='https:'||destino.origin!==origem||destino.port==='0'||
     !destino.hostname.split('.').every(rotulo=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(rotulo)))
   throw Error('Configure a origem HTTPS exata, sem caminho ou barra final.')
  hostExterno=destino.host
 }
 const acessoAtivo=acesso===true&&cadastro===true&&!somenteEquipe
 const feedbackAtivo=feedback===true&&equipe===true&&env.WV_MFA==='sim'&&!somenteEquipe
 const orcamentoWhatsApp=avisos===true&&env.WV_MFA==='sim'&&equipe===true&&!somenteEquipe
 const vinculoWhatsApp=env.WV_VINCULO_WHATSAPP==='sim'&&env.WV_MFA==='sim'&&equipe===true&&!somenteEquipe
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key}=env
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||!/^sb_publishable_[\w-]+$/.test(key))
  throw Error('Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY do projeto de teste.')
 // Um registro por categoria por minuto. O contador seguinte inclui repetições suprimidas.
 const ultimos=new Map()
 function registrar(tipo){
  const agora=Date.now()
  const anterior=ultimos.get(tipo)
  if(anterior&&agora-anterior.hora<60000){anterior.repeticoes++;return}
  ultimos.set(tipo,{hora:agora,repeticoes:0})
  try{registrarErro({evento:'erro_vega',tipo,quando:new Date(agora).toISOString(),
   repeticoesAnteriores:anterior?.repeticoes??0})}catch{}
 }
 const app=createServer(async(req,res)=>{
  res.setHeader('Content-Security-Policy',`default-src 'self'; frame-src 'self'; connect-src 'self' ${url}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`)
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  const permitido=proxyPrivado
   ?req.headers.host===hostExterno&&req.headers['x-forwarded-proto']==='https'
   :['localhost','127.0.0.1'].some(h=>req.headers.host===h+':'+app.address().port)
  if(permitido&&req.method==='POST'&&req.url==='/monitor'){
   const origem=proxyPrivado?env.WV_ORIGEM_HTTPS:'http://'+req.headers.host
   const tipo=req.headers['x-vega-erro']
   if(req.headers.origin!==origem||!tipos.has(tipo)||req.headers['transfer-encoding']||
      (req.headers['content-length']??'0')!=='0')return res.writeHead(403).end()
   registrar(tipo)
   return res.writeHead(204).end()
  }
  if(!permitido||req.method!=='GET')return res.writeHead(403).end()
  if(proxyPrivado){
   res.setHeader('Strict-Transport-Security','max-age=86400')
   res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
  }
  if(somenteCliente){
   if(req.url==='/')return res.writeHead(302,{Location:'/cliente'}).end()
   if(!recursosCliente.has(req.url.split('?')[0]))return res.writeHead(404).end()
  }
  if(req.url==='/monitor.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end('('+observarPagina.toString()+')()')
  if(req.url==='/config')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({url,key,vinculoWhatsApp,orcamentoWhatsApp,acesso:acessoAtivo,feedback:feedbackAtivo,avisos:avisos===true&&!somenteEquipe,mfa:somenteEquipe||env.WV_MFA==='sim',convites:!somenteEquipe,equipe:equipe===true&&!somenteEquipe}))
  if(req.url.split('?')[0]==='/painel')res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-modals allow-forms"+(feedbackAtivo?' allow-downloads':''))
  if(somenteEquipe&&req.url.startsWith('/cliente'))return res.writeHead(404).end()
  const arquivo=arquivos.get(req.url.split('?')[0])
  if(!arquivo)return res.writeHead(404).end()
  try{
   let body=await readFile(new URL(arquivo[0],import.meta.url))
   if(arquivo===arquivos.get('/'))body=body.toString().replace('<script type="module"', '<script src="/monitor.js"></script><script type="module"')
   if(arquivo===arquivos.get('/')&&req.url.split('?')[0]==='/cliente')body=body.toString().replace('href="/app.webmanifest"','href="/reservas.webmanifest"')
   if(cadastro===true&&!somenteEquipe&&req.url.split('?')[0]==='/cliente'){
    const trecho=await readFile(new URL('cadastro.html',import.meta.url),'utf8')
    body=body.toString().replace('<!-- cadastro-local -->',trecho)
    if(acessoAtivo)body=body.replace('<form id="login"', '<button type="button" id="consultar-vagas">Ver horários sem entrar</button><form id="login"')
   }
   res.writeHead(200,{'Content-Type':arquivo[1]+'; charset=utf-8'}).end(body)
  }catch{registrar('servidor');res.writeHead(500).end()}
 })
 return app.listen(porta,'127.0.0.1')
}
if(import.meta.main)iniciar({...process.env,WV_MFA:'sim'}).once('listening',()=>console.log('WV Barbearia em http://localhost:3000'))
