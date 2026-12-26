const cfgCan=()=>role==='Dono'&&!offline
const cfgOther={summary:true,alerts:true,reminder:15}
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
function cfgAlerts(f){
 if(offline||!['Dono','Barbeiro'].includes(role))return
 const a=role==='Dono'?settings:cfgOther
 a.summary=f.elements.summary.checked;a.alerts=f.elements.alerts.checked;a.reminder=+f.elements.reminder.value
 cfgCommit('Preferências salvas')
}
function config(){
 const s=settings,owner=role==='Dono',a=owner?s:cfgOther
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
 ${nuvem?'<section><div class="cfgLine cfgHeading"><h2>Acesso da equipe</h2>'+(gestaoAtiva?'<button class="cfgEdit" id="gerir-equipe" aria-expanded="false" aria-controls="lista-profissionais" onclick="gerirEquipe(this)">Gerenciar</button>':'')+'</div><div id="lista-profissionais" hidden></div><p class="cfgNote" id="nome-perfil">'+esc(profissional)+' · '+role+'</p><p class="cfgNote">Os avisos pelo WhatsApp ainda não estão ativos.</p></section>':`<section><div class="cfgLine cfgHeading"><h2>Avisos pelo WhatsApp</h2></div>
 <p class="cfgNote">Nesta demonstração, os avisos não são enviados.</p>
 <form onsubmit="event.preventDefault();cfgAlerts(this)">
 <label class="cfgLine">Mudanças na agenda de hoje<input type="checkbox" name="alerts" ${a.alerts?'checked':''} ${offline?'disabled':''}></label>
 <label class="cfgLine">Resumo da manhã<input type="checkbox" name="summary" ${a.summary?'checked':''} ${offline?'disabled':''}></label>
 <label class="cfgLine">Lembrar antes do atendimento<select name="reminder" ${offline?'disabled':''}>${[0,5,10,15,30,60].map(t=>`<option value="${t}" ${a.reminder===t?'selected':''}>${t===60?'1 hora':t?mins(t):'Sem lembrete'}</option>`).join('')}</select></label>
 <button class="primary" ${offline?'disabled':''}>Salvar preferências</button></form></section>`}
 </div></div>`
}
