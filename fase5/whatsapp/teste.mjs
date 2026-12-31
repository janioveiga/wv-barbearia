import test from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {once} from 'node:events'
import {criarAssistente} from './assistente.mjs'
import {criarServidor,criarEnvio} from './webhook.mjs'

const numero='5538999990101', outro='5538999990102'
const segredos={appSecret:'app-segredo-simulado',verifyToken:'token-de-teste-local',wabaId:'123',phoneId:'456'}
const inicio=Date.parse('2026-01-10T19:00:00Z')
const cliente={id:'um',version:'a',date:'2026-01-10',time:'15:00',name:'João da Silva',status:'agendado',price:45,paid:false}
const botoes=r=>r.interactive?.action.buttons.map(b=>b.reply)
const texto=r=>r.interactive?.body.text??r.text?.body
function cenario(){
 let agora=inicio,permitido=true,sequencia=0
 const mudancas=[], agenda=[{...cliente}],consultas=[]
 async function consultar(de,acao,dados){
  consultas.push({de,acao,dados})
  if(de!==numero||!permitido)return null
  if(acao==='metricas'){
   if(!dados.inicio||!dados.fim)return {invalido:true}
   const linhas=agenda.filter(b=>b.date>=dados.inicio&&b.date<=dados.fim)
   const feitos=linhas.filter(b=>b.status==='concluido')
   const total=ls=>ls.reduce((n,b)=>n+Math.round(b.price*100),0)
   return {atendimentos:feitos.length,faturamento:total(feitos),recebido:total(feitos.filter(b=>b.paid)),
    faltas:linhas.filter(b=>b.status==='falta').length,cancelamentos:linhas.filter(b=>b.status==='cancelado').length}
  }
  if(acao==='agenda')return {profissional:'lucas',bookings:agenda.filter(b=>b.date===dados.date)}
  assert.equal(acao,'alterar')
  assert.equal(dados.profissional,'lucas')
  const b=agenda.find(b=>b.id===dados.id)
  if(b.version!==dados.version)return {conflict:true}
  mudancas.push(dados)
  Object.assign(b,{status:dados.status,paid:dados.paid,version:String(mudancas.length)})
  return {version:b.version}
 }
 const responder=criarAssistente({consultar,agora:()=>agora})
 const msg=(conteudo,from=numero,id='wamid.'+(++sequencia))=>({from,id,timestamp:String(agora/1000),...(
  typeof conteudo==='string'?{type:'text',text:{body:conteudo}}:
  {type:'interactive',interactive:{type:'button_reply',button_reply:conteudo}})})
 const enviar=(...args)=>responder(msg(...args))
 return {agenda,mudancas,consultas,msg,enviar,responder,agora:()=>agora,avancar:ms=>agora+=ms,revogar:()=>permitido=false}
}

test('Falta por confirmação única, resumo e desfazer',async()=>{
 const {enviar,mudancas,agenda}=cenario()
 const previa=await enviar('O João das 15h faltou')
 assert.match(texto(previa),/João.*15:00/)
 assert.doesNotMatch(texto(previa),/Silva/)
 assert.equal(mudancas.length,0)
 const confirmar=botoes(previa)[0]
 assert.equal(await enviar(confirmar,outro),null)
 const ok=await enviar(confirmar)
 assert.equal(mudancas.length,1)
 assert.equal(mudancas[0].undo,false)
 assert.equal(agenda[0].status,'falta')
 assert.match(texto(await enviar('Métricas de hoje')),/Faltas: 1/)
 await enviar(confirmar)
 assert.equal(mudancas.length,1)
 await enviar(botoes(ok)[0])
 assert.equal(agenda[0].status,'agendado')
 assert.equal(mudancas[1].undo,true)
 assert.equal(mudancas[1].paid,false)
})
test('Conclusão e escolhas de recebimento, sem somar pendência ao caixa',async()=>{
 for(const pago of [true,false]){
  const {enviar,agenda,mudancas}=cenario()
  const previa=await enviar('Concluir às 15h')
  assert.equal(mudancas.length,0)
  await enviar(botoes(previa)[pago?0:1])
  assert.equal(agenda[0].paid,pago)
  assert.equal(agenda[0].status,'concluido')
  const resumo=texto(await enviar('metricas'))
  assert.match(resumo,/Faturamento: R.\s45,00/)
  assert.match(resumo,pago?/Recebido.*45,00/:/Recebido.*0,00/)
 }
})
test('Ambiguidade, horário futuro, comando negado e mensagem inválida preservam estado',async()=>{
 const {enviar,agenda,mudancas}=cenario()
 agenda.push({...cliente,id:'dois',time:'16:00'},{...cliente,id:'tres',time:'17:00'})
 assert.match(texto(await enviar('João faltou')),/horário/i)
 for(const texto of ['Não marcar falta do João às 15h','João não faltou','Ana das 15h faltou','concluir 17:00','15:69 faltou','Confirmar','João faltou ontem às 15h']){
  assert.equal(botoes(await enviar(texto)),undefined)
 }
 assert.equal(mudancas.length,0)
})
test('Cancelamento, botão vencido, troca de versão ou revogação impedem alteração',async()=>{
 for(const tipo of ['cancelar','expirar','revogar','versao']){
  const c=cenario()
  const [sim,nao]=botoes(await c.enviar('João das 15h faltou'))
  if(tipo==='cancelar')await c.enviar(nao)
  if(tipo==='expirar')c.avancar(301000)
  if(tipo==='revogar')c.revogar()
  if(tipo==='versao')c.agenda[0].version='b'
  await c.enviar(sim)
  assert.equal(c.mudancas.length,0)
 }
})
test('Desfazer após edição no aplicativo não sobrescreve nova versão',async()=>{
 const c=cenario()
 const [sim]=botoes(await c.enviar('João das 15h faltou'))
 const [desfazer]=botoes(await c.enviar(sim))
 c.agenda[0].version='nova'
 await c.enviar(desfazer)
 assert.equal(c.mudancas.length,1)
})
test('Webhook valida desafio, assinatura, conta, destino, data, remetente e reenvio',async t=>{
 const c=cenario(),saidas=[]
 const servidor=criarServidor({...segredos,agora:c.agora,responder:c.responder,enviar:async(...args)=>saidas.push(args)})
 servidor.listen(0,'127.0.0.1')
 await once(servidor,'listening')
 t.after(()=>servidor.close())
 const url='http://127.0.0.1:'+servidor.address().port+'/webhook'
 const desafio=token=>fetch(url+'?hub.mode=subscribe&hub.verify_token='+token+'&hub.challenge=812')
 assert.equal((await desafio('incorreto')).status,403)
 assert.equal(await (await desafio(segredos.verifyToken)).text(),'812')
 async function postar(mensagem,{waba='123',destino='456',segredo=segredos.appSecret}={}){
  const body=JSON.stringify({object:'whatsapp_business_account',entry:[{id:waba,changes:[{field:'messages',value:{
   messaging_product:'whatsapp',metadata:{phone_number_id:destino},messages:[mensagem]
  }}]}]})
  const sig='sha256='+createHmac('sha256',segredo).update(body).digest('hex')
  return (await fetch(url,{method:'POST',body,headers:{'Content-Type':'application/json','X-Hub-Signature-256':sig}})).status
 }
 const cmd=c.msg('João das 15h faltou')
 assert.equal(await postar(cmd,{segredo:'falso'}),403)
 await postar(cmd,{destino:'457'})
 await postar(cmd,{waba:'999'})
 await postar({...cmd,timestamp:'1'})
 assert.equal(c.consultas.length,0)
 await postar(c.msg('Métricas',outro))
 assert.equal(saidas.length,0)
 await Promise.all([postar(cmd),postar(cmd)])
 assert.equal(saidas.length,1)
 assert.equal(saidas[0][0],numero)
 const sim=c.msg(botoes(saidas[0][1])[0])
 await Promise.all([postar(sim),postar(sim)])
 assert.equal(c.mudancas.length,1)
 assert.equal(saidas.length,2)
})
test('Envio só para Graph API configurada, sem rede externa no teste',async()=>{
 const chamadas=[]
 const enviar=criarEnvio({phoneId:'456',version:'v22.0',token:'teste',fetcher:async(url,op)=>{
  chamadas.push([url,op]);return Response.json({messages:[{id:'wamid.1'}]})
 }})
 await enviar(numero,{type:'text',text:{body:'Olá'}})
 const [[url,op]]=chamadas
 assert.equal(url,'https://graph.facebook.com/v22.0/456/messages')
 assert.equal(op.headers.Authorization,'Bearer teste')
 assert.equal(JSON.parse(op.body).to,numero)
 assert.equal(JSON.parse(op.body).messaging_product,'whatsapp')
 assert.throws(()=>criarEnvio({phoneId:'456',version:'../x',token:'teste'}))
})

test('Hoje e ontem seguem o dia de São Paulo, cancelamento escrito inutiliza o botão',async()=>{
 const c=cenario()
 c.avancar(6*3600000) // 1h UTC do dia 11, ainda dia 10 no Brasil.
 const [sim]=botoes(await c.enviar('João das 15h faltou'))
 assert.match(texto(await c.enviar('Cancelar')),/cancelado/)
 await c.enviar(sim)
 assert.equal(c.mudancas.length,0)
 assert.match(texto(await c.enviar('Métricas de ontem')),/09\/01\/2026/)
 c.avancar(2*3600000)
 assert.match(texto(await c.enviar('Métricas de ontem')),/10\/01\/2026/)
})

test('Dois homônimos no mesmo horário e atendimento concluído não oferecem confirmação',async()=>{
 const c=cenario()
 c.agenda.push({...cliente,id:'outro',name:'João Andrade'})
 assert.equal(botoes(await c.enviar('João das 15h faltou')),undefined)
 c.agenda.pop()
 c.agenda[0].status='concluido'
 assert.equal(botoes(await c.enviar('João das 15h faltou')),undefined)
 assert.equal(c.mudancas.length,0)
})

test('Vínculo exige mensagem assinada e resposta não revela telefone nem código',async t=>{
 const tentativas=[],saidas=[]
 const c=cenario()
 const responder=criarAssistente({agora:c.agora,consultar:async()=>null,
  confirmarVinculo:async(de,codigo)=>{
   tentativas.push([de,codigo])
   return de===numero&&codigo==='01234567'
  }})
 const servidor=criarServidor({...segredos,agora:c.agora,responder,enviar:async(de,r)=>saidas.push([de,texto(r)])})
 servidor.listen(0,'127.0.0.1')
 await once(servidor,'listening')
 t.after(()=>servidor.close())
 async function enviar(m,secret=segredos.appSecret){
  const body=JSON.stringify({object:'whatsapp_business_account',entry:[{id:segredos.wabaId,changes:[{field:'messages',value:{
   messaging_product:'whatsapp',metadata:{phone_number_id:segredos.phoneId},messages:[m]
  }}]}]})
  const sig='sha256='+createHmac('sha256',secret).update(body).digest('hex')
  return (await fetch('http://127.0.0.1:'+servidor.address().port+'/webhook',{method:'POST',body,headers:{'Content-Type':'application/json','X-Hub-Signature-256':sig}})).status
 }
 const ok=c.msg('Vincular 01234567')
 assert.equal(await enviar(ok,'falso'),403)
 await enviar(c.msg('Vincular 123'))
 await enviar(c.msg('Vincular 01234567 e concluir'))
 assert.equal(tentativas.length,0)
 await enviar(c.msg('Vincular 01234567',outro))
 await enviar(c.msg('Vincular 11111111'))
 assert.equal(saidas.length,0)
 assert.equal(await enviar(ok),200)
 assert.equal(await enviar(ok),200)
 assert.equal(tentativas.length,3)
 assert.equal(saidas.length,1)
 assert.equal(saidas[0][0],numero)
 assert.match(saidas[0][1],/vinculado/i)
 assert.doesNotMatch(saidas[0][1],/\d{8}/)
})

test('Botão de vínculo revogado não vale após autorizar novamente o mesmo número',async()=>{
 const c=cenario()
 let vinculo='anterior'
 const bot=criarAssistente({agora:c.agora,consultar:async(_,acao)=>{
  assert.equal(acao,'agenda')
  return {profissional:'lucas',vinculo,bookings:c.agenda}
 }})
 const pedido=await bot(c.msg('João das 15h faltou'))
 vinculo='novo'
 const resposta=await bot(c.msg(botoes(pedido)[0]))
 assert.equal(resposta.type,'text')
 assert.equal(c.agenda[0].status,'agendado')
})

test('Métricas pessoais por semana, mês e dia consultam apenas totais, sem nomes',async()=>{
 const c=cenario()
 c.agenda.push({...cliente,date:'2026-01-05',status:'concluido',price:30.60,paid:true},
  {...cliente,date:'2026-01-09',status:'concluido',price:50.80,paid:false},
  {...cliente,date:'2026-01-04',status:'falta'},{...cliente,date:'2026-01-01',status:'cancelado'},
  {...cliente,date:'2026-01-11',status:'cancelado'},{...cliente,date:'2025-12-31',status:'falta'})
 const semana=texto(await c.enviar('Métricas da semana'))
 assert.match(semana,/05\/01\/2026 a 10\/01\/2026/)
 assert.match(semana,/Atendimentos: 2\nFaltas: 0\nCancelamentos: 0/)
 assert.match(semana,/Faturamento: R.\s81,40\nRecebido.*30,60\nTicket médio: R.\s40,70/)
 const mes=texto(await c.enviar('metricas do mes'))
 assert.match(mes,/01\/01\/2026 a 10\/01\/2026/)
 assert.match(mes,/Faltas: 1\nCancelamentos: 1/)
 const dia=texto(await c.enviar('Métricas de 9/1/2026'))
 assert.match(dia,/09\/01\/2026\nAtendimentos: 1/)
 assert.match(dia,/Recebido.*0,00/)
 assert.equal(dia,texto(await c.enviar('Métricas do dia 09/01')))
 assert.doesNotMatch(semana+mes+dia,/João|Silva/)
 assert(c.consultas.every(a=>a.acao==='metricas'))
 assert.equal(await c.enviar('Métricas da semana',outro),null)
 c.revogar()
 assert.equal(await c.enviar('Métricas do mês'),null)
})

test('Métricas na virada do ano e datas inválidas não afetam confirmação pendente',async()=>{
 const c=cenario()
 c.avancar(Date.parse('2026-01-01T03:30:00Z')-c.agora())
 assert.match(texto(await c.enviar('Métricas desta semana')),/29\/12\/2025 a 01\/01\/2026/)
 assert.match(texto(await c.enviar('Métricas deste mês')),/01\/01\/2026\nAtendimentos: 0/)
 assert.match(texto(await c.enviar('Métricas de 29/02/2024')),/29\/02\/2024/)
 c.avancar(inicio-c.agora())
 const [sim]=botoes(await c.enviar('João das 15h faltou'))
 for(const comando of ['Métricas 29/02/2025','Métricas de 11/01','Métricas de amanhã','Métricas 31/04','Métricas 01/01/0000']){
  assert.match(texto(await c.enviar(comando)),/data válida/)
  assert.equal(c.consultas.at(-1).acao,'metricas')
  assert.equal(await c.enviar(comando,outro),null)
 }
 await c.enviar('Métricas do mês')
 assert.equal(c.mudancas.length,0)
 await c.enviar(sim)
 assert.equal(c.mudancas.length,1)
})
