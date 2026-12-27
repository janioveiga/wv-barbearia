import assert from 'node:assert/strict'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
for(const [opcoes,ativo] of [[{},false],[{avisos:true},true],[{avisos:true,somenteEquipe:true},false]]){
 const s=iniciar({SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'},0,opcoes)
 try{
  await once(s,'listening')
  const resposta=await fetch('http://127.0.0.1:'+s.address().port+'/config')
  assert.equal((await resposta.json()).avisos,ativo)
 }finally{s.close()}
}
console.log('Avisos opcionais no piloto e desligados no pacote da equipe OK')
