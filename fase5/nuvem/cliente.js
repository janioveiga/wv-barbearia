// Apenas dados da conta atual em memória. O servidor decide se a vaga continua livre.
const moeda=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})
const dataBr=iso=>iso.split('-').reverse().join('/')
const diaMs=86400000
const diaExtenso=new Intl.DateTimeFormat('pt-BR',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})
const estados={agendado:'Agendado',iniciado:'Em atendimento',concluido:'Concluído',falta:'Falta',cancelado:'Cancelado'}

function criar(tag,classe='',...filhos){
 const no=document.createElement(tag)
 no.className=classe
 no.append(...filhos)
 return no
}
function botao(texto,acao,classe=''){
 const b=criar('button',classe,texto)
 b.type='button'
 b.onclick=acao
 return b
}
function escolha(id,nome,opcoes,valor,mudar){
 const select=criar('select')
 select.id=id
 for(const [chave,texto] of opcoes)select.add(new Option(texto,chave))
 select.value=valor
 select.onchange=()=>mudar(select.value)
 return criar('label','',nome,select)
}
function fim(hora,min){
 const [h,m]=hora.split(':').map(Number)
 const n=h*60+m+min
 return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
}

export function abrirCliente(rpc,encerrar,{avisosAtivos=false,visitante=null,retomar=null}={}){
 const raiz=document.getElementById('cliente')
 const loja=criar('div','cli-loja')
 const agendar=botao('Agendar',()=>agenda())
 const minhas=botao('Minhas reservas',()=>carregar(true))
 if(visitante){
  minhas.textContent='Entrar ou criar conta'
  minhas.onclick=()=>visitante(null)
 }
 const abas=criar('nav','',agendar,minhas)
 abas.setAttribute('aria-label','Reservas')
 const aviso=criar('p','','Carregando agenda…')
 aviso.id='cli-aviso'
 aviso.setAttribute('role','status')
 const tela=criar('div','cli-tela')
 raiz.replaceChildren(loja,abas,aviso,tela)
 let catalogo,servico,barbeiro='',dia,consultado
 let leitura=0,encerrado=false,salvando=false

 const profissional=id=>catalogo.professionals.find(p=>p.id===id)
 const corte=id=>catalogo.services.find(s=>s.id===id)
 function mudar(naLista,mensagem='',ocupar=false){
  leitura++
  agendar.disabled=minhas.disabled=ocupar
  agendar.setAttribute('aria-pressed',String(!naLista))
  minhas.setAttribute('aria-pressed',String(naLista))
  aviso.textContent=mensagem
  tela.replaceChildren()
  return leitura
 }
 function exibir(no){
  tela.append(no)
  const alvo=aviso.textContent?aviso:no.querySelector(':scope > h2')||no
  alvo.tabIndex=-1
  alvo.focus({preventScroll:true})
  if(raiz.getBoundingClientRect().top<0)raiz.scrollIntoView({block:'start'})
 }
 function erro(e,retomar){
  if(e.status===401||e.status===403)return encerrar()
  const texto=e.status===422?'Confira a data e as regras da reserva.':'Não foi possível atualizar. Confira sua conexão.'
  aviso.textContent=texto
  tela.replaceChildren(botao('Tentar novamente',retomar))
  tela.firstChild.focus()
 }
 async function carregar(naLista,mensagem=''){
  const n=mudar(naLista,'Atualizando…',true)
  try{
   const [dados,lista]=await Promise.all([rpc('catalogo',{}),naLista?rpc('ler',{}):null])
   if(n!==leitura)return
   catalogo=dados
   consultado=Date.now()
   if(!dia||dia<dados.today)dia=dados.today
   if(!corte(servico))servico=dados.services[0]?.id
   if(!profissional(barbeiro)||profissional(barbeiro).active===false)barbeiro=''
   const estado=criar('span',dados.open?'aberta':'fechada',dados.open?'Aberta':'Fechada')
   loja.replaceChildren(criar('strong','',dados.name),estado)
   if(retomar&&!naLista){
    const escolha=retomar
    retomar=null
    const s=corte(escolha.service)
    if(s)servico=s.id
    const p=profissional(escolha.professional)
    if(p&&p.active!==false)barbeiro=p.id
    if(escolha.date>=dados.today)dia=escolha.date
    if(!s||dia!==escolha.date||barbeiro!==(escolha.professional||'')||
       s.min!==escolha.expectedMinutes||Math.round(s.price*100)!==escolha.expectedCents){
     return agenda(null,'O serviço, o profissional ou a data mudou. Confira as opções novamente.')
    }
    const pedido={service:servico,date:dia}
    if(barbeiro)pedido.professional=barbeiro
    const vagas=await rpc('vagas',pedido)
    if(n!==leitura)return
    if(!vagas.times.includes(escolha.time))return agenda(null,'Esse horário não está mais disponível. Escolha outro horário.')
    return revisao('criar',null,dia,escolha.time)
   }
   if(naLista)reservas(lista.bookings,mensagem)
   else agenda(null,mensagem)
  }catch(e){
   if(n===leitura)erro(e,()=>carregar(naLista,mensagem))
  }
 }

 function agenda(original=null,mensagem=''){
  mudar(false,mensagem)
  const {today,services}=catalogo
  const professionals=catalogo.professionals.filter(p=>p.active!==false)
  if(!services.length||!professionals.length){
   exibir(criar('p','cli-bloco','A barbearia ainda não liberou serviços para agendar.'))
   return
  }
  let data=original?.date||dia
  const painel=criar('section','cli-bloco')
  if(original){
   painel.append(criar('h2','','Remarcar atendimento'),resumo(original))
  }else{
   painel.append(escolha('cli-servico','Serviço',services.map(s=>[s.id,s.name]),servico,v=>{servico=v;buscar()}))
  }
  const campos=criar('div','cli-campos')
  if(!original){
   campos.append(escolha('cli-barbeiro','Barbeiro',[['','Disponível'],...professionals.map(p=>[p.id,p.name])],barbeiro,v=>{barbeiro=v;buscar()}))
  }
  const input=criar('input')
  input.type='date'
  input.id='cli-dia'
  input.min=today
  input.max=new Date(Date.parse(today)+60*diaMs).toISOString().slice(0,10)
  input.value=data
  input.required=true
  input.oninput=()=>{
   data=input.value
   if(!original&&input.validity.valid)dia=data
   buscar()
  }
  campos.append(criar('label','','Dia',input))
  const detalhes=criar('p','cli-preco')
  const vagas=criar('div')
  vagas.id='cli-vagas'
  const titulo=criar('h2','','Horários livres')
  const feedback=criar('p')
  feedback.setAttribute('role','status')
  painel.append(detalhes,campos)
  const quando=criar('p')
  const horarios=criar('section','cli-bloco',titulo,quando,feedback,vagas)
  exibir(criar('div','cli-agenda',painel,horarios))
  buscar()
  async function buscar(){
   const n=++leitura
   const s=corte(servico)
   detalhes.textContent=original?'':s.min+' minutos · '+moeda.format(s.price)
   vagas.replaceChildren()
   quando.textContent=input.validity.valid?diaExtenso.format(new Date(data)):''
   if(!input.validity.valid){
    feedback.textContent='Escolha uma data entre '+dataBr(input.min)+' e '+dataBr(input.max)+'.'
    return
   }
   feedback.textContent='Buscando horários…'
   const dados=original?{id:original.id,date:data}:{service:servico,date:data}
   if(!original&&barbeiro)dados.professional=barbeiro
   try{
    const {times}=await rpc('vagas',dados)
    if(n!==leitura)return
    for(const hora of times){
     if(original?.date===data&&original.time===hora)continue
     vagas.append(botao(hora,()=>revisao(original?'remarcar':'criar',original,data,hora)))
    }
    feedback.textContent=vagas.childElementCount?'':'Sem outros horários livres. Escolha outro dia.'
   }catch(e){
    if(n!==leitura)return
    if(original&&[409,422].includes(e.status)){
     carregar(true,'A reserva pode ter mudado ou o prazo terminou. Confira os detalhes.')
    }else erro(e,()=>agenda(original))
   }
  }
 }

 function resumo(b){
  const r=criar('div','cli-resumo')
  r.append(criar('strong','',b.time+' – '+fim(b.time,b.min)),criar('span','',dataBr(b.date)),
   criar('div','',corte(b.service)?.name||'Serviço',' · ',moeda.format(b.price)),
   criar('p','',profissional(b.professional)?.name||'Barbeiro disponível'))
  return r
 }
 function prazo(b){
  const horas=profissional(b.professional)?.cancel??(!b.professional&&catalogo.professionals.length===1?catalogo.professionals[0].cancel:null)
  if(horas==null)return 'Confira o prazo para alterações em Minhas reservas após confirmar.'
  const inicio=Date.parse(b.date+'T'+b.time+'Z')
  // Aritmética no relógio da loja, sem usar o fuso do celular.
  const agora=Date.parse(catalogo.today+'T'+(catalogo.now||'00:00:00')+'Z')+Date.now()-consultado
  const limite=inicio-horas*3600000
  if(agora>=inicio||agora>limite)return null
  const iso=new Date(limite).toISOString()
  return 'Para remarcar ou cancelar, faça a alteração até '+dataBr(iso.slice(0,10))+' às '+iso.slice(11,16)+'.'
 }
 // O consentimento é da conta e nunca faz parte da confirmação de uma reserva.
 // Reusar o painel impede uma segunda leitura durante uma gravação em andamento.
 const nota=criar('p','','15 minutos antes de cada atendimento. O piloto ainda não envia mensagens.')
 const recado=criar('p')
 recado.setAttribute('role','status')
 const acaoLembrete=botao('',null)
 acaoLembrete.hidden=true
 const lembrete=criar('section','cli-bloco cli-lembrete',
  criar('div','',criar('h2','','Lembretes pelo WhatsApp'),nota,recado),acaoLembrete)
 let atualizando=false
 async function preferencia(enabled){
  if(encerrado||atualizando)return
  atualizando=true
  const consultando=enabled===undefined
  acaoLembrete.disabled=true
  recado.textContent=consultando?'Consultando preferência…':'Salvando preferência…'
  try{
   const resultado=await rpc(consultando?'ler':'salvar',consultando?{}:{enabled},'lembretes')
   if(encerrado)return
   if(typeof resultado?.available!=='boolean'||typeof resultado.enabled!=='boolean')throw Error()
   const ativo=resultado.enabled
   acaoLembrete.hidden=!resultado.available&&!ativo
   acaoLembrete.textContent=ativo?'Desativar lembretes':'Ativar lembretes'
   acaoLembrete.onclick=()=>preferencia(!ativo)
   recado.textContent=!resultado.available?'Para receber lembretes, é preciso ter um telefone verificado.':
    ativo?'Lembretes ativados.':'Lembretes desativados.'
  }catch(e){
   if(encerrado)return
   if(e.status===401||e.status===403)return encerrar()
   recado.textContent='Não foi possível confirmar sua preferência. Isso não afeta seus horários.'
   acaoLembrete.hidden=false
   acaoLembrete.textContent='Conferir preferência'
   acaoLembrete.onclick=()=>preferencia()
  }finally{
   atualizando=false
   acaoLembrete.disabled=false
  }
 }

 function reservas(lista,mensagem){
  mudar(true,mensagem)
  const proximas=lista.filter(b=>b.status==='agendado'||b.status==='iniciado')
  const anteriores=lista.filter(b=>b.status!=='agendado'&&b.status!=='iniciado').reverse()
  const grupo=criar('div','cli-lista')
  if(!proximas.length)grupo.append(criar('p','cli-bloco','Você não tem horários marcados.'))
  for(const b of [...proximas,...anteriores]){
   const cartao=criar('article','cli-bloco cli-reserva',criar('h2','',estados[b.status]),resumo(b))
   if(b.status==='agendado'){
    const inativo=profissional(b.professional)?.active===false
    if(inativo)cartao.append(criar('p','','Este barbeiro saiu da equipe. Fale com a barbearia para combinar outro atendimento.'))
    const limite=prazo(b)
    if(!inativo)cartao.append(criar('p','',limite??'Para alterar este horário, fale com a barbearia.'))
    if(limite!==null)cartao.append(criar('div','cli-acoes',
     ...(inativo?[]:[botao('Remarcar',()=>agenda(b))]),
     botao('Cancelar reserva',()=>revisao('cancelar',b))))
   }
   grupo.append(cartao)
  }
  if(avisosAtivos){
   tela.append(lembrete)
   preferencia()
  }
  exibir(grupo)
 }

 function revisao(acao,original,data,hora){
  const cancelar=acao==='cancelar'
  mudar(cancelar)
  const s=corte(servico)
  const b=cancelar?original:{...(original||{service:servico,professional:barbeiro,min:s.min,price:s.price}),date:data,time:hora}
  const painel=criar('section','cli-bloco',criar('h2','',cancelar?'Cancelar este horário?':'Confira seu horário'),resumo(b))
  if(cancelar)painel.append(criar('p','','O horário ficará livre para outra pessoa.'))
  else{
   if(original)painel.append(criar('p','','Substitui o horário de '+dataBr(original.date)+' às '+original.time+'.'))
   painel.append(criar('p','','Pagamento na barbearia. ',prazo(b)??'Para alterar este horário, fale com a barbearia.'))
  }
  const dados=original?{id:original.id,version:original.version}:{id:crypto.randomUUID(),service:servico,expectedCents:Math.round(s.price*100),expectedMinutes:s.min}
  if(!cancelar)Object.assign(dados,{date:data,time:hora})
  if(!original&&barbeiro)dados.professional=barbeiro
  const rotulo={criar:'Confirmar reserva',remarcar:'Confirmar remarcação',cancelar:'Confirmar cancelamento'}
  painel.append(criar('div','cli-acoes',
   visitante?botao('Entrar para confirmar',()=>visitante(dados),'cli-principal'):
    botao(rotulo[acao],()=>salvar(acao,dados),'cli-principal'),
   botao('Voltar',()=>cancelar?carregar(true):agenda(original))))
  exibir(painel)
 }
 async function salvar(acao,dados){
  if(salvando||encerrado)return
  salvando=true
  mudar(acao==='cancelar','Salvando…',true)
  try{
   const {bookings}=await rpc(acao,dados)
   if(encerrado)return
   reservas(bookings,{criar:'Reserva confirmada.',remarcar:'Horário remarcado.',cancelar:'Reserva cancelada.'}[acao])
  }catch(e){
   if(encerrado)return
   if([401,403].includes(e.status))return encerrar()
   if([409,422].includes(e.status)){
    if(acao==='criar')carregar(false,'O horário ou o serviço mudou. Confira o valor e os horários novamente.')
    else carregar(true,'A reserva pode ter mudado ou o prazo terminou. Confira os detalhes.')
   }else carregar(true,'Não recebemos a confirmação. Confira suas reservas antes de tentar de novo.')
  }finally{salvando=false}
 }
 carregar(false)
 return ()=>{encerrado=true;leitura++;raiz.replaceChildren()}
}
