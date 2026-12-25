const cliState = {preference:'any',expanded:false,tab:'new', day:0, service:0, time:'', edit:null, verified:false}
function cliPick(key,value){
  if(key!=='time'&&cliState[key]===value) return
  cliState[key]=value
  if(key!=='time'){cliState.time='';cliState.expanded=false}
  render()
  const selected=document.querySelector(({time:'.cli-times button',service:'.cli-service',day:'.cli-days button'})[key]+'[aria-pressed=true]')
  selected?.focus({preventScroll:true})
  if(key==='time')selected?.scrollIntoView({block:'nearest'})
  if(key==='service')document.querySelector('.firstSlot')?.scrollIntoView({block:'nearest'})
}
function cliTab(tab){
  if(tab==='mine'&&!cliState.verified) return cliLogin(true)
  Object.assign(cliState,{expanded:false,tab,edit:null,time:''})
  render()
  scrollTo(0,0)
  document.querySelector('.cli-nav [aria-pressed=true]')?.focus({preventScroll:true})
}
function cliAllowed(b){
  return b&&b.mine&&b.status==='Agendado'&&b.day*1440+clock(b.time)-NOW>=60*settings.cancel
}
function cliDeadline(day,time){
 const limite=day*1440+clock(time)-settings.cancel*60
 if(limite<NOW)return 'Para alterar este horário, fale com o barbeiro.'
 const d=Math.floor(limite/1440)
 const quando=d===0?'hoje':d===1?'amanhã':dateLabel(d)
 return 'Você pode remarcar ou cancelar até '+quando+' às '+hour(limite%1440)+'.'
}
function cliDuration(time,min){
 return time+' até '+hour(clock(time)+min)
}
function cliMine(){
  const list=bookings.filter(b=>b.mine).sort((a,b)=>a.day-b.day||clock(a.time)-clock(b.time))
  return (list.map(b=>`<article class="panel cli-booking cli-split">
    <div><div class="eyebrow accent">${esc(b.status)}</div>
    <h2>${esc(dateLabel(b.day))} · ${cliDuration(b.time,b.min)}</h2>
    <p>${esc(services[b.service].name)} · Lucas · ${money(b.price)}</p>
    ${cliAllowed(b)?`<small class="muted">${cliDeadline(b.day,b.time)}</small>`:''}</div>
    ${cliAllowed(b)?`<div class="cli-actions"><button class="btn" onclick="cliEdit(${b.id})" ${offline?'disabled':''}>Remarcar</button><button class="btn" onclick="cliCancel(${b.id})" ${offline?'disabled':''}>Cancelar</button></div>`:b.status==='Agendado'?'<span class="muted">Para alterar este horário, fale com o barbeiro.</span>':''}
    </article>`).join('')||'<p class="emptyPanel">Você ainda não tem reservas.</p>')+
    '<button class="primary" onclick="cliTab(\'new\')">Nova reserva</button>'
}
function cliEdit(id){
  const b=bookings.find(x=>x.id===id)
  if(offline||!cliState.verified||!cliAllowed(b)) return toast('Alteração indisponível.')
  Object.assign(cliState,{tab:'new',edit:id,day:b.day,time:'',service:b.service})
  render()
  scrollTo(0,0)
}
function cliCancel(id,confirmado=false){
  const b=bookings.find(x=>x.id===id)
  if(offline||!cliState.verified||!cliAllowed(b)) return toast('Cancelamento indisponível.')
  if(!confirmado) return modal('Cancelar reserva?',`<p>${esc(services[b.service].name)} com Lucas · ${esc(dateLabel(b.day))} às ${b.time}</p><div class="cli-actions"><button class="btn" onclick="closeModal()">Manter reserva</button><button class="primary" onclick="cliCancel(${id},true)">Confirmar cancelamento</button></div>`)
  b.status='Cancelado'
  closeModal()
  render()
  toast('Reserva cancelada.')
}
function cliLogin(mine){
  if(offline) return toast('Conecte-se para entrar.')
  modal('Entrar como André Lima',`<p>Escolha como receberia o código. Nesta demonstração, não enviaremos mensagens.</p><div class="cli-actions"><button class="primary" onclick="cliVerify(${mine},'WhatsApp')">WhatsApp</button><button class="btn" onclick="cliVerify(${mine},'e-mail')">E-mail</button></div>`)
}
function cliVerify(mine,channel){
  modal('Verificação por '+channel,`<p>Use o código de exemplo para continuar.</p><button class="primary" onclick="cliEnter(${mine})">Verificar com 482 619</button>`)
}
function cliEnter(mine){
  if(offline) return toast('Conecte-se para entrar.')
  cliState.verified=true
  closeModal()
  if(mine) cliTab('mine')
  else cliReserve()
}
function cliAvailable(day=cliState.day){
  if(day>60)return []
  const s=cliState,b=bookings.find(x=>x.id===s.edit)
  return slots(day,s.service,s.edit).filter(t=>!b||b.day!==day||b.time!==t)
}
// O atalho só seleciona a vaga. A reserva ainda exige revisão e confirmação.
function cliFirst(day,time){
  Object.assign(cliState,{day,expanded:false})
  cliPick('time',time)
  const review=document.querySelector('.cli-review .primary')
  review?.focus({preventScroll:true})
  review?.scrollIntoView({block:'nearest'})
}
function cliShortcut(day,time){
  if(offline) return ''
  const when=day===0?'hoje':day===1?'amanhã':'em '+dateLabel(day)
  return `<button class="firstSlot" onclick="cliFirst(${day},'${time}')"><span>Primeira vaga ${when}</span><strong>${time}</strong>${icon('ArrowRight')}</button>`
}
function cliNoTimes(day){
  let next=''
  if(!offline) for(let d=day+1;d<=day+7;d++){
    const first=cliAvailable(d)[0]
    if(first){next=cliShortcut(d,first);break}
  }
  return `<div class="cli-empty"><p role="status">Sem horários livres ${day===0?'hoje':'em '+dateLabel(day)}. ${next?'':'Escolha outro dia.'}</p>${next}</div>`
}
function cliReserve(confirmado=false){
  const s=cliState,srv=services[s.service],b=bookings.find(x=>x.id===s.edit)
  if(offline) return toast('Conecte-se para reservar.')
  if(!s.verified) return cliLogin(false)
  if(s.edit!==null&&!cliAllowed(b)) {closeModal();cliTab('mine');return toast('Remarcação indisponível.')}
  if(!cliAvailable().includes(s.time)){closeModal();cliPick('time','');return toast('Escolha outro horário.')}
  if(!confirmado) return modal(b?'Confirmar remarcação?':'Confirmar reserva?',`<p>André Lima · ${esc(srv.name)} com Lucas</p><p>${b?'De '+esc(dateLabel(b.day))+' às '+b.time+' para ':''}<strong>${esc(dateLabel(s.day))} às ${cliDuration(s.time,b?.min??srv.min)}</strong></p><p>${minutes(b?.min??srv.min)} · ${money(b?b.price:srv.price)} · Pagamento no local</p><p class="muted">${cliDeadline(s.day,s.time)}</p><label class="row"><input type="checkbox" id="optin" ${b?.reminder?'checked':''}>Receber lembrete pelo WhatsApp (simulação)</label><div class="cli-actions"><button class="btn" onclick="closeModal()">Voltar</button><button class="primary" onclick="cliReserve(true)">${b?'Confirmar remarcação':'Confirmar reserva'}</button></div>`)
  const reminder=!!$('optin')?.checked
  if(b) Object.assign(b,{day:s.day,time:s.time,prep:settings.prep,reminder})
  else bookings.push({id:Date.now(),professional:'lucas',preference:s.preference,clientId:24,name:'André Lima',day:s.day,time:s.time,service:s.service,min:srv.min,prep:settings.prep,price:srv.price,status:'Agendado',paid:false,mine:true,reminder})
  closeModal()
  cliTab('mine')
  toast(b?'Reserva remarcada.':'Reserva confirmada.')
}
function cliente(){
  const s=cliState,mine=s.tab==='mine',srv=services[s.service],b=bookings.find(x=>x.id===s.edit)
  const head=`<div class="cli-wrap"><div class="cli-head"><div><div class="eyebrow muted">Monte Carmelo, Montes Claros</div><h1 class="visually-hidden">${mine?'Minhas reservas':b?'Remarcar horário':'Agendar horário'}</h1></div>
  <nav class="cli-nav"><button aria-pressed="${!mine}" onclick="cliTab('new')">Agendar</button><button aria-pressed="${mine}" onclick="cliTab('mine')">Minhas reservas</button></nav></div>`
  if(mine) return head+cliMine()+'</div>'
  if(!srv) return head+'<p class="emptyPanel">Nenhum serviço disponível.</p></div>'
  const start=Math.floor(s.day/5)*5,times=cliAvailable()
  const fast=times.length?cliShortcut(s.day,times[0]):''
  return head+`${wvLocal?'<p class="muted">Reservas de demonstração desaparecem ao recarregar a página.</p>':''}<div class="cli-grid">
  <section class="panel"><div class="cli-step"><h2>Serviço</h2>${b?'<span class="muted">com Lucas</span>':`<select aria-label="Escolher barbeiro" class="cli-prof" onchange="cliState.preference=this.value">
   <option value="any" ${s.preference==='any'?'selected':''}>Disponível</option>
   <option value="lucas" ${s.preference==='lucas'?'selected':''}>Lucas</option>
  </select>`}</div>
  ${services.map((v,i)=>b&&i!==s.service?'':`<button class="cli-service" aria-pressed="${i===s.service}" onclick="cliPick('service',${i})"><span><strong>${esc(v.name)}</strong><small class="muted">${minutes(b?.min??v.min)}</small></span><b>${money(b?b.price:v.price)}</b></button>`).join('')}
  ${s.time?'':fast}
  ${b?`<p>Horário atual · ${esc(dateLabel(b.day))} às ${b.time}</p><button class="btn" onclick="cliTab('mine')">Manter horário atual</button>`:`${settings.open?'':'<p class="muted">Você pode reservar mesmo fora do expediente.</p>'}`}</section>
  <section class="panel"><div class="cli-step"><h2 style="margin-right:auto">Dia e hora</h2>
  <button class="cli-page" aria-label="Dias anteriores" onclick="cliPick('day',${start-5})" ${!start?'disabled':''}>${icon('ChevronLeft')}</button><button class="cli-page" aria-label="Próximos dias" ${start+5>60?'disabled':''} onclick="cliPick('day',${start+5})">${icon('ChevronRight')}</button></div>
  <div class="cli-days" role="group" aria-label="Escolha o dia">${Array.from({length:5},(_,i)=>{
    const d=i+start
    return `<button aria-label="${dayLabel(d)}" ${d>60?'disabled':''} aria-pressed="${d===s.day}" onclick="cliPick('day',${d})"><small>${d===0?'Hoje':dateAt(d).toLocaleDateString('pt-BR',{weekday:'short'}).replace('.','')}</small>${dateLabel(d)}</button>`
  }).join('')}</div>

  <div class="cli-times" role="group" aria-label="Horários livres em ${dayLabel(s.day)}">${(s.expanded?times:times.filter((t,i)=>i<8||s.time===t)).map(t=>`<button aria-pressed="${t===s.time}" onclick="cliPick('time','${t}')">${t}</button>`).join('')}</div>
  ${times.length>8+(times.indexOf(s.time)>=8?1:0)||s.expanded?`<button class="moreHours" aria-expanded="${s.expanded}" onclick="cliExpand()">${s.expanded?'Mostrar menos':'Ver mais horários ('+(times.length-8-(times.indexOf(s.time)>=8?1:0))+')'}</button>`:''}
  ${times.length?'':cliNoTimes(s.day)}
  <div class="cli-review ${s.time?'selected':''}" ${s.time?'':'hidden'}><div class="cli-split" role="status"><strong>${esc(srv.name)} ${s.time?'· '+(s.day?dateLabel(s.day):'Hoje')+' às '+cliDuration(s.time,b?.min??srv.min):''}</strong><strong>${money(b?b.price:srv.price)}</strong></div>
  <button class="primary" onclick="cliReserve()" ${offline||!times.includes(s.time)?'disabled':''}>${offline?'Sem conexão':!s.time?'Escolha um horário':s.verified?'Revisar reserva':'Entrar e revisar reserva'}</button>
  <small class="muted">Com Lucas · Pagamento no local</small></div></section></div></div>`
}

function cliExpand(){
 cliState.expanded=!cliState.expanded

 render()
 document.querySelector(cliState.expanded?'.cli-times button:nth-child(9)':'.moreHours')?.focus()
}
