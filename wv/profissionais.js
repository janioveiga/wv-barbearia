// Apenas no painel da equipe, quando o servidor habilita a gestão para o dono.
let verTodos=false
const gerirAtivo=()=>nuvem&&gestaoAtiva&&cfgCan()
async function pedidoEquipe(acao,dados={}){
 if(!gerirAtivo())throw Error('Confira sua conexão e seu acesso.')
 const {status,resultado}=await consultarEquipe('profissionais',acao,dados)
 if(status===409)throw Error('Confira se a equipe já tem três pessoas ou se a conta já está vinculada.')
 if(status===422)throw Error('Confira o nome e, para uma nova pessoa, o e-mail de uma conta já confirmada.')
 if(status!==200)throw Error('Não foi possível confirmar a operação. Atualize a lista antes de tentar novamente.')
 return resultado
}
function listaProfissionais(lista){
 const painel=$('lista-profissionais')
 if(!painel||!gerirAtivo())return
 painel.replaceChildren()
 const dono=lista.find(p=>p.owner)
 if(dono){
  profissional=dono.name
  $('nome-perfil').textContent=profissional+' · '+role
 }
 for(const p of lista){
  const linha=document.createElement('div')
  linha.className='cfgLine pessoa-equipe'
  linha.innerHTML='<div><strong>'+esc(p.name)+'</strong><small>'+(p.owner?'Dono':p.pending?'Aguardando aceite':'Barbeiro')+'</small></div>'
  const acoes=document.createElement('div')
  acoes.className='acoes-equipe'
  function acao(rotulo,classe,abrir){
   const botao=document.createElement('button')
   botao.className='cfgEdit '+classe
   botao.textContent=rotulo
   botao.setAttribute('aria-label',rotulo+' · '+p.name)
   botao.onclick=()=>abrir(p)
   acoes.append(botao)
  }
  if(!p.pending)acao('Editar nome','editar-profissional',editarProfissional)
  if(!p.owner)acao(p.pending?'Cancelar convite':'Revogar acesso','revogar-profissional',revogarProfissional)
  linha.append(acoes)
  painel.append(linha)
 }
 if(lista.length<3){
  const adicionar=document.createElement('button')
  adicionar.id='novo-profissional'
  adicionar.className='btn'
  adicionar.textContent='Adicionar barbeiro'
  adicionar.onclick=()=>editarProfissional()
  painel.append(adicionar)
 }else painel.insertAdjacentHTML('beforeend','<p class="cfgNote">As três vagas estão ocupadas.</p>')
 const atualizar=document.createElement('button')
 atualizar.id='atualizar-equipe'
 atualizar.className='cfgEdit'
 atualizar.textContent='Atualizar lista'
 atualizar.onclick=()=>{
  painel.hidden=true
  gerirEquipe($('gerir-equipe'))
 }
 painel.append(atualizar)
}
async function gerirEquipe(botao){
 const painel=$('lista-profissionais')
 if(!painel.hidden){painel.hidden=true;painel.replaceChildren();botao.setAttribute('aria-expanded','false');return}
 painel.hidden=false
 botao.setAttribute('aria-expanded','true')
 painel.textContent='Consultando equipe…'
 botao.disabled=true
 try{
  const {professionals}=await pedidoEquipe('ler')
  if(painel.isConnected)listaProfissionais(professionals)
 }catch(e){painel.textContent=e.message}
 finally{botao.disabled=false}
}
function revogarProfissional(p){
 if(!gerirAtivo()||p.owner)return
 const acao=p.pending?'Cancelar convite':'Revogar acesso'
 modal(acao+'?',`<div class="stack"><strong>${esc(p.name)}</strong>
  <p>${p.pending?'O convite deixará de funcionar e a vaga será liberada.':'O barbeiro perderá o acesso e deixará de receber novas reservas. O histórico será mantido. Confira os horários já marcados e fale com os clientes antes de fazer a troca.'}</p>
  <button class="primary" id="confirmar-revogacao">${acao}</button>
  <button class="btn" id="manter-acesso" onclick="closeModal()">Voltar</button></div>`)
 $('manter-acesso').focus()
 const confirmar=$('confirmar-revogacao')
 confirmar.onclick=async()=>{
  if(confirmar.disabled)return
  confirmar.disabled=true
  try{
   const {professionals}=await pedidoEquipe('revogar',{id:p.id})
   if(!confirmar.isConnected)return
   closeModal()
   listaProfissionais(professionals)
   $('gerir-equipe')?.focus()
   toast(p.pending?'Convite cancelado.':'Acesso revogado.')
  }catch(err){
   if(confirmar.isConnected){confirmar.disabled=false;toast(err.message)}
  }
 }
}
function editarProfissional(p){
 if(!gerirAtivo())return
 modal(p?'Editar nome':'Convidar barbeiro',`<form id="form-profissional" class="stack">
 <label>Nome na agenda<input name="nome" maxlength="50" autocomplete="off" value="${esc(p?.name||'')}" required></label>
 ${p?'':`<label>E-mail da conta confirmada<input type="email" name="email" maxlength="254" required autocomplete="off"></label>
 <small>O convite aparece quando o barbeiro entra na área da equipe. Ele tem 24 horas para aceitar. Só então terá acesso à agenda e aos clientes.</small>`}
 <output role="alert"></output><button type="submit" class="primary">${p?'Salvar nome':'Criar convite'}</button></form>`)
 const form=$('form-profissional')
 form.onsubmit=async e=>{
  e.preventDefault()
  const btn=form.querySelector('button'),aviso=form.querySelector('output')
  if(btn.disabled)return
  const name=form.elements.nome.value.trim()
  if(!name){aviso.textContent='Informe o nome.';return}
  const dados=p?{id:p.id,name}:{name,email:form.elements.email.value.trim().toLowerCase()}
  btn.disabled=true
  aviso.textContent='Salvando…'
  try{
   const {professionals}=await pedidoEquipe(p?'renomear':'criar',dados)
   if(!form.isConnected)return
   closeModal()
   listaProfissionais(professionals)
   $('gerir-equipe')?.focus()
   toast(p?'Nome atualizado.':'Convite criado. Peça ao barbeiro para entrar.')
  }catch(err){aviso.textContent=err.message;btn.disabled=false}
 }
}
function painelEquipe(start,end){
 const data=metDateValue(start),dias=end-start+1
 if(verTodos)queueMicrotask(()=>{
  const painel=$('dados-equipe')
  if(painel?.dataset.inicio===data&&painel.dataset.dias===String(dias))consultarResumo(painel)
 })
 return `<div class="selecao-equipe"><span>${verTodos?'Toda a equipe':'Minha agenda · '+esc(profissional)}</span>
 <button id="resumo-equipe" class="btn" aria-pressed="${verTodos}" onclick="verTodos=!verTodos;render();$('resumo-equipe').focus({preventScroll:true})">${verTodos?'Minhas métricas':'Ver equipe'}</button></div>
 ${verTodos?`<section class="resultado-equipe" id="dados-equipe" aria-live="polite" data-inicio="${data}" data-dias="${dias}">Consultando a equipe…</section>`:''}`
}
let agendaConjunta=false
function agendasDoDia(dia){
 const data=metDateValue(dia)
 queueMicrotask(()=>{
  const painel=$('agendas-dia')
  if(painel?.dataset.inicio===data)consultarResumo(painel)
 })
 return `<section class="panel dailyList"><h2>${esc(dayLabel(dia))}</h2>
 <div id="agendas-dia" data-inicio="${data}" data-dias="1" aria-live="polite">Consultando a agenda…</div></section>`
}
function horarios(r){
  const estados={agendado:'Agendado',iniciado:'Em atendimento',concluido:'Concluído',falta:'Falta',cancelado:'Cancelado'}
  return r.appointments?.length?r.appointments.map(a=>`<div class="hora-equipe"><time>${esc(a.time)}</time><div><b>${esc(a.client)}</b><br><span class="muted">${esc(a.service)} · ${esc(estados[a.status]||a.status)}</span></div></div>`).join(''):'<p class="muted">Nenhuma reserva neste dia.</p>'
}
async function consultarResumo(painel){
 const days=Number(painel.dataset.dias)
 try{
  const {rows,expenses}=await pedidoEquipe('resumo',{date:painel.dataset.inicio,days})
  if(!painel.isConnected)return
  if(painel.id==='agendas-dia'){
   painel.innerHTML=`<div class="grupos-equipe">${rows.map(r=>`<article><h3>${esc(r.name)}${r.active===false?' · Inativo':''}</h3><div class="agenda-profissional">${horarios(r)}</div></article>`).join('')}</div>`
   return
  }
  const soma=k=>rows.reduce((acc,r)=>acc+Number(r[k]),0)
  const somarCentavos=k=>rows.reduce((acc,r)=>acc+Math.round(r[k]*100),0)
  const total=somarCentavos('revenue')/100
  const faturado=somarCentavos('billed')/100
  const custos=expenses.reduce((acc,d)=>acc+Math.round(d.amount*100),0)
  const saldo=(somarCentavos('revenue')-custos)/100
  const atendidos=soma('completed')
  const meta=metPeriod==='Mês'?`<div class="between"><span>Meta do mês · ${metRatio(faturado,settings.goal)}</span>
   <button class="btn" onclick="metGoal(${faturado},${atendidos?faturado/atendidos:0})">Ajustar meta</button></div>`:''

  painel.innerHTML=`<section class="panel bloco-equipe"><div class="valores-equipe">
  <div><div class="eyebrow">Faturamento</div><h2>${money(faturado)}</h2></div>
  <div><div class="eyebrow">Recebido pela equipe</div><h2 class="total-recebido">${money(total)}</h2></div>
  <div><div class="eyebrow">A receber</div><h2>${money(somarCentavos('unpaid')/100)}</h2></div>
  <div><div class="eyebrow">Saldo em caixa</div><h2 class="saldo-equipe ${metTone(saldo)}">${money(saldo)}</h2></div>
  </div>
  <p>${soma('completed')} atendimentos concluídos · ${soma('scheduled')} em aberto</p>
  <div class="grupos-equipe">${rows.map(r=>`<article><div class="between"><strong>${esc(r.name)}${r.active===false?' · Inativo':''}</strong><b>${money(Number(r.revenue))}</b></div>
  <dl><div><dt>Faturado</dt><dd>${money(r.billed)}</dd></div>${[['Concluídos','completed'],['Em aberto','scheduled'],['Faltas','missed'],['Cancelamentos','cancelled']].map(([nome,k])=>`<div><dt>${nome}</dt><dd>${Number(r[k])}</dd></div>`).join('')}</dl>
  ${days===1?`<div class="agenda-profissional">${horarios(r)}</div>`:''}</article>`).join('')}</div>
  <p class="muted">O valor ao lado de cada nome é o recebido no período. O faturamento considera os serviços concluídos pela data da reserva.${days===1?'':' Escolha um dia para ver os horários.'}</p>${meta}</section>
  <div class="metGrid">${metBalance(faturado,custos/100,atendidos)}
  ${metBreakdown(expenses.map(d=>({...d,day:metFromDate(d.date)})),custos/100)}</div>`
 }catch(e){
  painel.textContent=e.message+' '
  const repetir=document.createElement('button')
  repetir.textContent='Tentar novamente'
  repetir.onclick=()=>{painel.textContent='Consultando…';consultarResumo(painel)}
  painel.append(repetir)
 }
}
