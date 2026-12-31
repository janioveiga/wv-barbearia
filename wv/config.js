const cfgCan=()=>role==='Dono'&&!offline
const avisosDemo=new Map()
function cfgCommit(msg){
 closeModal(); render();toast(msg)
}
async function cfgToggle(){
 if(!cfgCan())return
 if(wvLocal){
  if(!await localRequest('PUT','loja',{open:!settings.open}))return
  if(role!=='Dono'){render();return}
 }else settings.open=!settings.open
 cfgCommit(settings.open?'Loja aberta':'Loja fechada · reservas mantidas')
}
function cfgService(i){
 if(wvLocal&&!nuvem)return toast('A agenda local usa o catálogo fixo. Edite os serviços no protótipo avulso.')
 if(!cfgCan())return
 const s=services[i]
 modal(s?'Editar serviço':'Novo serviço',`<form class="stack" onsubmit="event.preventDefault();cfgStore(this,${i});return false">
 <label>Nome<input name="serviceName" maxlength="40" required value="${esc(s?.name||'')}"></label>
 <label>Preço em reais<input name="price" inputmode="decimal" required value="${String(s?.price??'').replace('.',',')}"></label>
 <label>Duração em minutos<input name="duration" type="number" required min="1" max="720" value="${s?.min??30}"></label>
 <small>As reservas feitas antes da edição mantêm o preço e a duração combinados.</small>
 <output class="accent"></output><button class="primary">Salvar serviço</button></form>`)
}
function cfgStore(f,i){
 if(!cfgCan())return
 const name=f.elements.serviceName.value.trim(),price=metMoney(f.elements.price.value),min=Number(f.elements.duration.value)
 if(!name||!price||!Number.isInteger(min)||min<1||[settings,...(settings.week||[])].some(day=>day&&min+settings.prep>day.end-day.start)||services.some((s,k)=>i!==k&&s.name.toLowerCase()===name.toLowerCase())){
 f.querySelector('output').textContent='Use um nome diferente dos serviços atuais, um preço maior que zero e uma duração que caiba em todos os turnos.';return
 }
 if(nuvem)return salvarServico(f,i,{name,price,min})
 services[i]={name,price,min}
 cfgCommit('Serviço salvo')
}
const cfgDays=['Domingo','Segunda','Terça','Quarta','Quinta','Sexta','Sábado']
function cfgWeekEditor(){
 const week=settings.week
 const row=i=>{
  const day=week?week[i]:settings
  const time=(key,label)=>`<input type="time" required name="${key}${i}" aria-label="${label} de ${cfgDays[i].toLowerCase()}" value="${hour((day||settings)[key])}" ${day?'':'disabled hidden'}>`
  return `<div class="cfgDay">
   <label><input type="checkbox" name="work${i}" ${day?'checked':''} onchange="cfgWorkday(this)">${cfgDays[i]}</label>
   ${time('start','Início')}${time('end','Fim')}<small ${day?'hidden':''}>Folga</small></div>`
 }
 return `<label class="cfgWeekly">Personalizar semana<input type="checkbox" name="weekly" aria-controls="cfgWeek" ${week?'checked':''} onchange="cfgToggleWeek(this)"></label>
 <fieldset id="cfgWeek" ${week?'':'disabled hidden'}>
 <legend>Os dias marcados seguem os horários abaixo. Desmarque as folgas.</legend>
 <div class="cfgDay cfgDayHead" aria-hidden="true"><span>Dia</span><span>Início</span><span>Fim</span></div>
 ${[1,2,3,4,5,6,0].map(row).join('')}
 </fieldset>`
}
function cfgToggleWeek(toggle){
 const f=toggle.form,week=f.querySelector('#cfgWeek')
 week.disabled=week.hidden=!toggle.checked
 if(toggle.checked&&!settings.week&&!week.dataset.started){
  for(const i of cfgDays.keys())for(const key of ['start','end'])f.elements[key+i].value=f.elements[key].value
  week.dataset.started='true'
 }
}
function cfgWorkday(toggle){
 const row=toggle.closest('.cfgDay')
 row.querySelector('small').hidden=toggle.checked
 for(const input of row.querySelectorAll('input[type=time]'))input.disabled=input.hidden=!toggle.checked
}
function cfgHours(){
 if(offline||role==='Cliente')return
 const input=(label,key,type='number',max=120,min=0)=>`<label>${label}<input required name="${key}" ${role==='Barbeiro'&&['step','lead','cancel'].includes(key)?'readonly':''} type="${type}" ${type==='time'?'':'min="'+min+'" max="'+max+'"'} value="${type==='time'?hour(settings[key]):settings[key]}"></label>`
 modal('Turno e reservas',`<form class="stack" onsubmit="event.preventDefault();cfgSchedule(this);return false">
 <div class="cfgPair">${input('Início','start','time')}${input('Fim','end','time')}</div>
 ${cfgWeekEditor()}
 ${input('Preparo entre clientes, em minutos','prep')}
 ${input('Intervalo entre opções de horário, em minutos','step','number',120,1)}
 ${input('Antecedência mínima para agendar, em minutos','lead','number',10080)}
 ${input('Horas de antecedência para cancelar ou remarcar','cancel','number',168)}
 ${role==='Barbeiro'?'<small>O dono define as opções de horário e os prazos de reserva.</small>':''}
 <output class="accent" tabindex="-1" role="alert"></output><button class="primary">Salvar horários</button></form>`)
}
async function cfgSchedule(f){
 const error=message=>{
  const note=f.querySelector('output')
  note.textContent=message
  note.focus()
 }
 if(offline||role==='Cliente')return
 const v=k=>f.elements[k].value,start=clock(v('start')),end=clock(v('end')),step=+v('step'),prep=+v('prep'),lead=+v('lead'),cancel=+v('cancel')
 if(step<1||end<=start||services.some(s=>s.min+prep>end-start)){
 return error('Ajuste o início ou o fim do turno. É preciso ter tempo para o serviço mais longo e o preparo.')
 }
 if(role==='Barbeiro'&&(settings.step!==step||settings.lead!==lead||settings.cancel!==cancel))return
 const data={start,end,step,prep,lead,cancel}
 if(f.elements.weekly?.checked){
  data.week=cfgDays.map((_,i)=>f.elements['work'+i].checked?{start:clock(v('start'+i)),end:clock(v('end'+i))}:null)
  if(!data.week.some(Boolean))return error('Escolha pelo menos um dia de trabalho.')
  const min=prep+Math.max(1,...services.map(s=>s.min))
  const invalid=data.week.findIndex(day=>day&&!(day.end-day.start>=min))
  if(invalid!==-1)return error('Ajuste o horário de '+cfgDays[invalid].toLowerCase()+'. Reserve pelo menos '+min+' minutos para o serviço e o preparo.')
 }
 const conflicts=bookings.filter(b=>{
  if(b.day<0||!active(b))return false
  const shift=shiftForDay(b.day,data)
  return !shift||clock(b.time)<shift.start||clock(b.time)+(b.min??services[b.service].min)+(b.prep??settings.prep)>shift.end
 })
 const warning=conflicts.length===1?'Uma reserva pode ficar':'Há '+conflicts.length+' reservas que podem ficar'
 if(conflicts.length&&!confirm(warning+' fora do turno. Manter as reservas e salvar os novos horários?'))return
 if(wvLocal){
  const controls=[...f.elements].filter(el=>!el.disabled)
  controls.forEach(el=>el.disabled=true)
  const issue=await localSaveShift(data)
  controls.forEach(el=>el.disabled=false)
  if(!f.isConnected||!$('sheet').open){render();return}
  if(issue)return error(issue)
 }else {
  if(!data.week)delete settings.week
  Object.assign(settings,data)
 }
 cfgCommit('Horários salvos. As reservas foram mantidas.')
}
async function cfgPreferencias(acao,dados){
 if(nuvem)return consultarEquipe('avisos',acao,dados)
 if(acao==='salvar')avisosDemo.set(role,{...dados})
 return {status:200,resultado:{alerts:false,summary:false,reminder:false,minutes:15,morning:480,...avisosDemo.get(role)}}
}
// Mantém o formulário da sessão enquanto há edição ou uma gravação em andamento.
let rascunhoAvisos
function cfgPainelAvisos(){
 queueMicrotask(()=>{
  const section=$('cfgAvisos')
  if(!section||!avisosAtivos)return
  if(rascunhoAvisos)section.replaceWith(rascunhoAvisos)
  else cfgLerAvisos(section)
 })
 return `<section id="cfgAvisos" aria-labelledby="titulo-avisos">
  <div class="cfgLine cfgHeading"><h2 id="titulo-avisos">Avisos pelo WhatsApp</h2></div>
  <p class="cfgNote">${nuvem?'Neste piloto, você pode salvar suas preferências.':'Suas escolhas valem só nesta demonstração.'} Nenhuma mensagem será enviada.</p>
  <div class="cfgAvisosCorpo"></div></section>`
}
function cfgDadosAvisos(d){
 return d&&['reminder','summary','alerts'].every(k=>typeof d[k]==='boolean')&&
  Number.isInteger(d.minutes)&&d.minutes>=1&&d.minutes<=120&&
  Number.isInteger(d.morning)&&d.morning>=0&&d.morning<1440
}
async function cfgLerAvisos(section){
 const area=section.querySelector('.cfgAvisosCorpo')
 area.innerHTML='<p role="status">Carregando preferências…</p>'
 try{
  const {status,resultado:d}=await cfgPreferencias('ler',{})
  if(!section.isConnected)return
  if(status!==200||!cfgDadosAvisos(d))throw Error()
  area.innerHTML=`<form>
   <fieldset>
    <div>
     <label class="cfgLine">Lembrar antes do atendimento<input type="checkbox" name="reminder" aria-controls="cfgMinutos"></label>
     <label class="cfgAvisoHora" id="cfgMinutos">Minutos antes<input name="minutes" type="number" required inputmode="numeric" min="1" max="120"></label>
    </div>
    <div>
     <label class="cfgLine">Resumo da manhã<input type="checkbox" name="summary" aria-controls="cfgManha"></label>
     <label class="cfgAvisoHora" id="cfgManha">Horário do resumo<input name="morning" type="time" required></label>
    </div>
    <label class="cfgLine">Mudanças na agenda de hoje<input type="checkbox" name="alerts"></label>
   </fieldset>
   <div class="cfgAvisosAcoes"><output role="status"></output>
    <button class="cfgEdit" type="button" hidden>Descartar</button>
    <button class="primary" disabled>Salvar preferências</button>
   </div>
  </form>`
  const form=area.querySelector('form'),campos=form.elements
  const salvar=form.querySelector('.primary'),descartar=form.querySelector('.cfgEdit')
  const retorno=form.querySelector('output'),grupo=form.querySelector('fieldset')
  for(const k of ['reminder','summary','alerts'])campos[k].checked=d[k]
  campos.minutes.value=d.minutes
  campos.morning.value=hour(d.morning)
  function alternar(){
   for(const [opcao,campo] of [['reminder','minutes'],['summary','morning']]){
    const input=campos[campo]
    if(!campos[opcao].checked)input.value=campo==='minutes'?d.minutes:hour(d.morning)
    input.parentElement.hidden=input.disabled=!campos[opcao].checked
   }
  }
  alternar()
  function editar(ativo){
   if(ativo)rascunhoAvisos=section
   else if(rascunhoAvisos===section)rascunhoAvisos=null
   section.dataset.editando=ativo?'sim':'nao'
   salvar.disabled=descartar.hidden=!ativo
  }
  form.oninput=()=>{
   alternar()
   editar(true)
   retorno.textContent=''
  }
  descartar.onclick=()=>{
   editar(false)
   cfgLerAvisos(section)
  }
  form.onsubmit=async evento=>{
   evento.preventDefault()
   if(salvar.disabled||!avisosAtivos)return
   if(offline){retorno.textContent='Reconecte para salvar suas preferências.';return}
   const dados={alerts:campos.alerts.checked,summary:campos.summary.checked,reminder:campos.reminder.checked,
    minutes:campos.minutes.disabled?d.minutes:campos.minutes.valueAsNumber,
    morning:campos.morning.disabled?d.morning:clock(campos.morning.value)}
   if(!cfgDadosAvisos(dados))return
   salvar.disabled=descartar.disabled=grupo.disabled=true
   retorno.textContent='Salvando…'
   try{
    const resposta=await cfgPreferencias('salvar',dados)
    if(resposta.status!==200||!cfgDadosAvisos(resposta.resultado)||
     Object.keys(dados).some(k=>dados[k]!==resposta.resultado[k]))throw Error()
    Object.assign(d,dados)
    editar(false)
    retorno.textContent='Preferências salvas.'
   }catch{
    salvar.disabled=false
    retorno.textContent='Não foi possível confirmar. Confira a conexão e tente de novo.'
   }finally{
    descartar.disabled=grupo.disabled=false
   }
  }
 }catch{
  area.innerHTML='<p role="status">Não foi possível carregar suas preferências.</p><button class="cfgEdit">Tentar de novo</button>'
  area.querySelector('button').onclick=()=>cfgLerAvisos(section)
 }
}
// A confirmação depende de uma mensagem recebida do número informado.
// O código só fica no painel atual. Voltar aos ajustes consulta apenas o estado.
function cfgPainelVinculo(){
 queueMicrotask(()=>{
  const area=$('cfgVinculo')
  if(area&&vinculoWhatsApp&&!area.dataset.iniciado)cfgVinculo(area)
 })
 return `<section id="cfgVinculo" aria-labelledby="titulo-vinculo">
 <div class="cfgLine cfgHeading"><h2 id="titulo-vinculo">Meu WhatsApp</h2></div>
 <div class="vinculoCorpo"></div><output role="status">Consultando vínculo…</output></section>`
}
function cfgVinculo(area){
 area.dataset.iniciado='sim'
 const corpo=area.querySelector('.vinculoCorpo'),aviso=area.querySelector('output')
 let ocupado=false,tempo
 function acao(nome,executar){
  const btn=document.createElement('button')
  btn.type='button'
  btn.className='cfgEdit'
  btn.textContent=nome
  btn.onclick=()=>{if(!ocupado)executar()}
  return btn
 }
 function exibir(texto,botoes,editando=false){
  clearTimeout(tempo)
  area.dataset.editando=editando?'sim':'nao'
  const nota=document.createElement('p'),rodape=document.createElement('div')
  nota.className='cfgNote'
  nota.textContent=texto
  rodape.className='vinculoAcoes'
  rodape.append(...botoes)
  corpo.replaceChildren(nota,rodape)
  aviso.textContent=''
 }
 function formulario(){
  const enviar=acao('Gerar código',()=>{})
  enviar.type='submit'
  exibir('Use seu número pessoal para falar com o assistente.',[],true)
  const form=document.createElement('form')
  form.innerHTML='<label>Telefone com DDD<input type="tel" autocomplete="off" maxlength="22" placeholder="(38) 99999-0000"></label>'
  const campo=form.querySelector('input')
  const acoes=corpo.lastElementChild
  acoes.append(acao('Voltar',()=>consultar('ler')),enviar)
  form.append(acoes)
  corpo.append(form)
  campo.focus()
  form.onsubmit=e=>{
   e.preventDefault()
   let telefone=campo.value.trim().replace(/[ ()-]/g,'')
   if(/^[1-9]{2}\d{8,9}$/.test(telefone))telefone='55'+telefone
   telefone=telefone.replace(/^\+55/,'55')
   if(!/^55[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/.test(telefone)){
    aviso.textContent='Confira o telefone e inclua o DDD.'
    campo.focus()
    return
   }
   consultar('iniciar',{telefone})
  }
 }
 function mostrar(d,origem){
  if(d.ativo){
   function confirmado(){
    exibir('Número com final '+d.final+' vinculado. Você pode enviar comandos pelo WhatsApp.',[acao('Desvincular',()=>{
     exibir('O número com final '+d.final+' perderá o acesso ao assistente.',[acao('Manter',confirmado),acao('Confirmar desvínculo',()=>consultar('revogar'))],true)
     corpo.querySelector('button').focus()
    })])
   }
   confirmado()
  }else if(d.pendente){
   if(origem==='ler'&&corpo.querySelector('strong')){
    aviso.textContent='Ainda não recebemos sua confirmação.'
    return
   }
   exibir(d.codigo?'Envie esta mensagem do seu número para o WhatsApp oficial da barbearia em até 5 minutos. Não compartilhe o código.':'Há um código pendente. Se perdeu o código, cancele e gere outro.',[
    acao('Cancelar código',()=>consultar('cancelar')),acao('Verificar vínculo',()=>consultar('ler'))
   ],true)
   if(d.codigo){
    const comando=document.createElement('strong')
    comando.textContent='Vincular '+d.codigo
    corpo.lastElementChild.before(comando)
    tempo=setTimeout(()=>{
     if(area.isConnected&&comando.isConnected){
      comando.remove()
      if(!ocupado)consultar('ler')
     }
    },300000)
   }
  }else{
   exibir('Vincule seu número para consultar métricas e atualizar atendimentos por mensagem.',[acao('Vincular número',formulario)])
   if(origem==='revogar')aviso.textContent='Número desvinculado.'
   if(origem==='cancelar')aviso.textContent='Código cancelado.'
  }
 }
 async function consultar(tipo,dados={}){
  if(ocupado||!area.isConnected||!vinculoWhatsApp)return
  ocupado=true
  area.dataset.editando='sim'
  corpo.querySelectorAll('button,input').forEach(el=>el.disabled=true)
  aviso.textContent='Consultando vínculo…'
  try{
   const {status,resultado:d}=await consultarEquipe('meuWhatsApp',tipo,dados)
   if(!area.isConnected)return
   if(status!==200||typeof d?.ativo!=='boolean'||typeof d.pendente!=='boolean'||(d.ativo&&(!/^\d{4}$/.test(d.final)||d.pendente))||
      (tipo==='iniciar'&&(!d.pendente||typeof d.codigo!=='string'||!/^\d{8}$/.test(d.codigo))))throw Error()
   mostrar({ativo:d.ativo,final:d.final,pendente:d.pendente,codigo:tipo==='iniciar'?d.codigo:null},tipo)
  }catch{
   if(!area.isConnected)return
   exibir(tipo==='iniciar'?'Não foi possível confirmar a geração. Confira o número e aguarde um minuto antes de tentar novamente.':'Não foi possível consultar o vínculo. Confira a conexão e tente novamente.',[acao('Tentar de novo',()=>consultar('ler'))])
  }finally{
   ocupado=false
   corpo.querySelectorAll('button,input').forEach(el=>el.disabled=false)
  }
 }
 consultar('ler')
}
// O limite cobre as tentativas de aviso da loja, inclusive se o envio falhar.
let rascunhoOrcamento
const cfgPodeOrcar=()=>nuvem&&role==='Dono'&&avisosAtivos&&orcamentoWhatsApp
function cfgPainelOrcamento(){
 queueMicrotask(()=>{
  const area=$('cfgOrcamento')
  if(!area||!cfgPodeOrcar())return
  if(rascunhoOrcamento)area.replaceWith(rascunhoOrcamento)
  else cfgLerOrcamento(area)
 })
 return `<section id="cfgOrcamento" aria-labelledby="titulo-orcamento">
  <div class="cfgLine cfgHeading"><h2 id="titulo-orcamento">Limite de avisos</h2></div>
  <div class="orcCorpo"></div></section>`
}
function cfgCentavos(valor){
 const partes=/^(\d{1,2})(?:[,.](\d{1,2}))?$/.exec(valor.trim())
 if(!partes)return null
 const centavos=Number(partes[1])*100+Number((partes[2]||'').padEnd(2,'0'))
 return centavos<=5000?centavos:null
}
function cfgOrcamentoValido(d){
 return d&&typeof d.incompleto==='boolean'&&['tetoCentavos','tarifaCentavos','usadoCentavos','quantidade','limiteMensal','restantes']
  .every(k=>Number.isSafeInteger(d[k])&&d[k]>=0)&&d.tetoCentavos<=5000&&d.tarifaCentavos<=5000
}
async function cfgLerOrcamento(section){
 const area=section.querySelector('.orcCorpo')
 area.innerHTML='<p role="status">Consultando limite…</p>'
 try{
  const {status,resultado:d}=await consultarEquipe('avisos','orcamento',{})
  if(!section.isConnected||!cfgPodeOrcar())return
  if(status!==200||!cfgOrcamentoValido(d))throw Error()
  area.innerHTML=`<div class="cfgLine cfgRule"><span>Reservado neste mês</span><b></b></div>
   <p class="cfgNote orcEstado"></p><p class="cfgNote orcEntrega" hidden></p>
   <p class="cfgNote">A estimativa inclui tentativas que falharam e exclui respostas a comandos. Consulte a fatura da Meta para saber o valor cobrado.</p>
   <form><fieldset class="cfgPair">
    <label>Limite mensal (R$)<input name="tetoCentavos" inputmode="decimal" aria-describedby="orcAjuda" required></label>
    <label>Máximo por aviso (R$)<input name="tarifaCentavos" inputmode="decimal" aria-describedby="orcAjuda" required></label>
   </fieldset>
   <p class="cfgNote" id="orcAjuda">Informe até R$ 50,00. Use a maior tarifa prevista por aviso. Zero em qualquer campo pausa os avisos.</p>
   <div class="orcAcoes"><output role="status"></output><button class="cfgEdit" type="button" hidden>Descartar</button>
    <button class="primary" disabled>Salvar limite</button></div></form>`
  const form=area.querySelector('form'),grupo=form.querySelector('fieldset'),aviso=form.querySelector('output')
  form.noValidate=true
  const salvar=form.querySelector('.primary'),descartar=form.querySelector('.cfgEdit')
  const campos=[form.elements.tetoCentavos,form.elements.tarifaCentavos]
  const reais=v=>(v/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})
  function mostrar(o){
   area.querySelector('b').textContent=o.incompleto?'—':'R$ '+reais(o.usadoCentavos)
   area.querySelector('.orcEstado').textContent=o.incompleto?'Avisos pausados. Há tentativas sem tarifa registrada neste mês.':
    !o.limiteMensal?'Envios bloqueados. A loja ainda não tem uma cota de avisos.':
    !o.tetoCentavos||!o.tarifaCentavos?'Avisos pausados.':
    !o.restantes?'O limite deste mês foi atingido.':
    o.restantes===1?'O limite permite mais um aviso neste mês.':'O limite permite mais '+o.restantes+' avisos neste mês.'
   const entrega=area.querySelector('.orcEntrega')
   entrega.hidden=!(o.quantidade>0&&[o.entregues,o.falhas].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=o.quantidade))
   entrega.textContent=entrega.hidden?'':[
    o.quantidade===1?'1 tentativa':o.quantidade+' tentativas',
    o.entregues===1?'1 entregue':o.entregues+' entregues',
    (o.falhas===1?'1 falha confirmada':o.falhas+' falhas confirmadas')+' pela Meta'
   ].join(' · ')
   for(const input of campos)input.value=reais(o[input.name])
  }
  mostrar(d)
  function editar(ativo){
   if(ativo)rascunhoOrcamento=section
   else if(rascunhoOrcamento===section)rascunhoOrcamento=null
   section.dataset.editando=ativo?'sim':'nao'
   salvar.disabled=descartar.hidden=!ativo
  }
  form.oninput=()=>{
   editar(true)
   aviso.textContent=''
   for(const input of campos)input.removeAttribute('aria-invalid')
  }
  descartar.onclick=()=>{
   editar(false)
   cfgLerOrcamento(section)
  }
  form.onsubmit=async e=>{
   e.preventDefault()
   if(salvar.disabled||!cfgPodeOrcar())return
   const dados={}
   for(const campo of campos){
    const centavos=cfgCentavos(campo.value)
    if(centavos===null){
     aviso.textContent='Use um valor de R$ 0,00 a R$ 50,00 com até duas casas decimais.'
     campo.setAttribute('aria-invalid','true')
     campo.focus()
     return
    }
    dados[campo.name]=centavos
   }
   salvar.disabled=descartar.disabled=grupo.disabled=true
   aviso.textContent='Salvando…'
   try{
    const {status,resultado:r}=await consultarEquipe('avisos','definir_orcamento',dados)
    if(status!==200||!cfgOrcamentoValido(r)||campos.some(c=>r[c.name]!==dados[c.name]))throw Error()
    mostrar(r)
    editar(false)
    aviso.textContent='Limite salvo.'
   }catch{
    salvar.disabled=false
    aviso.textContent='Não foi possível confirmar. Confira a conexão e tente de novo.'
   }finally{
    descartar.disabled=grupo.disabled=false
   }
  }
 }catch{
  area.innerHTML='<p role="status">Não foi possível consultar o limite.</p><button class="cfgEdit">Tentar de novo</button>'
  area.querySelector('button').onclick=()=>cfgLerOrcamento(section)
 }
}
function config(){
 const s=settings,owner=role==='Dono'
 const action=(fn,text,enabled=owner)=>enabled&&(nuvem||!wvLocal||fn==='cfgToggle()'||fn==='cfgHours()')?`<button class="cfgEdit" onclick="${fn}" ${offline?'disabled':''}>${text}</button>`:''
 const mins=n=>n===1?'1 minuto':n+' minutos'
 const rows=[
  ['Expediente',s.week?(s.week.filter(Boolean).length===1?'1 dia por semana':s.week.filter(Boolean).length+' dias por semana'):hour(s.start)+' às '+hour(s.end)],
  ['Preparo entre clientes',mins(s.prep)],
  ['Intervalo entre horários',mins(s.step)],
  ['Antecedência para reservar',s.lead?mins(s.lead):'Sem mínimo'],
  ['Cancelar ou remarcar',s.cancel?(s.cancel===1?'1 hora':s.cancel+' horas')+' antes':'Até o início']
 ]
 return `<style>
 .cfgPage{color:var(--text);font-variant-numeric:tabular-nums}
 .cfgPage h1{position:absolute;clip-path:inset(100%);width:1px;height:1px;overflow:hidden}
 .cfgPage h2{font-size:clamp(24px,2vw,28px);color:var(--ink);letter-spacing:.01em}
 .cfgGrid,.cfgPair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
 .cfgPair label,.cfgPair input{min-width:0;width:100%}
 .cfgPage section{min-width:0;margin-bottom:30px}
 .cfgLine{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:1px solid var(--line);padding:10px 0;min-height:60px;overflow-wrap:anywhere}
 .cfgLine>div{min-width:0}
 .cfgLine b{text-align:right}
 .cfgLine strong{display:block}
 .cfgLine small{display:block;color:var(--muted);margin-top:3px;font-size:14px}
 .cfgLine.cfgHeading{min-height:66px;padding:8px 0}
 .cfgEdit{color:var(--ink);border:0;background:none;text-decoration:underline;text-underline-offset:4px;padding:6px 0 6px 8px;flex:none;min-height:48px}
 .cfgEdit:hover{color:var(--muted)}
 .cfgNote{color:var(--muted);margin:14px 0 6px;max-width:54ch;font-size:14px}
 .cfgLine input[type=checkbox]{appearance:none;flex:none;margin:0;width:42px;height:24px;min-height:24px;padding:3px;background:var(--panel);border:1px solid var(--muted);border-radius:20px;cursor:pointer}
 .cfgLine input[type=checkbox]::before{content:'';display:block;width:16px;height:16px;border-radius:50%;background:var(--muted)}
 .cfgLine input[type=checkbox]:checked{background:var(--ink);border-color:var(--ink)}
 .cfgLine input[type=checkbox]:checked::before{background:var(--bg,#090909);transform:translateX(18px)}
 .cfgPage label{cursor:pointer}
 .cfgLine select{border:0;border-bottom:1px solid var(--muted);background:var(--bg,transparent);color:var(--text);padding:4px;min-width:135px;font-size:14px}
 .cfgPage .primary{margin-top:20px}
 #cfgOrcamento fieldset{margin:0;padding:0;border:0;min-width:0;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr))}
 #cfgOrcamento input{display:block;margin-top:6px;font-size:16px}
 #cfgOrcamento .orcAcoes{display:flex;align-items:center;flex-wrap:wrap;justify-content:flex-end;gap:12px;margin-top:var(--row)}
 #cfgOrcamento .primary{margin:0}
 #cfgOrcamento output{font-size:var(--apoio);flex:1;min-width:min(200px,100%)}
 #cfgOrcamento output:empty,#cfgOrcamento button[hidden]{display:none}
 #cfgOrcamento .orcEstado{color:var(--ink)}
 #cfgVinculo .vinculoAcoes{display:flex;gap:12px;justify-content:space-between;flex-wrap:wrap}
 #cfgVinculo .cfgEdit{padding-inline:0}
 #cfgVinculo strong{display:block;font-size:18px;letter-spacing:.04em;margin-block:12px;user-select:all}
 #cfgVinculo input{display:block;width:100%;margin-top:6px}
 #cfgVinculo output{font-size:var(--apoio);color:var(--muted)}
 .cfgPage .cfgRule{font-size:14px}
 .cfgPage .cfgRule span{color:var(--muted)}
 .cfgPage .cfgRule b{flex:none}
 dialog input[readonly]{color:var(--muted)}
 @media(max-width:780px){.cfgGrid{display:block}.cfgLine{gap:10px}.cfgPage .primary{width:100%}}
 </style><div class="cfgPage"><h1>Ajustes</h1><div class="cfgGrid">
 <section><div class="cfgLine cfgHeading"><h2>${shopStatus(true)}</h2>${action('cfgToggle()',s.open?'Fechar loja':'Abrir loja')}</div>
 ${s.open?'':'<p class="cfgNote">Os clientes ainda podem reservar horários disponíveis.</p>'}</section>
 <section><div class="cfgLine cfgHeading"><h2>Turno e reservas</h2>${action('cfgHours()','Editar turno',true)}</div>
 ${rows.map(([k,v])=>`<div class="cfgLine cfgRule"><span>${k}</span><b>${v}</b></div>`).join('')}</section>
 <section><div class="cfgLine cfgHeading"><h2>Serviços</h2>${action('cfgService('+services.length+')','Novo serviço')}</div>
 ${wvLocal&&!nuvem?'<p class="cfgNote">A agenda local usa este catálogo fixo.</p>':''}
 ${!services.length?'<p>Nenhum serviço cadastrado.</p>':''}
 ${services.map((item,i)=>`<div class="cfgLine"><div><strong>${esc(item.name)}</strong><small>${money(item.price)} · ${mins(item.min)}</small></div>${action('cfgService('+i+')','Editar')}</div>`).join('')}</section>
 ${nuvem?'<section><div class="cfgLine cfgHeading"><h2>Acesso da equipe</h2>'+(gestaoAtiva?'<button class="cfgEdit" id="gerir-equipe" aria-expanded="false" aria-controls="lista-profissionais" onclick="gerirEquipe(this)">Gerenciar</button>':'')+'</div><div id="lista-profissionais" hidden></div><p class="cfgNote" id="nome-perfil">'+esc(profissional)+' · '+role+'</p>'+(avisosAtivos?'':'<p class="cfgNote">Os avisos pelo WhatsApp ainda não estão ativos.</p>')+'</section>':''}
 ${nuvem&&vinculoWhatsApp?cfgPainelVinculo():''}
 ${cfgPodeOrcar()?cfgPainelOrcamento():''}
 ${avisosAtivos?cfgPainelAvisos():''}
 </div></div>`
}
