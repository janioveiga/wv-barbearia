let metPeriod = 'Mês'
let metDay = 0
const metCategories = ['Aluguel','Água e energia','Internet','Produtos','Equipamentos','Manutenção','Impostos','Outras despesas']
const metExpenses = nuvem?[]:[{item:'Creme de barbear',category:'Produtos',amount:85,day:0},{item:'Aluguel da loja',category:'Aluguel',amount:940,day:1-dateAt(0).getDate()}]
function metDateValue(day) {
  const date=dateAt(day)
  return [date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-')
}
function metDateLabel(day) {
  return dateAt(day).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})
}
function metChooseDay(input) {
  if(!input.value){metPeriod='Hoje';render();return}
  if(!input.validity.valid) return
  const day=metFromDate(input.value)
  if(day< -65||day>0||!Number.isInteger(day))return
  metDay=day
  metPeriod='Dia'
  render()
  document.getElementById('metDate')?.focus({preventScroll:true})
}
function metFromDate(date) {
  return (Date.parse(date)-Date.parse(metDateValue(0)))/86400000
}
function metForecastReport() {
  const past=bookings.filter(b=>b.day>=-30&&b.day<0&&['Concluído','Faltou','Cancelado'].includes(b.status))
  const completed=past.filter(b=>b.status==='Concluído').length
  const attendance=past.length?completed/past.length:null
  const days=Array.from({length:7},(_,i)=>{
    const visits=bookings.filter(b=>b.day===i+1&&active(b))
    const scheduled=visits.reduce((a,b)=>a+Math.round(b.price*100),0)
    return {date:metDateLabel(i+1),scheduled,estimate:attendance===null?null:Math.round(scheduled*attendance)}
  })
  const total=days.reduce((a,b)=>a+b.estimate,0)
  return `<details class="report" id="metForecast"><summary>Previsão para os próximos 7 dias</summary>
  <p>${attendance===null?'Ainda não há histórico suficiente para estimar o faturamento.':'Faturamento estimado de <strong>'+money(total/100)+'</strong> com as reservas de amanhã até '+days[6].date+'.'}</p>
  <table class="metTable"><thead><tr><th>Dia</th><th>Agendado</th><th>Estimativa</th></tr></thead>
  <tbody>${days.map(d=>`<tr><th scope="row">${d.date}</th><td>${money(d.scheduled/100)}</td><td>${d.estimate===null?'—':money(d.estimate/100)}</td></tr>`).join('')}</tbody></table>
  <p class="muted">${attendance===null?'Mostramos apenas os valores já agendados.':'Nos últimos 30 dias, '+completed+' de '+past.length+' reservas terminaram em atendimento ('+metRatio(completed,past.length)+'). Aplicamos essa proporção ao valor agendado de cada dia. Faltas e cancelamentos reduzem a previsão.'}</p></details>`
}
function metExpenseHistory(expenses) {
  if(!expenses.length)return ''
  return `<details id="metHistory"><summary>Histórico de despesas (${expenses.length})</summary>
    ${[...expenses].sort((a,b)=>b.day-a.day).map(e=>`<div class="between"><span>${esc(e.item)}<br><small>${metDateLabel(e.day)} · ${esc(e.category)}</small></span><b>${money(e.amount)}</b></div>`).join('')}</details>`
}
function metMoney(raw) {
  const value = String(raw).trim().replace(',', '.')
  return /^\d{1,7}(\.\d{1,2})?$/.test(value) ? Math.round(Number(value)*100)/100 : 0
}
function metExpense() {
  if(role !== 'Dono') return
  modal('Registrar despesa', `<form onsubmit="event.preventDefault();metAdd(this);return false">
  <label>Descrição<input name="item" required maxlength="55" placeholder="Material de limpeza"></label>
  <label>Categoria<select name="category" required>${metCategories.map(c=>`<option ${c==='Outras despesas'?'selected':''}>${esc(c)}</option>`).join('')}</select></label>
  <label>Valor em reais<input name="amount" inputmode="decimal" placeholder="0,00" required></label>
  <label>Data de pagamento<input name="when" type="date" value="${metDateValue(metPeriod==='Dia'?metDay:0)}" min="${metDateValue(-65)}" max="${metDateValue(0)}" required></label>
  <button class="primary" style="margin-top:16px">Registrar despesa</button></form>`)
}
async function metAdd(form) {
  if(role !== 'Dono') return
  const amount=metMoney(form.elements.amount.value), item=form.elements.namedItem("item").value.trim(), day=metFromDate(form.elements.when.value)
  const category=form.elements.category.value
  if(!amount || !item || !metCategories.includes(category) || !Number.isInteger(day) || day>0 || day< -65) return toast('Confira descrição, data e valor.')
  if(wvLocal){
    if(localBusy)return
    const payload={item,category,amount,date:metDateValue(day)}
    const fingerprint=JSON.stringify(payload)
    if(form.dataset.draft!==fingerprint){
      form.dataset.draft=fingerprint
      form.dataset.expenseId=crypto.randomUUID()
    }
    const button=form.querySelector('button')
    button.disabled=true
    const ok=await localRequest('POST','despesas',{...payload,id:form.dataset.expenseId})
    button.disabled=false
    if(!ok)return
    if(!form.isConnected){render();return}
  }else metExpenses.unshift({item,amount,day,category})
  closeModal();render();toast('Despesa registrada em '+metDateLabel(day)+'.')
}
function metRatio(a,b) {return b?Math.round(a/b*100)+'%':'—'}
function metBar(fill,color='var(--ink)') {
  return `<div class="metTrack"><div style="background:${color};width:${Math.max(0,Math.min(100,fill))}%"></div></div>`
}
function metGoal(income,ticket) {
  if(role!=='Dono') return
  modal('Simular meta mensal',`<form onsubmit="event.preventDefault();metSave(this.elements.target.value);return false">
    <label>Meta em reais<input name="target" inputmode="decimal" required value="${settings.goal}" oninput="metPreview(this.value,${income},${ticket})"></label>
    <p>Faturado no mês · ${money(income)}</p><p id="metPreview" aria-live="polite"></p>
    <button class="primary">Salvar meta</button></form>`)
  metPreview(settings.goal,income,ticket)
}
function metPreview(val,income,ticket) {
  const target=metMoney(val), left=target-income
  const now=dateAt(0),last=new Date(now.getFullYear(),now.getMonth()+1,0).getDate()
  const days=last-now.getDate()+1
  const estimate=Array.from({length:days},(_,i)=>Math.floor(availableMinutes(i,i?0:NOW)/(40+settings.prep))).reduce((a,b)=>a+b,0)
  const info=document.getElementById('metPreview')
  info.textContent=!target?'Informe uma meta positiva.':left<=0?'Meta atingida.':'Faltam '+money(left)+(ticket?' · Cerca de '+Math.ceil(left/ticket)+' atendimentos com ticket de '+money(ticket):'')
  if(target&&left>0)info.textContent+=' · '+days+' dias corridos contando hoje · '+money(left/days)+' por dia. Projeção pelo ritmo atual de '+money(income/now.getDate()*last)+'. Capacidade teórica restante de '+estimate+' cortes de 40 minutos, incluindo os já agendados e considerando o turno diário.'+(ticket&&estimate*ticket<left?' A meta ultrapassa essa estimativa.':'')
}
async function metSave(val) {
  if(role!=='Dono') return
  const goal=metMoney(val)
  if(!goal) return toast('Confira o valor da meta.')
  if(wvLocal){
    const form=$('sheet').querySelector('form')
    if(!await localRequest('PUT','meta',{goal}))return
    if(!form?.isConnected){render();return}
  }else settings.goal=goal
  closeModal();render();toast('Meta atualizada.')
}
// A versão do dia vale até a próxima alteração. A agenda usa sempre as regras atuais.
let shiftHistory=[]
function setShiftHistory(rows){
 if(!Array.isArray(rows))throw Error('Histórico inválido')
 const valid=s=>s&&Number.isInteger(s.start)&&Number.isInteger(s.end)&&s.start>=0&&s.start<s.end&&s.end<1440
 const history=rows.map((row,i)=>{
  const day=metFromDate(row.date)
  if(!Number.isInteger(day)||metDateValue(day)!==row.date||(i&&row.date<=rows[i-1].date)||!valid(row)||
    (row.week!==undefined&&(!Array.isArray(row.week)||row.week.length!==7||!row.week.some(Boolean)||!row.week.every(s=>s===null||valid(s)))))throw Error('Histórico inválido')
  return {...row,day}
 })
 shiftHistory=history
}
function metricShift(day){
 if(day>=0)return shiftForDay(day)
 let lo=0,hi=shiftHistory.length
 while(lo<hi){
  const mid=Math.floor((lo+hi)/2)
  if(shiftHistory[mid].day<=day)lo=mid+1
  else hi=mid
 }
 return shiftForDay(day,lo?shiftHistory[lo-1]:settings)
}
function metOccupancy(start,end,done){
 const hours=Array.from({length:24},(_,i)=>({start:i*60,total:0,used:0}))
 let used=0,total=0,missing=0,outside=0
 const visits=new Map()
 for(const b of done){
  if(!visits.has(b.day))visits.set(b.day,[])
  visits.get(b.day).push(b)
 }
 for(let day=start;day<=end;day++){
  // Apenas a demonstração isolada tem escala fixa desde o início.
  if(day<0&&(wvLocal||shiftHistory.length)&&(!shiftHistory.length||day<shiftHistory[0].day)){
   missing++
   continue
  }
  const capacity=scheduleMinutes(day),busy=new Uint8Array(1440)
  for(const b of visits.get(day)??[]){
   const from=clock(b.time),duration=(b.min??services[b.service].min)+(b.prep??settings.prep)
   busy.fill(1,from,from+duration)
  }
  for(let m=0;m<1440;m++){
   if(!capacity[m]){outside+=busy[m];continue}
   const bin=hours[Math.floor(m/60)]
   bin.total++
   bin.used+=busy[m]
   total++
   used+=busy[m]
  }
 }
 return {used,total,missing,outside,hours:hours.filter(h=>h.total)}
}
function metOccupancyDetails({used,total,missing,outside,hours},days){
 const coverage=missing?'<p class="muted">'+(missing===days?'Sem histórico de escala para este período.':'Ocupação parcial. Há escala registrada para '+(days-missing)+' de '+days+' dias.')+'</p>':''
 if(missing===days)return coverage
 const summary=total?used+' de '+total+' minutos disponíveis. Contamos os serviços concluídos e o preparo dentro do turno, descontando as pausas.':'Sem minutos disponíveis na escala registrada.'
 const extra=outside?' Tempo fora da escala ou durante pausas ('+outside+' min) não entra na ocupação. O faturamento inclui todas as vendas.':''
 return coverage+'<p class="muted">'+summary+extra+'</p>'+hours.map(h=>
  `<div class="barRow" title="${h.used} de ${h.total} minutos"><span>${hour(h.start)}</span>${metBar(100*h.used/h.total)}<b>${metRatio(h.used,h.total)}</b></div>`
 ).join('')
}
function metricas() {
  const owner=role==='Dono', today=dateAt(0), monthStart=1-today.getDate()
  const end=metPeriod==='Dia'?metDay:0
  const start=metPeriod==='Dia'?metDay:metPeriod==='Hoje'?0:metPeriod==='Semana'?-((today.getDay()+6)%7):monthStart
  const inRange=b=>b.day>=start&&b.day<=end
  const all=bookings.filter(b=>b.status==='Concluído'&&b.day<=0)
  const done=all.filter(inRange), month=all.filter(b=>b.day>=monthStart)
  const total=list=>list.reduce((v,b)=>v+Math.round(b.price*100),0)/100
  const income=total(done), cash=total(all.filter(b=>b.paid&&inRange({day:b.receivedDay??b.day}))), monthly=total(month)
  const prior=start-(end-start+1)
  const previous=total(all.filter(b=>b.day>=prior&&b.day<start))
  const count=status=>bookings.filter(b=>inRange(b)&&b.status===status).length
  // A agenda do piloto só traz 120 dias. O banco indica se houve visita antes disso.
  const visitors=new Set(done.map(b=>b.clientId))
  const firstVisit=new Map()
  for(const b of all){
    const first=b.priorVisit ? -Infinity : b.day
    firstVisit.set(b.clientId,Math.min(firstVisit.get(b.clientId)??Infinity,first))
  }
  const repeat=[...visitors].filter(id=>firstVisit.get(id)<start).length
  const base=[...firstVisit.values()].filter(day=>day>=-60&&day<=-31).length
  const returned=new Set(all.filter(b=>{
    const first=firstVisit.get(b.clientId)
    return first>=-60&&first<=-31&&b.day>first&&b.day<=first+30
  }).map(b=>b.clientId)).size
  const historicoLimitado=nuvem&&all.some(b=>typeof b.priorVisit!=='boolean')
  const shifts=Array.from({length:1+end-start},(_,i)=>metricShift(start+i)).filter(Boolean)
  const opening=shifts.length?Math.min(...shifts.map(s=>s.start)):settings.start
  const closing=shifts.length?Math.max(...shifts.map(s=>s.end)):settings.end
  const occupancy=metOccupancy(start,end,done)
  const occ=metRatio(occupancy.used,occupancy.total)
  const hourly=start===end
  // Uma mudança no expediente não pode apagar vendas feitas no turno anterior.
  const firstMinute=done.reduce((v,b)=>Math.min(v,clock(b.time)),opening)
  const lastMinute=done.reduce((v,b)=>Math.max(v,clock(b.time)+1),closing)
  const bins=Array.from({length:hourly?Math.ceil((lastMinute-firstMinute)/120):1+end-start},(_,i)=>hourly?firstMinute+i*120:start+i)
  const labels=bins.map(v=>hourly?hour(v):metDateLabel(v))
  const values=bins.map(v=>total(done.filter(b=>hourly?clock(b.time)>=v&&clock(b.time)<v+120:b.day===v)))
  const expenses=metExpenses.filter(inRange), cost=expenses.reduce((v,e)=>v+Math.round(e.amount*100),0)/100
  const metrics=[['Ocupação',occ],['Faltas',count('Faltou')],['Cancelamentos',count('Cancelado')]]
  const byService=services.map((s,i)=>{
    const visits=done.filter(b=>b.service===i)
    return {name:s.name,count:visits.length,revenue:total(visits)}
  }).filter(s=>s.count).sort((a,b)=>b.revenue-a.revenue)
  const equipe=nuvem&&gestaoAtiva&&owner
  const financeiro=owner&&!equipe
  return `<style>
.metRoot{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.metRoot .between{flex-wrap:wrap;gap:8px}
.metRoot h2,.metRoot h3,.metRoot p{margin:0 0 12px}
.metRoot summary{cursor:pointer;padding:12px 0;min-height:48px}
.metTable{width:100%;border-collapse:collapse;margin:12px 0 16px;font-size:14px}
.metTable th,.metTable td{padding:10px 0;text-align:right;border-bottom:1px solid var(--line)}
.metTable th:first-child{text-align:left}
.metCalendar{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.metCalendar input{font-size:16px;max-width:165px;min-height:48px}
.metCalendar input.selected{border-color:var(--ink)}
.metRange{margin:8px 0}
.metGrid{display:grid;grid-template-columns:${owner?'1.25fr 1fr':'minmax(0,1fr)'};gap:28px 46px;margin:24px 0}
.metGrid>*{min-width:0;border-top:1px solid var(--line)}
.metTrack{background:var(--line);height:8px;margin:8px 0 16px;border-radius:3px;overflow:hidden}
.metTrack>div{height:100%}
.metRoot .muted{font-size:14px}
@media(max-width:760px){.metGrid{grid-template-columns:1fr}}
</style><div class="metRoot"><div class="between">
<div class="row periods">${['Hoje','Semana','Mês'].map(p=>`<button class="${p===metPeriod?'primary':'btn'}" aria-pressed="${p===metPeriod}" onclick="metPeriod='${p}';render();document.querySelector('.periods [aria-pressed=true]').focus({preventScroll:true})">${p}</button>`).join('')}</div>
<label class="metCalendar"><span>${icon('Calendar')} ${metPeriod==='Dia'?dateAt(metDay).toLocaleDateString('pt-BR'):'Escolher dia'}</span><input aria-label="Escolher dia" type="date" id="metDate" class="${metPeriod==='Dia'?'selected':''}" min="${metDateValue(-65)}" max="${metDateValue(0)}" value="${metPeriod==='Dia'?metDateValue(metDay):''}" onclick="if(this.showPicker)try{this.showPicker()}catch{}" onchange="metChooseDay(this)"></label></div>
<p class="muted metRange" aria-live="polite">${start===end?dayLabel(start):'De '+metDateLabel(start)+' a '+metDateLabel(end)}</p>
${equipe?painelEquipe(start,end):''}
${equipe&&verTodos?'':`<div class="metGrid"><section class="panel metRevenue"><div class="eyebrow">Faturamento</div><h2>${money(income)}</h2>
${prior>=-65?metTrend(income,previous,prior,start-1):''}
${metGraph(values,labels)}
${owner?`<div class="between"><span>Recebido no período</span><b>${money(cash)}</b></div>
<div class="between"><span>A receber dos atendimentos</span><b>${money(total(done.filter(b=>!b.paid)))}</b></div>
${equipe?'<p class="muted">Veja o saldo, o lucro e as despesas em Ver equipe.</p>':`<div class="between metTotal"><span>Saldo em caixa</span><b class="${metTone(cash-cost)}">${money((Math.round(cash*100)-Math.round(cost*100))/100)}</b></div>
<p class="muted">O saldo considera o que você recebeu. O lucro inclui serviços ainda não pagos. Ambos descontam despesas.</p>`}`:''}</section>
${financeiro?metBalance(income,cost,done.length):metVisitSummary(done.length,income)}
<section class="panel metPeople"><h2>Clientes e retorno</h2>
${metVisitors(visitors.size,repeat)}
${historicoLimitado?'<p class="muted">Esta versão do banco só informa os últimos 120 dias. Clientes antigos podem aparecer como novos.</p>':''}
<p class="muted">Clientes recorrentes já tinham concluído um atendimento com você antes do período escolhido.</p>
<details><summary>Retorno em 30 dias · ${metRatio(returned,base)}</summary>
<p class="muted">${returned} de ${base} clientes que vieram pela primeira vez entre ${metDateLabel(-60)} e ${metDateLabel(-31)} voltaram em até 30 dias. Essa janela é calculada a partir de hoje.</p></details></section>
${financeiro?metBreakdown(expenses,cost):''}</div>
${metForecastReport()}
<details class="report"><summary>Ocupação, faltas e cancelamentos</summary>
${metrics.map(([k,v])=>`<div class="between"><span>${k}</span><b class="${v>0&&['Faltas','Cancelamentos'].includes(k)?'metBad':''}">${v}</b></div>`).join('')}
<h3>Ocupação por horário</h3>${metOccupancyDetails(occupancy,end-start+1)}</details>
<details class="report"><summary>Serviços realizados</summary>
${byService.length?`<table class="metTable serviceTotals">
<thead><tr><th>Serviço</th><th>Quantidade</th><th>Faturamento</th></tr></thead>
<tbody>${byService.map(s=>`<tr><th scope="row">${esc(s.name)}</th><td>${s.count}</td><td>${money(s.revenue)}</td></tr>`).join('')}</tbody>
<tfoot><tr><th>Total</th><td>${done.length}</td><td>${money(income)}</td></tr></tfoot></table>`:'<p class="muted">Nenhum serviço concluído neste período.</p>'}</details>
${financeiro?`<details class="report"><summary>Meta mensal · ${metRatio(monthly,settings.goal)}</summary><div class="between"><b>${money(monthly)}</b><span>de ${money(settings.goal)}</span></div>${metBar(100*monthly/settings.goal)}
<p class="${monthly>=settings.goal?'metGood':''}">${monthly>=settings.goal?'Você alcançou a meta deste mês.':'Faltam '+money(settings.goal-monthly)+' para a meta deste mês.'}</p>
<button class="btn" onclick="metGoal(${monthly},${month.length?monthly/month.length:0})">Simular outra meta</button></details>`:''}
`}</div>`
}