import assert from 'node:assert/strict'
import {once} from 'node:events'
import {piloto} from './piloto.mjs'
const env={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_teste'}
assert.throws(()=>piloto({},0))
const app=piloto(env,0)
try{
 await once(app,'listening')
 const base='http://127.0.0.1:'+app.address().port
 const cfg=await (await fetch(base+'/config')).json()
 for(const chave of ['equipe','feedback','mfa','convites'])assert.equal(cfg[chave],true)
 assert.equal(cfg.avisos,false)
 assert.equal(cfg.vinculoWhatsApp,false)
 assert.equal(app.address().address,'127.0.0.1')
 assert((await (await fetch(base+'/cliente')).text()).includes('id="criar-conta"'))
 for(const path of ['/feedback.sql','/publico.json','/.env','/servidor.mjs'])assert.equal((await fetch(base+path)).status,404)
 console.log('Piloto local · equipe, verificação em duas etapas, cadastro e feedback habilitados. Avisos desligados e arquivos privados fora das rotas.')
}finally{app.close()}

for(const [opcoes,esperado] of [
 [{},false],
 [{WV_AVISOS_ATIVOS:'sim',WV_WHATSAPP_ATIVO:'sim'},false],
 [{WV_PREFERENCIAS_WHATSAPP:'sim'},true]
]){
 const servidor=piloto({...env,...opcoes},0)
 try{
  await once(servidor,'listening')
  const cfg=await (await fetch('http://127.0.0.1:'+servidor.address().port+'/config')).json()
  assert.equal(cfg.avisos,esperado)
  assert.equal(cfg.orcamentoWhatsApp,esperado)
  assert.equal(cfg.vinculoWhatsApp,false)
  assert(!Object.keys(cfg).some(k=>k.startsWith('WV_')))
 }finally{servidor.close()}
}
console.log('Preferências e orçamento do piloto independentes da autorização de envio OK')
