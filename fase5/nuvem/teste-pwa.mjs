import {createRequire} from 'node:module'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright')
const {iniciar}=await import(process.argv[2]+'/servidor.mjs')
const env={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste',WV_MFA:'sim'}
const app=iniciar(env,0,{equipe:true,cadastro:true})
await once(app,'listening')
const url='http://127.0.0.1:'+app.address().port
const b=await chromium.launchPersistentContext('',{executablePath:'/usr/bin/chromium'})
try{
 for(const [path,width] of [['/',320],['/cliente',390],['/',1280]]){
  const p=await b.newPage();await p.setViewportSize({width,height:790})
  await p.route('https://**',r=>r.abort())
  const erros=[]
  p.on('pageerror',e=>erros.push(e.message))
  await p.goto(url+path)
  const m=await p.evaluate(()=>fetch(document.querySelector('link[rel=manifest]').href).then(r=>r.json()))
  assert.equal(m.start_url,path)
  const dev=await p.context().newCDPSession(p)
  await dev.send("Page.enable")
  await dev.send("Page.getAppManifest")
  assert.deepEqual((await dev.send("Page.getInstallabilityErrors")).installabilityErrors,[])
  for(const icon of m.icons)assert.equal((await fetch(url+icon.src)).status,200)
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await p.click('#instalar',{timeout:2500})
  assert(await p.isVisible('#ajuda-instalar'))
  assert.deepEqual(erros,[])
  await p.close()
 }
 for(const path of ['/banco.sql','/operacao.txt','/.env'])assert.equal((await fetch(url+path)).status,404)
 console.log('Acessos, orientação de instalação, ícones e isolamento OK')
}finally{await b.close();app.close()}
