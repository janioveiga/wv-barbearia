import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {randomUUID,createHmac} from 'node:crypto'
import {criarServidor} from './webhook.mjs'
test('Meta simulada · somente o destino assinado, sem contatos nem comandos na confirmação',async t=>{
 const id=randomUUID(),eventos=[]
 let falhar=false
 const s=criarServidor({appSecret:'teste',verifyToken:'teste',phoneId:'123',wabaId:'456',
  responder:()=>assert.fail('recibo não é comando'),enviar:()=>assert.fail('recibo não envia mensagem'),
  entrega:async(...args)=>{if(falhar)throw Error();eventos.push(args)}})
 s.listen(0,'127.0.0.1')
 await once(s,'listening')
 t.after(()=>s.close())
 const base={id:'wamid.exemplo',status:'delivered',recipient_id:'5538999990111',biz_opaque_callback_data:'wv:'+id}
 async function post(statuses,{destino='123',conta='456',chave='teste'}={}){
  const body=JSON.stringify({object:'whatsapp_business_account',entry:[{id:conta,changes:[{field:'messages',value:{
   messaging_product:'whatsapp',metadata:{phone_number_id:destino},statuses
  }}]}]})
  const sig='sha256='+createHmac('sha256',chave).update(body).digest('hex')
  return (await fetch('http://127.0.0.1:'+s.address().port+'/webhook',{method:'POST',body,headers:{'Content-Type':'application/json','X-Hub-Signature-256':sig}})).status
 }
 assert.equal(await post([base],{chave:'outra'}),403)
 await post([base],{destino:'124'})
 await post([base],{conta:'457'})
 await post([{...base,biz_opaque_callback_data:id},{...base,status:'outro'},null])
 assert.deepEqual(eventos,[])
 falhar=true
 assert.equal(await post([base]),503)
 falhar=false
 assert.equal(await post([base,{...base,status:'read'}]),200)
 assert.deepEqual(eventos,[[id,'delivered'],[id,'read']])
})
