import assert from 'node:assert/strict'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const cfg={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'}
for(const opcoes of [{},{cadastro:true},{somenteEquipe:true,cadastro:true}]){
 const server=iniciar(cfg,0,opcoes)
 try{
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  for(const rota of ['/','/cliente','/cliente?code=teste']){
   const r=await fetch(base+rota)
   const ativo=rota==='/cliente'&&!!opcoes.cadastro&&!opcoes.somenteEquipe
   assert.equal(r.status,opcoes.somenteEquipe&&rota!=='/'?404:200)
   assert.equal((await r.text()).includes('id="criar-conta"'),ativo)
   assert.equal(r.headers.get('cache-control'),'no-store')
  }
 }finally{server.close()}
}
console.log('Cadastro só em /cliente com opção explícita, ausente no retorno de senha e no pacote da equipe OK')
