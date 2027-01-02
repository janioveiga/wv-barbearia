import assert from 'node:assert/strict'
import {once} from 'node:events'
import {request} from 'node:http'
import {iniciar} from './servidor.mjs'
const env={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste',WV_MFA:'sim',WV_ORIGEM_HTTPS:'https://barbearia.example'}
const op={proxyPrivado:true,somenteCliente:true,cadastro:true}
for(const extra of [{equipe:true},{somenteEquipe:true},{proxyPrivado:false},{acesso:true},{avisos:true}]){
 assert.throws(()=>iniciar(env,0,{...op,...extra}))
}
const app=iniciar(env,0,op)
await once(app,'listening')
const consultar=(path,host='barbearia.example',proto='https')=>new Promise((resolve,reject)=>{
 request({host:'127.0.0.1',port:app.address().port,path,headers:{host,'x-forwarded-proto':proto}},res=>{
  let body=''
  res.on('data',d=>body+=d)
  res.on('end',()=>resolve({status:res.statusCode,location:res.headers.location,body}))
 }).on('error',reject).end()
})
try{
 assert.equal((await consultar('/')).location,'/cliente')
 assert.equal((await consultar('/cliente','equipe.barbearia.example')).status,403)
 assert.equal((await consultar('/cliente','barbearia.example','http')).status,403)
 for(const path of ['/painel','/painel?a','/app.webmanifest','/.env','/banco.sql','/../painel','/cliente/../painel'])assert.equal((await consultar(path)).status,404)
 const cfg=JSON.parse((await consultar('/config')).body)
 assert(!cfg.equipe&&!cfg.avisos&&!cfg.feedback&&!cfg.acesso)
 assert.match((await consultar('/cliente?origem=teste')).body,/id="criar-conta"/)
 assert.equal((await consultar('/cliente.js')).status,200)
 console.log('Domínio de reservas isolado e acesso indevido bloqueado.')
}finally{app.close()}
