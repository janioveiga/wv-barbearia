import test from 'node:test'
import assert from 'node:assert/strict'
import {criarAssistente} from './assistente.mjs'
import {criarFila} from './respostas.mjs'

const item={chave:'teste',telefone:'5538999990101',status:'concluido',paid:true,desfazer:'botao'}
test('a confirmação só agenda a retirada depois de salvar no banco',async()=>{
 const chamadas=[]
 const bot=criarAssistente({persistir:true,avisarFila:()=>chamadas.push('fila'),consultar:async(_,acao)=>{
  chamadas.push(acao)
  return acao==='agenda'?{profissional:'p',vinculo:'v',bookings:[]}:{enfileirado:true}
 }})
 assert.equal(await bot({from:item.telefone,id:'evento',type:'interactive',interactive:{button_reply:{id:'botao'}}}),null)
 assert.deepEqual(chamadas,['agenda','confirmar_fila','fila'])
})
test('um único processo local por vez, resposta com desfazer e aceite após o envio',async()=>{
 const respostas=[item,{...item,undo:true,chave:'outra'}],log=[]
 const fila=criarFila({banco:async chave=>{
  if(!chave)return respostas.shift()
  log.push(chave);return true
 },enviar:async(t,r)=>{assert.equal(t,item.telefone);log.push(r)}})
 await Promise.all([fila(),fila()])
 assert.equal(log.length,4)
 assert.equal(log[0].interactive.action.buttons[0].reply.id,'botao')
 assert.match(log[0].interactive.body.text,/recebimento registrado/)
 assert.equal(log[1],'teste')
 assert.match(log[2].text.body,/desfeita/)
 assert.equal(log[3],'outra')
})
test('sem confirmação da Meta não registra aceite nem repete a tentativa',async()=>{
 const respostas=[item],log=[]
 const fila=criarFila({banco:async chave=>{assert.equal(chave,undefined);return respostas.shift()},
  enviar:async()=>{log.push(1);throw Error('falhou')}})
 await assert.rejects(fila(),/falhou/)
 await fila()
 assert.equal(log.length,1)
})
