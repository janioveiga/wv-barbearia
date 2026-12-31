// Um processo por número comercial. Sem persistência das mensagens nem dos nomes.
import {randomUUID} from 'node:crypto'

const prazo=5*60*1000
const calendario=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const reais=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})
const moeda=n=>reais.format(n/100)
const texto=body=>({type:'text',text:{body}})
const opcoes=(body,itens)=>({type:'interactive',interactive:{
 type:'button',body:{text:body},action:{buttons:itens.map(([id,title])=>({type:'reply',reply:{id,title}}))}
}})
const normalizar=s=>s.normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toLowerCase()
const ajuda='Use “João das 15h faltou”, “Concluir às 15h” ou “Métricas de hoje”. Também aceito “Métricas da semana”, “Métricas do mês” e “Métricas de 15/03/2025”. Para cadastrar, use “Novo cliente Nome, telefone ou e-mail”.'
const resultadoReserva=(status,paid)=>status==='falta'?'Falta registrada.':paid?'Atendimento concluído e recebimento registrado.':'Atendimento concluído. Pagamento pendente.'
const expirou='Esse botão venceu ou a reserva mudou. Confira a agenda e peça de novo.'
// O dia já está no calendário da loja. UTC serve apenas para a aritmética de datas.
function periodo(frase,hoje){
 const deslocar=dias=>new Date(Date.parse(hoje)+dias*86400000).toISOString().slice(0,10)
 if(/^metricas(?: (?:de )?hoje)?$/.test(frase))return {inicio:hoje,fim:hoje}
 if(/^metricas (?:de )?ontem$/.test(frase))return {inicio:deslocar(-1),fim:deslocar(-1)}
 if(/^metricas (?:(?:da|desta|dessa) )?semana$/.test(frase)){
  const diasDesdeSegunda=(new Date(hoje).getUTCDay()+6)%7
  return {inicio:deslocar(-diasDesdeSegunda),fim:hoje}
 }
 if(/^metricas (?:(?:do|deste|desse) )?mes$/.test(frase))return {inicio:hoje.slice(0,8)+'01',fim:hoje}
 const data=/^metricas (?:(?:de|do dia|dia) )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(frase)
 if(!data)return {}
 const [,dia,mes,ano=hoje.slice(0,4)]=data
 const alvo=ano+'-'+mes.padStart(2,'0')+'-'+dia.padStart(2,'0')
 if(ano==='0000'||alvo>hoje||!Number.isFinite(Date.parse(alvo))||new Date(alvo).toISOString().slice(0,10)!==alvo)return {}
 return {inicio:alvo,fim:alvo}
}
function resumo(totais,{inicio,fim}){
 if(!inicio||totais.invalido)return texto('Informe uma data válida até hoje, como “Métricas de 15/03/2025”, ou peça “Métricas da semana” ou “Métricas do mês”.')
 const {atendimentos,faltas,cancelamentos,faturamento,recebido}=totais
 if(![atendimentos,faltas,cancelamentos,faturamento,recebido].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Métricas indisponíveis')
 const data=dia=>dia.split('-').reverse().join('/')
 return texto([
   'Sua agenda · '+(inicio===fim?data(inicio):data(inicio)+' a '+data(fim)),
   'Atendimentos: '+atendimentos,
   'Faltas: '+faltas,
   'Cancelamentos: '+cancelamentos,
   'Faturamento: '+moeda(faturamento),
   'Recebido desses serviços: '+moeda(recebido),
   'Ticket médio: '+(atendimentos?moeda(faturamento/atendimentos):'—')
 ].join('\n'))
}
function interpretar(frase){
 // Somente frases completas. Nunca tenta adivinhar o sentido de uma negação.
 if(!frase||frase.length>100||/\b(nao|nunca|ontem|amanha|cancelar|desfazer)\b/.test(frase))return
 const falta=frase.endsWith(' faltou')
 if(!falta&&!frase.startsWith('concluir '))return
 const alvo=(falta?frase.slice(0,-7):frase.slice(9)).replace(/^(?:o|a) /,'')
 const partes=alvo.match(/^(?:(?<nome>[a-z]+(?: [a-z]+)*) )?(?:(?:das|as) )?(?<hora>[01]?\d|2[0-3])(?:h(?<minuto>[0-5]\d)?|:(?<mm>[0-5]\d))$/)
 if(!partes)return /^[a-z ]+$/.test(alvo)?{semHora:true}:undefined
 const {nome,hora,minuto,mm}=partes.groups
 return {falta,nome:nome?.replace(/(^| )(das|as)$/,'')||undefined,time:hora.padStart(2,'0')+':'+(minuto||mm||'00')}
}

export function respostaConfirmada(salvo){
 if(salvo.undo)return texto('Alteração desfeita. A reserva voltou ao estado anterior.')
 if(!['concluido','falta'].includes(salvo.status))return texto(expirou)
 const resultado=resultadoReserva(salvo.status,salvo.paid)
 return salvo.desfazer?opcoes(resultado,[[salvo.desfazer,'Desfazer']]):texto(resultado)
}

export function criarAssistente({consultar,confirmarVinculo,avisarFila,persistir=false,agora=Date.now}){
 const pendencias=new Map()
 async function oferecer(de,contexto,body,itens){
  const botoes=itens.map(([title,status,paid])=>({id:randomUUID(),title,status,paid}))
  const pendente={...contexto,botoes,vence:agora()+prazo}
  if(persistir){
   const {vinculo,date,id,version,undo}=contexto
   const ok=await consultar(de,'oferecer',{vinculo,date,id,version,undo,botoes:botoes.map(({id,status,paid})=>({id,status,paid}))})
   if(!ok)return texto('Confira a agenda no aplicativo. Não foi possível preparar a confirmação.')
   pendencias.delete(de)
  }
  if(!persistir||contexto.cadastro)pendencias.set(de,pendente)
  // Não reter contato na memória quando não vier nenhuma outra mensagem.
  if(contexto.cadastro)setTimeout(()=>{
   if(pendencias.get(de)===pendente)pendencias.delete(de)
  },prazo).unref()
  return opcoes(body,botoes.map(b=>[b.id,b.title]))
 }
 return async mensagem=>{
  const {from:de,id:eventId}=mensagem
  const momento=agora()
  for(const [k,p] of pendencias)if(p.vence<=momento)pendencias.delete(k)
  const [hoje,hora]=calendario.format(momento).split(' ')
  const frase=mensagem.type==='text'?normalizar(mensagem.text.body):''
  // A única operação disponível antes da autorização é provar a posse do número.
  if(/^vincular\b/.test(frase)){
   const codigo=/^vincular ([0-9]{8})$/.exec(frase)?.[1]
   if(!codigo||!confirmarVinculo||await confirmarVinculo(de,codigo)!==true)return null
   pendencias.delete(de)
   return texto('WhatsApp vinculado. Envie “Métricas de hoje” para consultar sua agenda. Você pode remover o acesso no aplicativo.')
  }
  if(/^metricas\b/.test(frase)){
   const intervalo=periodo(frase,hoje)
   const totais=await consultar(de,'metricas',intervalo)
   if(!totais){pendencias.delete(de);return null}
   return resumo(totais,intervalo)
  }
  const date=hoje
  const agenda=await consultar(de,'agenda',{date})
  if(!agenda){pendencias.delete(de);return null}
  const {profissional,bookings,vinculo}=agenda
  if(!profissional||!Array.isArray(bookings))throw Error('Agenda indisponível')
  if(frase==='cancelar'){
   const havia=persistir?await consultar(de,'cancelar',{vinculo}):pendencias.has(de)
   pendencias.delete(de)
   return texto(havia?'Pedido cancelado. A agenda continua igual.':'Não há confirmação pendente.')
  }
  if(mensagem.type==='interactive'){
   const botao=mensagem.interactive.button_reply.id
   let p=pendencias.get(de)
   if(persistir){
    const salvo=await consultar(de,avisarFila?'confirmar_fila':'confirmar',{vinculo,botao,eventId})
    if(salvo?.enfileirado){avisarFila();return null}
    if(!salvo||salvo.conflict)return texto(expirou)
    if(salvo.cancelado){pendencias.delete(de);return texto('Pedido cancelado. A agenda continua igual.')}
    if(!salvo.cadastro)return respostaConfirmada(salvo)
   }
   const escolha=p?.botoes.find(b=>b.id===mensagem.interactive.button_reply.id)
   if(!escolha||p.profissional!==profissional||p.vinculo!==vinculo||(p.vence!==undefined&&p.vence<=agora())||p.date!==hoje)return texto(expirou)
   pendencias.delete(de)
   if(!escolha.status)return texto('Pedido cancelado. A agenda continua igual.')
   if(p.cadastro){
    const r=await consultar(de,'cadastrar',{profissional,vinculo,...p.cadastro})
    if(!r)return null
    return texto(r.created?'Cliente cadastrado.':'Confira se o contato já está na lista de clientes.')
   }
   const reserva=bookings.find(b=>b.id===p.id&&b.version===p.version)
   if(!reserva)return texto(expirou)
   const {status,paid}=escolha
   const anterior={status:reserva.status,paid:reserva.paid}
   const r=await consultar(de,'alterar',{profissional,vinculo,id:p.id,version:p.version,status,paid,eventId,undo:p.undo})
   if(!r)return null
   if(r.conflict||!r.version)return texto('A agenda mudou. Confira a reserva no aplicativo antes de tentar de novo.')
   if(p.undo)return texto('Alteração desfeita. A reserva voltou ao estado anterior.')
   const resultado=resultadoReserva(status,paid)
   return oferecer(de,{profissional,vinculo,id:p.id,version:r.version,undo:true,date},resultado,[['Desfazer',anterior.status,anterior.paid]])
  }
  if(/^novo cliente\b/.test(frase)){
   if(persistir)await consultar(de,'cancelar',{vinculo})
   pendencias.delete(de)
   const partes=mensagem.text.body.trim().match(/^novo\s+cliente\s+([^,]+),\s*(.+)$/iu)
   const name=partes?.[1].trim().replace(/\s+/g,' ')
   let contact=partes?.[2].trim().toLowerCase()
   const erro=texto('Use “Novo cliente Nome, telefone com DDD” ou informe o e-mail depois da vírgula.')
   if(!name||name.length>50||!/^\p{L}[\p{L}\p{M} ’'.-]*$/u.test(name)||!contact||contact.length>254)return erro
   if(contact.includes('@')){
    if(!/^[^@\s,]+@[^@\s,]+\.[a-z]{2,}$/.test(contact))return erro
   }else{
    contact=contact.replace(/[ ()-]/g,'')
    if(/^[1-9]\d(?:9\d{8}|[2-5]\d{7})$/.test(contact))contact='+55'+contact
    if(!/^\+55[1-9]\d(?:9\d{8}|[2-5]\d{7})$/.test(contact))return erro
   }
   const resumoContato=contact.includes('@')?'e-mail iniciado por '+contact[0]:'telefone final '+contact.slice(-4)
   return oferecer(de,{profissional,vinculo,date, cadastro:{id:randomUUID(),name,contact}},
     'Cadastrar '+name+' com '+resumoContato+'?',[['Confirmar','cadastrar'],['Cancelar']])
  }
  const pedido=interpretar(frase)
  if(!pedido)return texto(ajuda)
  if(pedido.semHora)return texto('Informe também o horário. Por exemplo, “João das 15h faltou”.')
  if(pedido.time>hora)return texto('Esse horário ainda não chegou. Confira a agenda de hoje.')
  const candidatas=bookings.filter(b=>b.time===pedido.time&&b.date===hoje&&
   (!pedido.nome||(' '+normalizar(b.name)+' ').includes(' '+pedido.nome+' '))&&
   ['agendado','iniciado'].includes(b.status))
  if(candidatas.length!==1)return texto(candidatas.length?'Há mais de uma reserva. Confira o nome e o horário no aplicativo.':
   'Não encontrei uma reserva em aberto para esse horário. Confira a agenda no aplicativo.')
  const b=candidatas[0]
  const primeiroNome=b.name.trim().split(/\s/)[0].replace(/[^\p{L}'-]/gu,'').slice(0,30)
  const descricao=(primeiroNome||'Cliente')+' · hoje às '+b.time+' · '+reais.format(b.price)
  const contexto={profissional,vinculo,id:b.id,version:b.version,date,undo:false}
  return pedido.falta?
   oferecer(de,contexto,descricao+'\nRegistrar falta?',[['Confirmar','falta',false],['Cancelar']]):
   oferecer(de,contexto,descricao+'\nConcluir atendimento?',[['Recebi tudo','concluido',true],['Ainda não recebi','concluido',false],['Cancelar']])
 }
}
