import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const arquivos=new Map([['/',['index.html','text/html']],['/app.js',['app.js','text/javascript']],['/estilo.css',['estilo.css','text/css']],['/WV.svg',['../../wv/assets/WV.svg','image/svg+xml']]])
export function iniciar(env,porta=3000){
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key}=env
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||!/^sb_publishable_[\w-]+$/.test(key))
  throw Error('Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY do projeto de teste.')
 const app=createServer(async(req,res)=>{
  res.setHeader('Content-Security-Policy',`default-src 'self'; connect-src 'self' ${url}; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`)
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  if(!['localhost','127.0.0.1'].some(h=>req.headers.host===h+':'+app.address().port)||req.method!=='GET')return res.writeHead(403).end()
  if(req.url==='/config')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({url,key}))
  const arquivo=arquivos.get(req.url.split('?')[0])
  if(!arquivo)return res.writeHead(404).end()
  try{
   const body=await readFile(new URL(arquivo[0],import.meta.url))
   res.writeHead(200,{'Content-Type':arquivo[1]+'; charset=utf-8'}).end(body)
  }catch{res.writeHead(500).end()}
 })
 return app.listen(porta,'127.0.0.1')
}
if(import.meta.main)iniciar(process.env).once('listening',()=>console.log('Piloto de turnos em http://localhost:3000'))
