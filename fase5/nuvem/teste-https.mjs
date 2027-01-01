import {iniciar} from './servidor.mjs'
import assert from 'node:assert/strict'
import {createServer} from 'node:https'
import {request} from 'node:http'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
const env={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'}
const privado=origem=>iniciar({...env,WV_ORIGEM_HTTPS:origem},0,{somenteEquipe:true,proxyPrivado:true})
for(const origem of [undefined,'http://wv.example','https://wv.example/a','https://admin@wv.example','https://*.example','https://wv.example?code=x']){
 assert.throws(()=>privado(origem),/origem/i)
}
assert.throws(()=>iniciar({...env,WV_ORIGEM_HTTPS:'https://wv.example'},0,{proxyPrivado:true}),/equipe/i)
const tmp=await mkdtemp(join(tmpdir(),'wv-https-'))
let frente,app,b
try{
 const key=join(tmp,'chave.pem'),cert=join(tmp,'teste.pem')
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',key,'-out',cert],{stdio:'ignore'})
 // Apenas no teste. O proxy preserva o Host e define o protocolo conforme a conexão TLS.
 frente=createServer({key:await readFile(key),cert:await readFile(cert)},(req,res)=>{
  const up=request({host:'127.0.0.1',port:app.address().port,path:req.url,headers:{host:req.headers.host,'x-forwarded-proto':'https'}},r=>{
   res.writeHead(r.statusCode,r.headers)
   r.pipe(res)
  })
  up.on('error',()=>res.writeHead(502).end())
  up.end()
 })
 frente.listen(0,'127.0.0.1')
 await once(frente,'listening')
 const host='localhost:'+frente.address().port,site='https://'+host
 app=privado(site)
 await once(app,'listening')
 assert.equal(app.address().address,'127.0.0.1')
 const status=headers=>new Promise((resolve,reject)=>request({host:'127.0.0.1',port:app.address().port,path:'/config',headers},r=>{r.resume();resolve(r.statusCode)}).on('error',reject).end())
 for(const h of [{host},{host,'x-forwarded-proto':'http'},{host,'x-forwarded-proto':'https,http'},{host:'outro.example','x-forwarded-host':host,'x-forwarded-proto':'https'}])assert.equal(await status(h),403)
 b=await chromium.launch({executablePath:'/usr/bin/chromium'})
 for(const width of [320,390,768,1366]){
  const p=await b.newPage({ignoreHTTPSErrors:true,viewport:{width,height:740}})
  p.setDefaultTimeout(5000)
  let retorno
  await p.route(env.SUPABASE_URL+'/**',r=>{
   const req=r.request()
   if(req.method()==='POST')retorno=new URL(req.url()).searchParams.get('redirect_to')
   return r.fulfill({json:{},headers:{'Access-Control-Allow-Origin':site,'Access-Control-Allow-Headers':'apikey,content-type'}})
  })
  const r=await p.goto(site)
  assert.equal(r.status(),200)
  assert.equal(r.headers()['cache-control'],'no-store')
  assert.equal(r.headers()['referrer-policy'],'no-referrer')
  assert.match(r.headers()['strict-transport-security'],/^max-age=/)
  assert(await p.evaluate(()=>isSecureContext&&document.body.scrollWidth<=innerWidth))
  const cfg=await p.evaluate(()=>fetch('/config').then(r=>r.json()))
  assert(cfg.mfa&&!cfg.convites&&!cfg.acesso&&!cfg.avisos)
  for(const path of ['/cliente','/.env','/publico.json','/servidor.mjs'])assert.equal(await p.evaluate(path=>fetch(path).then(r=>r.status),path),404)
  await p.fill('[name=email]','teste@example.org')
  await p.click('#primeiro')
  await p.getByText(/Confira seu e-mail/).waitFor()
  assert.equal(retorno,site+'/')
  await p.close()
  console.log(width,'px · HTTPS local, login, retorno e rotas privadas OK')
 }
}finally{
 await b?.close()
 frente?.close()
 app?.close()
 await rm(tmp,{recursive:true,force:true})
}
