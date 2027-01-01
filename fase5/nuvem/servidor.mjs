import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const arquivos=new Map([['/painel',['../../wv/painel.html','text/html']],['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/estilo.css',['estilo.css','text/css']],['/WV.svg',['../../wv/assets/WV.svg','image/svg+xml']]])
arquivos.set('/Inter.ttf',['../../wv/assets/Inter.ttf','font/ttf'])
arquivos.set('/cliente',arquivos.get('/'))
arquivos.set('/meus-dados.js',['meus-dados.js','text/javascript'])
arquivos.set('/cliente.js',['cliente.js','text/javascript'])
arquivos.set('/cliente.css',['cliente.css','text/css'])
export function iniciar(env,porta=3000,{somenteEquipe=false,acesso=false,cadastro=false,equipe=false,avisos=false,feedback=false,proxyPrivado=false}={}){
 // Somente para um servidor HTTPS no mesmo computador. Nunca confiar em X-Forwarded-Host.
 let hostExterno
 if(proxyPrivado){
  if(!somenteEquipe)throw Error('Modo HTTPS restrito à equipe.')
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
 const app=createServer(async(req,res)=>{
  res.setHeader('Content-Security-Policy',`default-src 'self'; frame-src 'self'; connect-src 'self' ${url}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`)
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  const permitido=proxyPrivado
   ?req.headers.host===hostExterno&&req.headers['x-forwarded-proto']==='https'
   :['localhost','127.0.0.1'].some(h=>req.headers.host===h+':'+app.address().port)
  if(!permitido||req.method!=='GET')return res.writeHead(403).end()
  if(proxyPrivado){
   res.setHeader('Strict-Transport-Security','max-age=86400')
   res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
  }
  if(req.url==='/config')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({url,key,vinculoWhatsApp,orcamentoWhatsApp,acesso:acessoAtivo,feedback:feedbackAtivo,avisos:avisos===true&&!somenteEquipe,mfa:somenteEquipe||env.WV_MFA==='sim',convites:!somenteEquipe,equipe:equipe===true&&!somenteEquipe}))
  if(req.url.split('?')[0]==='/painel')res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; sandbox allow-scripts allow-modals allow-forms"+(feedbackAtivo?' allow-downloads':''))
  if(somenteEquipe&&req.url.startsWith('/cliente'))return res.writeHead(404).end()
  const arquivo=arquivos.get(req.url.split('?')[0])
  if(!arquivo)return res.writeHead(404).end()
  try{
   let body=await readFile(new URL(arquivo[0],import.meta.url))
   if(cadastro===true&&!somenteEquipe&&req.url==='/cliente'){
    const trecho=await readFile(new URL('cadastro.html',import.meta.url),'utf8')
    body=body.toString().replace('<!-- cadastro-local -->',trecho)
    if(acessoAtivo)body=body.replace('<form id="login"', '<button type="button" id="consultar-vagas">Ver horários sem entrar</button><form id="login"')
   }
   res.writeHead(200,{'Content-Type':arquivo[1]+'; charset=utf-8'}).end(body)
  }catch{res.writeHead(500).end()}
 })
 return app.listen(porta,'127.0.0.1')
}
if(import.meta.main)iniciar({...process.env,WV_MFA:'sim'}).once('listening',()=>console.log('WV Barbearia em http://localhost:3000'))
