const cliState = {expanded:false,tab:'new', day:0, service:0, time:'', edit:null, verified:false}
const cliCss = `<style>
.cli-head,.cli-nav,.cli-split,.cli-actions {display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.cli-head,.cli-split {justify-content:space-between}
.cli-head {margin:12px 0 24px}
.cli-head h1,.cli-wrap h2,.cli-wrap h3 {margin:0}
.cli-nav {gap:0;border-bottom:1px solid var(--line)}
.cli-nav button {background:none;border:0;border-radius:0;color:var(--muted);min-height:48px;padding:0 12px;font-weight:700}
.cli-nav [aria-pressed=true] {color:var(--ink);box-shadow:0 2px var(--ink)}
.cli-grid {display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:clamp(24px,5vw,84px);align-items:start}
.cli-step {display:flex;align-items:center;gap:12px;margin-bottom:16px}
.cli-step span {font:700 13px monospace;color:var(--ink)}
.cli-service {width:100%;display:flex;align-items:center;text-align:left;gap:12px;color:var(--text);border:0;border-top:1px solid var(--line);border-radius:0;background:transparent;padding:16px 4px}
.cli-service:before {content:"";width:16px;height:16px;box-sizing:border-box;border-radius:50%;border:2px solid var(--muted);flex:none}
.cli-service[aria-pressed=true]:before {border:5px solid var(--ink)}
.cli-service[aria-pressed=true] strong,.cli-service:hover {color:var(--ink)}
.cli-service strong {display:block;margin-bottom:4px}
.cli-service b {margin-left:auto;white-space:nowrap}
.cli-days,.cli-times {display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(76px,1fr))}
.cli-days {grid-template-columns:repeat(5,1fr);margin-bottom:20px}
.cli-days button,.cli-times button,.cli-page {color:var(--text);border:1px solid var(--line);background:transparent;min-height:48px;border-radius:3px;padding:6px 2px;font-size:15px;font-weight:650}
.cli-days button {display:grid;gap:5px;justify-items:center;align-content:center;min-height:66px}
.cli-days small {font-size:11px;text-transform:uppercase;letter-spacing:.05em}
.cli-wrap button:disabled {opacity:.5;cursor:default}
.cli-days [aria-pressed=true],.cli-times [aria-pressed=true] {color:var(--bg);background:var(--ink);border-color:var(--ink)}
.cli-wrap button:hover:not(:disabled) {border-color:var(--ink)}
.cli-page {width:46px;font-size:23px}
.cli-wrap p,.cli-review p {line-height:1.5}
.cli-review {border-top:1px dashed var(--line);margin-top:22px;padding-top:18px}
.cli-review .primary {width:100%;margin:14px 0 8px;min-height:50px}
.cli-booking {margin:14px 0}
.cli-booking p {margin:6px 0}
.cli-actions button {min-height:48px}
@media(max-width:800px){.cli-grid{grid-template-columns:1fr;gap:14px}.cli-days {gap:4px}.cli-days button{font-size:13px}.cli-times {grid-template-columns:repeat(4,1fr)}.cli-nav{width:100%}.cli-nav button {flex:1;padding:0;font-size:14px}.cli-head {margin:0 0 18px}.cli-step{gap:8px}.cli-page {width:44px}}
</style>`
function cliPick(key,value){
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
function cliMine(){
  const list=bookings.filter(b=>b.mine).sort((a,b)=>a.day-b.day||clock(a.time)-clock(b.time))
  return `<p class="muted">Você pode remarcar ou cancelar até ${hours(settings.cancel)} antes.</p>`+
    (list.map(b=>`<article class="panel cli-booking cli-split">
    <div><div class="eyebrow accent">${esc(b.status)}</div>
    <h2>${esc(dateLabel(b.day))} · ${b.time}</h2>
    <p>${esc(services[b.service].name)} · Lucas · ${money(b.price)}</p></div>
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
function cliAvailable(){
  const s=cliState,b=bookings.find(x=>x.id===s.edit)
  return slots(s.day,s.service,s.edit).filter(t=>!b||b.day!==s.day||b.time!==t)
}
function cliReserve(confirmado=false){
  const s=cliState,srv=services[s.service],b=bookings.find(x=>x.id===s.edit)
  if(offline) return toast('Conecte-se para reservar.')
  if(!s.verified) return cliLogin(false)
  if(s.edit!==null&&!cliAllowed(b)) {closeModal();cliTab('mine');return toast('Remarcação indisponível.')}
  if(!cliAvailable().includes(s.time)){closeModal();cliPick('time','');return toast('Escolha outro horário.')}
  if(!confirmado) return modal(b?'Confirmar remarcação?':'Confirmar reserva?',`<p>André Lima · ${esc(srv.name)} com Lucas</p><p>${b?'De '+esc(dateLabel(b.day))+' às '+b.time+' para ':''}<strong>${esc(dateLabel(s.day))} às ${s.time}</strong></p><p>${minutes(b?.min??srv.min)} · ${money(b?b.price:srv.price)} · Pagamento no local</p><p class="muted">Você pode remarcar ou cancelar até ${hours(settings.cancel)} antes.</p><label class="row"><input type="checkbox" id="optin" ${b?.reminder?'checked':''}>Receber lembrete pelo WhatsApp (simulação)</label><div class="cli-actions"><button class="btn" onclick="closeModal()">Voltar</button><button class="primary" onclick="cliReserve(true)">${b?'Confirmar remarcação':'Confirmar reserva'}</button></div>`)
  const reminder=!!$('optin')?.checked
  if(b) Object.assign(b,{day:s.day,time:s.time,reminder})
  else bookings.push({id:Date.now(),clientId:24,name:'André Lima',day:s.day,time:s.time,service:s.service,min:srv.min,prep:settings.prep,price:srv.price,status:'Agendado',paid:false,mine:true,reminder})
  closeModal()
  cliTab('mine')
  toast(b?'Reserva remarcada.':'Reserva confirmada.')
}
function cliente(){
  const s=cliState,mine=s.tab==='mine',srv=services[s.service],b=bookings.find(x=>x.id===s.edit)
  const head=`${cliCss}<div class="cli-wrap"><div class="cli-head"><div><div class="eyebrow muted">Monte Carmelo, Montes Claros</div><h1 class="visually-hidden">${mine?'Minhas reservas':b?'Remarcar horário':'Agendar horário'}</h1></div>
  <nav class="cli-nav"><button aria-pressed="${!mine}" onclick="cliTab('new')">Agendar</button><button aria-pressed="${mine}" onclick="cliTab('mine')">Minhas reservas</button></nav></div>`
  if(mine) return head+cliMine()+'</div>'
  if(!srv) return head+'<p class="emptyPanel">Nenhum serviço disponível.</p></div>'
  const start=Math.floor(s.day/5)*5,times=cliAvailable()
  const fast=times.length&&!offline?`<button class="firstSlot" onclick="cliPick('time','${times[0]}');document.querySelector('.cli-review .primary').focus({preventScroll:true})"><span>Primeira vaga ${s.day?'em '+esc(dateLabel(s.day)):'hoje'}</span><strong>${times[0]}</strong>${icon('ArrowUpRight')}</button>`:''
  return head+`${wvLocal?'<p class="muted">Os horários da equipe já estão bloqueados. Reservas feitas neste perfil são simulações e duram até a recarga.</p>':''}<div class="cli-grid">
  <section class="panel"><div class="cli-step"><h2>Serviço</h2></div>
  ${services.map((v,i)=>b&&i!==s.service?'':`<button class="cli-service" aria-pressed="${i===s.service}" onclick="cliPick('service',${i})"><span><strong>${esc(v.name)}</strong><small class="muted">${minutes(b?.min??v.min)}</small></span><b>${money(b?b.price:v.price)}</b></button>`).join('')}
  ${s.time?'':fast}
  ${b?`<p>Horário atual · ${esc(dateLabel(b.day))} às ${b.time}</p><button class="btn" onclick="cliTab('mine')">Manter horário atual</button>`:`${settings.open?'':'<p class="muted">Você pode reservar mesmo fora do expediente.</p>'}`}</section>
  <section class="panel"><div class="cli-step"><h2 style="margin-right:auto">Dia e hora</h2>
  <button class="cli-page" aria-label="Dias anteriores" onclick="cliPick('day',${start-5})" ${!start?'disabled':''}>‹</button><button class="cli-page" aria-label="Próximos dias" onclick="cliPick('day',${start+5})">›</button></div>
  <div class="cli-days">${Array.from({length:5},(_,i)=>{
    const d=i+start,label=dateLabel(d),date=label.match(/\d{1,2}\/\d{1,2}/)
    return `<button aria-label="${dayLabel(d)}" aria-pressed="${d===s.day}" onclick="cliPick('day',${d})"><small>${d===0?'Hoje':d===1?'Amanhã':dateAt(d).toLocaleDateString('pt-BR',{weekday:'short'}).replace('.','')}</small>${esc(date?date[0]:label)}</button>`
  }).join('')}</div>

  <div class="cli-times">${(s.expanded?times:times.filter((t,i)=>i<8||s.time===t)).map(t=>`<button aria-pressed="${t===s.time}" onclick="cliPick('time','${t}')">${t}</button>`).join('')}</div>
  ${times.length>8+(times.indexOf(s.time)>=8?1:0)||s.expanded?`<button class="moreHours" aria-expanded="${s.expanded}" onclick="cliExpand()">${s.expanded?'Mostrar menos':'Ver mais horários ('+(times.length-8-(times.indexOf(s.time)>=8?1:0))+')'}</button>`:''}
  ${times.length?'':'<p>Sem horários livres. Escolha outro dia.</p>'}
  <div class="cli-review ${s.time?'selected':''}" ${s.time?'':'hidden'}><div class="cli-split"><strong>${esc(srv.name)} ${s.time?'· '+(s.day?dateLabel(s.day):'Hoje')+' às '+s.time:''}</strong><strong>${money(b?b.price:srv.price)}</strong></div>
  <button class="primary" onclick="cliReserve()" ${offline||!times.includes(s.time)?'disabled':''}>${offline?'Sem conexão':!s.time?'Escolha um horário':s.verified?'Revisar reserva':'Entrar e revisar reserva'}</button>
  <small class="muted">Com Lucas · Pagamento no local</small></div></section></div></div>`
}

function cliExpand(){
 cliState.expanded=!cliState.expanded

 render()
 document.querySelector(cliState.expanded?'.cli-times button:nth-child(9)':'.moreHours')?.focus()
}
