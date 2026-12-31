import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {criarProcessador,modelosDoAmbiente,montarModelo} from './avisos.mjs'
import {criarEnvio} from './webhook.mjs'
import {proximoAviso,registrarResultado} from './banco.mjs'
const modelos={cliente:'wv_cliente',barbeiro:'wv_barbeiro',resumo:'wv_resumo',alteracao:'wv_alteracao'}
const aviso=(type='cliente')=>({type,custoCentavos:7,id:randomUUID(),phone:'5538999990123',date:'2026-12-26',time:'14:30',count:3,change:'remarcada'})
test('exige autorizações independentes e modelos configurados antes de reservar um envio',()=>{
 const env={WV_WHATSAPP_ATIVO:'sim',WV_AVISOS_ATIVOS:'sim'}
 for(const [tipo,nome] of Object.entries(modelos))env['WV_MODELO_'+tipo.toUpperCase()]=nome
 for(const key of Object.keys(env))assert.throws(()=>modelosDoAmbiente({...env,[key]:''}))
 assert.deepEqual(modelosDoAmbiente(env),modelos)
 assert.throws(()=>modelosDoAmbiente({...env,WV_MODELO_CLIENTE:'teste indevido'}))
})
test('envia modelos em português sem nome, telefone no corpo ou dados financeiros',async()=>{
 const fila=Object.keys(modelos).map(t=>aviso(t)),respostas=[],chamadas=[]
 const codigos=fila.map(a=>"wv:"+a.id)
 const enviar=criarEnvio({modelosPermitidos:Object.values(modelos),phoneId:'123',token:'teste',version:'v22.0',fetcher:async(url,op)=>{
  assert.equal(url,'https://graph.facebook.com/v22.0/123/messages')
  chamadas.push(JSON.parse(op.body))
  return Response.json({messages:[{id:'teste'}]})
 }})
 const processar=criarProcessador({modelos,enviar,proximo:async()=>fila.shift(),registrar:async(id,ok)=>{respostas.push(ok);return true}})
 assert.equal(await processar(),4)
 assert.deepEqual(respostas,[true,true,true,true])
 assert.deepEqual(chamadas.map(m=>m.biz_opaque_callback_data),codigos)
 assert.deepEqual(chamadas.map(m=>m.template.name),Object.values(modelos))
 for(const m of chamadas){
  assert.equal(m.template.language.code,'pt_BR')
  assert.equal(m.type,'template')
  assert.equal(m.to,'5538999990123')
  assert(!JSON.stringify(m.template).includes(m.to))
 }
 assert.deepEqual(chamadas.map(m=>m.template.components[0].parameters.map(p=>p.text)),[
  ['26/12/2026','14:30'],['26/12/2026','14:30'],['26/12/2026','3','14:30'],['remarcada','26/12/2026','14:30']])
})
test('recusa dados inválidos e avisa o banco sem repetir quando a Meta falha',async()=>{
 for(const a of [{phone:'123'},{time:'24:00'},{date:'2026-02-30'},{type:'marketing'},{type:'resumo',count:-1},{type:'alteracao',change:'x'}])
  assert.throws(()=>montarModelo({...aviso(),...a},modelos))
 let tentativas=0
 const fila=[aviso()],resultados=[]
 const executar=criarProcessador({modelos,proximo:async()=>fila.shift(),enviar:async()=>{tentativas++;throw Error()},registrar:async(id,ok)=>{resultados.push(ok);return true}})
 await assert.rejects(executar())
 assert.equal(await executar(),0)
 assert.deepEqual(resultados,[false])
 assert.equal(tentativas,1)
})
test('limita cada ciclo, proíbe sobreposição e não duplica envio com confirmação perdida',async()=>{
 let envios=0
 const processar=criarProcessador({modelos,proximo:async()=>aviso(),enviar:async()=>envios++,registrar:async()=>true})
 const primeiro=processar()
 assert.equal(await processar(),0)
 assert.equal(await primeiro,10)
 assert.equal(envios,10)
 const falha=criarProcessador({modelos,proximo:async()=>aviso(),enviar:async()=>envios++,registrar:async()=>false})
 await assert.rejects(falha())
 assert.equal(envios,11)
})
test('adaptador só envia identificador e resultado para o banco',async t=>{
 const a=aviso()
 const env={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',WV_SUPABASE_SECRET_KEY:'sb_secret_teste'}
 const chamadas=[]
 t.mock.method(globalThis,'fetch',async(url,o)=>{
  chamadas.push([url,JSON.parse(o.body)])
  return Response.json(chamadas.length===1?a:true)
 })
 const anteriores=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]))
 try{
  Object.assign(process.env,env)
  assert.deepEqual(await proximoAviso(),a)
  assert.equal(await registrarResultado(a.id,true),true)
  assert.deepEqual(chamadas,[[env.SUPABASE_URL+'/rest/v1/rpc/wv_proximo_aviso',{}],[env.SUPABASE_URL+'/rest/v1/rpc/wv_resultado_aviso',{id:a.id,ok:true}]])
 }finally{for(const [k,v] of Object.entries(anteriores))if(v===undefined)delete process.env[k];else process.env[k]=v}
})
test('processo de respostas não envia modelos proativos sem autorização',async()=>{
 const enviar=criarEnvio({phoneId:'123',token:'teste',version:'v22.0',fetcher:async()=>assert.fail('Não pode enviar')})
 await assert.rejects(enviar(aviso().phone,montarModelo(aviso(),modelos)),/inválida/)
})
test('banco antigo ou custo inválido impede o envio à Meta',async()=>{
 for(const custoCentavos of [undefined,0,-1,1.5,'7',5001]){
  let chamadas=0
  const fila=[{...aviso(),custoCentavos}]
  const processar=criarProcessador({modelos,proximo:async()=>fila.shift(),
   enviar:async()=>{chamadas++},registrar:async()=>true})
  await assert.rejects(processar(),/sem confirmação/)
  assert.equal(chamadas,0)
 }
})
