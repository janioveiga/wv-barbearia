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
