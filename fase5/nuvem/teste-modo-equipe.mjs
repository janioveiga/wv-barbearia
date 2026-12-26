import assert from 'node:assert/strict'
import {once} from 'node:events'
import {iniciar} from './servidor.mjs'
const cfg={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'}
for(const opcoes of [{},{equipe:true},{somenteEquipe:true,equipe:true}]){
 const s=iniciar(cfg,0,opcoes)
 try{
  await once(s,'listening')
  const r=await fetch('http://127.0.0.1:'+s.address().port+'/config')
  assert.equal((await r.json()).equipe,opcoes.equipe===true&&!opcoes.somenteEquipe)
 }finally{s.close()}
}
console.log('Gestão local isolada do pacote de equipe já distribuído OK')
