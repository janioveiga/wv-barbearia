const $=id=>document.getElementById(id)
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
function icon(n){return '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(icons[n]||icons.Calendar).map(([t,a])=>'<'+t+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</svg>'}
const nuvem=window.WV_NUVEM===true
let NOW=830
const clock=t=>+t.slice(0,2)*60+ +t.slice(3),pad=n=>('0'+n).slice(-2),hour=n=>pad(Math.floor(n/60))+':'+pad(n%60)
const shopDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
const dateAt=d=>{let t=new Date(shopDay+'T12:00:00');t.setDate(t.getDate()+d);return t}
const dateLabel=d=>dateAt(d).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})
const dayLabel=d=>dateAt(d).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})
const minutes=n=>n+(n===1?' minuto':' minutos')
const hours=n=>n+(n===1?' hora':' horas')
let theme='dark'
try{if(localStorage.getItem('wv.theme')==='light')theme='light'}catch{}
const themeLabel=()=>theme==='light'?'Usar modo escuro':'Usar modo claro'
const themeIcon=()=>theme==='light'?icon('Moon'):icon('Sun')
function applyTheme(){
 document.documentElement.dataset.theme=theme
 document.querySelector('meta[name=theme-color]').content=theme==='light'?'#fafafa':'#090909'
}
function toggleTheme(button){
 theme=theme==='light'?'dark':'light'
 applyTheme()
 if(nuvem)portaEquipe.postMessage({recurso:'tema',dados:theme})
 else try{localStorage.setItem('wv.theme',theme)}catch{}
 button.innerHTML=themeIcon()
 button.title=themeLabel()
 button.setAttribute('aria-label',themeLabel())
}
applyTheme()
const money=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:Number.isInteger(n)?0:2})
const settings={start:540,end:1140,goal:12000,open:true,cancel:2,prep:5,step:10,lead:0,reminder:15,summary:true,alerts:true}
const services=nuvem?[]:[{name:'Corte degradê',min:40,price:45},{name:'Corte clássico',min:30,price:35},{name:'Barba',min:30,price:30},{name:'Corte + barba',min:60,price:65}]
const people=nuvem?[]:['Rafael Nunes','Gabriel Alves','Caio Costa','Felipe Souza','Matheus Rocha','Bruno Mendes','Diego Lima','João Martins','Luiz Castro','Daniel Lins','Pedro Dias','Miguel Lopes','César Porto','Vinícius Ramos','Guilherme Melo','Leonardo Cruz','Vitor Torres','Murilo Reis','Thiago Vaz','Carlos Silva','Renato Sousa','Eduardo Neto','Lucas Ribeiro','Paulo Freitas','André Lima']
const bookings=[],blocks=[]
let role='Dono',page=0,day=0,offline=false,pending=new Set(),historyActions=[],noteTimer,seq=0
function seed(d,t,n,s,status='Agendado'){
 bookings.push({id:++seq,clientId:n,day:d,time:t,name:people[n],service:s,price:services[s].price,min:services[s].min,prep:settings.prep,status,paid:status==='Concluído'})
}
if(!nuvem){
for(let d=-65;d<0;d++)if(dateAt(d).getDay()!==0)for(let i=0;i<6+(-d%4);i++)seed(d,hour(540+i*60),(i-d*3)%Math.min(24,10+Math.floor((65+d)/4)),(i-d)%4===3&&i%3?2:(i-d)%3,(-d+i*3)%19===0?'Faltou':(-d+i)%22===0?'Cancelado':'Concluído')
;['09:00','09:50','10:30','11:40','12:30','14:00','15:00','16:50','17:30','18:20'].forEach((t,i)=>seed(0,t,[1,3,4,6,7,0,5,10,2,12][i],[0,1,3,0,2,0,1,1,0,2][i],i<5?'Concluído':'Agendado'))
// Dias com movimentos diferentes para demonstrar como a previsão acompanha a agenda.
for(let d=1;d<=7;d++)for(let i=0;i<[0,3,4,1,5,2,0,3][d];i++)seed(d,hour(550+i*120),i+d,(d+i-1)%4)
}
function shiftForDay(day,config=settings){
 return config.week?config.week[dateAt(day).getDay()]:{start:config.start,end:config.end}
}
function slots(d,s,ignore){
 const shift=shiftForDay(d)
 if(!shift)return []
 let out=[],a=settings,len=(byId(ignore)?.min??services[s].min)+a.prep
 for(let m=shift.start;m+len<=shift.end;m+=a.step){
  if(m+d*1440<NOW+a.lead+(nuvem?1:0))continue
  if(blocks.some(b=>b.day===d&&m<b.end&&m+len>b.start))continue
  if(!bookings.some(b=>b.day===d&&b.id!==ignore&&!['Cancelado','Faltou'].includes(b.status)&&clock(b.time)<m+len&&clock(b.time)+(b.min??services[b.service].min)+(b.prep??a.prep)>m))out.push(hour(m))
 }
 return out
}
const active=b=>['Agendado','Em atendimento'].includes(b.status), list=d=>bookings.filter(b=>b.day===d).sort((a,b)=>clock(a.time)-clock(b.time)), done=d=>list(d).filter(b=>b.status==='Concluído'),sum=bs=>bs.reduce((v,b)=>v+b.price,0)
function modal(title,html){
 $('sheet').innerHTML='<div class="between"><h2>'+esc(title)+'</h2><button aria-label="Fechar" onclick="closeModal()">'+icon('X')+'</button></div>'+html
 $('sheet').querySelector('h2').id='sheetTitle'
 $('sheet').setAttribute('aria-labelledby','sheetTitle')
 if(!$('sheet').open)$('sheet').showModal()
 $('sheet').scrollTop=0
 const input=$('sheet').querySelector('input:not([readonly]):not([type=checkbox]):not([type=hidden])')
 if(input)input.focus({preventScroll:true})
}
function closeModal(){$('sheet').close();$('sheet').replaceChildren()}
function toast(t){if($("sheet").open){let el=$("sheet").querySelector(".errorText");if(!el){el=document.createElement("p");el.className="accent errorText";$("sheet").appendChild(el)}el.textContent=t;return}clearTimeout(noteTimer);$('notice').textContent=t;noteTimer=setTimeout(()=>$('notice').textContent='',3800)}
function go(n){
 closeModal()
 page=n
 day=0
 render()
 scrollTo(0,0)
 $('root').classList.add('changing')
 setTimeout(()=>$('root').classList.remove('changing'),190)
}
async function profile(s){
 if(nuvem)return
 if(offline)return
 if(wvLocal){
  const selector=document.querySelector('.profile select')
  selector.disabled=true
  $('root').inert=true
  const contacts=await localClients(s,null,true)
  const loaded=contacts&&await localAgenda(s,'GET',undefined,contacts)
  if(loaded)historyActions=[]
  $('root').inert=false
  if(!loaded){
   selector.value=role
   selector.disabled=offline
   return
  }
 }
 if(role==='Cliente')Object.assign(cliState,{tab:'new',verified:false,edit:null,time:'',expanded:false})
 role=s
 go(0)
}
function network(){offline=!offline;let n=pending.size;if(!offline)pending.clear();render();toast(offline?'Sem conexão simulada · agenda local':n?'Sincronização simulada · '+n+(n===1?' alteração':' alterações'):'Conexão simulada restabelecida')}
function shopStatus(full=false){
 const state=settings.open?'aberta':'fechada'
 return `<span class="shopStatus" role="status" data-open="${settings.open}"><span><span${full?'':' class="visually-hidden"'}>Barbearia </span>${full?state:state[0].toUpperCase()+state.slice(1)}</span></span>`
}
function render(){
 let tabs=['Hoje','Agenda','Clientes','Métricas','Ajustes'],ic=['House','CalendarDays','Users','ChartNoAxesCombined','SlidersHorizontal']
 const detailKey=d=>d.id||d.querySelector('summary')?.textContent.split(/[·(]/)[0].trim()
 const openDetails=new Set([...document.querySelectorAll('main details[open]')].map(detailKey))
 const lastView=$('root').dataset.view
 const view=role+'-'+page
 $('root').dataset.view=view
 $('root').innerHTML=`<header><div class="wrap top between"><div class="row shopBrand"><button class="brand" aria-label="WV Barbearia, início" onclick="if(role==='Cliente')cliTab('new');go(0)">${logo}<span>BARBEARIA</span></button>${page===4&&role!=='Cliente'?'':shopStatus()}</div>
 ${role==='Cliente'?'':`<nav aria-label="Principal">${tabs.map((t,i)=>`<button aria-current="${page===i?'page':'false'}" class="${page===i?'on':''}" onclick="go(${i})">${icon(ic[i])}${t}</button>`).join('')}</nav>`}
 <div class="row tools"><button class="themeSwitch" title="${themeLabel()}" aria-label="${themeLabel()}" onclick="toggleTheme(this)">${themeIcon()}</button>${nuvem?`<button aria-label="Atualizar dados" onclick="location.reload()">${icon('RefreshCw')}</button><button onclick="sairEquipe()">Sair</button>`:`<button title="Simular conexão"  aria-label="Simular conexão" aria-pressed="${offline}" onclick="network()" class="${offline?'accent':''}">${icon(offline?'WifiOff':'Wifi')}</button>
 <label class="profile"><select ${offline?'disabled':''} aria-label="Perfil de demonstração" onchange="profile(this.value)">${['Dono','Barbeiro','Cliente'].map(t=>`<option ${t===role?'selected':''}>${t}</option>`).join('')}</select></label>`}</div></div></header>
 <main class="wrap">${offline?`<div class="banner">${icon('WifiOff')} Sem conexão · Última atualização às 13h50 · ${pending.size===1?'1 alteração pendente':pending.size+' alterações pendentes'} · Simulação</div>`:''}
 ${role==='Cliente'?cliente():[home,agenda,clients,metricas,config][page]()}
 <footer>WV Barbearia · ${nuvem?'Ambiente de teste · Use dados fictícios':'Demonstração com dados fictícios'}${wvLocal&&!nuvem?' · Turno, agenda da equipe, pagamentos, clientes, funcionamento, despesas e meta salvos localmente':''}</footer></main>`
 if(page===3&&role!=='Cliente')metLineLayout()
 if(lastView===view)document.querySelectorAll('main details').forEach(d=>{if(openDetails.has(detailKey(d)))d.open=true})
 const main=document.querySelector('main')
 if(!main.querySelector('h1'))main.insertAdjacentHTML('afterbegin','<h1 class="visually-hidden">'+tabs[page]+'</h1>')
 document.title='WV Barbearia · '+(role==='Cliente'?'Agendamento':tabs[page])
}
function title(c,t,a=''){return `<div class="between heading"><div><div class="eyebrow muted">${c}</div><h1 class="visually-hidden">${t}</h1></div>${a}</div>`}
const newBtn=()=>nuvem&&!services.length?(role==='Dono'?`<button class="btn newSlot" onclick="cfgService(0)">${icon('Plus')} Novo serviço</button>`:''):`<button class="btn newSlot" onclick="editBook()" ${offline||(wvLocal&&day>60)?'disabled':''}>${icon('Plus')} Novo horário</button>`
function home(){
 const next=list(0).find(active), due=done(0).filter(b=>!b.paid)
 const date=dateAt(0).toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})
 return `<div class="today">
 <div class="between dayHead"><h1>${icon('CalendarDays')}<span>${date}</span></h1>${newBtn()}</div>
 <div class="visitColumn"><section class="nextVisit">
 ${next?`<div class="eyebrow muted">${next.status==='Agendado'?'Próximo cliente':'Em atendimento'}</div>
 <div class="nextLine"><time datetime="${next.time}">${next.time}</time><div><h2>${esc(next.name)}</h2>
 <p>${esc(services[next.service].name)} · ${minutes(next.min??services[next.service].min)} · ${money(next.price)}</p></div></div>
 <div class="row actions"><button class="primary" data-inicio="${clock(next.time)}" ${nuvem&&clock(next.time)>NOW?'disabled title="Aguarde o horário reservado"':''} onclick="finish(${next.id})">${icon('Check')} Concluir</button><button onclick="detail(${next.id})">Detalhes ${icon('ChevronRight')}</button></div>`:nuvem&&!services.length?'<h2>Primeiro serviço</h2><p>'+(role==='Dono'?'Cadastre o nome, o preço e a duração para abrir a agenda.':'O dono precisa cadastrar os serviços para abrir a agenda.')+'</p>':'<h2>Agenda em dia</h2><p>Sem atendimentos pendentes para hoje.</p>'}
 </section>
 ${due.map(b=>`<button class="due" onclick="detail(${b.id})"><span>A receber · ${esc(b.name)}</span><strong>${money(b.price)}</strong>${icon('ChevronRight')}</button>`).join('')}
 </div><section class="schedule">${timeline(0,true)}</section></div>`
}
function timeline(d,short=false){
 let rows=list(d),n=rows.find(active),earlier=rows.filter(b=>!active(b))
 const line=b=>`<button data-status="${b.status==='Concluído'&&!b.paid?'A receber':esc(b.status)}" class="booking ${b===n?'current':''}" onclick="detail(${b.id})"><strong>${b.time}</strong><div><b>${esc(b.name)}</b><small>${esc(services[b.service].name)}${short?'':' · '+minutes(b.min??services[b.service].min)}${pending.has(b.id)?' · Pendente':''}</small></div><span class="badge">${b.status==='Concluído'&&!b.paid?'A receber':b===n&&d===0&&b.status==='Agendado'?'Próximo':b.status==='Agendado'?'':b.status}</span>${icon('ChevronRight')}</button>`
 const upcoming=short?rows.filter(active).slice(1):rows
 const previous=short&&earlier.length?`<details><summary>Ver anteriores (${earlier.length})</summary>${earlier.map(line).join('')}</details>`:''
 const entries=upcoming.map(b=>({start:clock(b.time),html:line(b)}))
 blocks.forEach((b,index)=>{
  if(b.day!==d)return
  entries.push({start:b.start,html:`<div class="pauseRow"><strong>${hour(b.start)}</strong><div>Pausa<small>Até ${hour(b.end)}</small></div>${d*1440+b.end>NOW?`<button onclick="confirmRelease(${index})" ${offline?'disabled':''}>Liberar</button>`:''}</div>`})
 })
 return (short&&entries.length?'<h2 class="eyebrow muted">A seguir</h2>':'')+entries.sort((a,b)=>a.start-b.start).map(e=>e.html).join('')+previous+(rows.length||short?'':'<p>Nenhum agendamento.</p>')
}
function pickDay(d,focusSelector){
 day=d
 render()
 document.querySelector(focusSelector||'.agendaDays [aria-pressed=true]').focus({preventScroll:true})
}
function agenda(){
 const permiteEquipe=nuvem&&gestaoAtiva&&cfgCan()
 const conjunta=permiteEquipe&&agendaConjunta
 const monday=day-(dateAt(day).getDay()+6)%7
 const days=Array.from({length:7},(_,i)=>{
  const d=monday+i, count=list(d).filter(active).length
  return `<button data-day="${d}" aria-label="${dayLabel(d)}${conjunta?'':', '+count+(count===1?' reserva':' reservas')}" aria-pressed="${d===day}" ${d===0?'aria-current="date"':''} onclick="pickDay(${d})"><span>${['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'][i]}</span><b>${dateAt(d).getDate()}</b><i class="${!conjunta&&count?'hasVisits':''}"></i></button>`
 }).join('')
 const month=dateAt(day).toLocaleDateString('pt-BR',{month:'long',year:'numeric'})
 const abertos=list(day).filter(active).length
 const contexto=`<span class="agendaContext"><strong>${nuvem?esc(profissional):'Lucas'}</strong><span>${abertos===1?'1 reserva em aberto':abertos+' reservas em aberto'}</span></span>`
 const seletor=permiteEquipe?`<button id="ver-agendas" class="btn" aria-pressed="${conjunta}" onclick="agendaConjunta=!agendaConjunta;render();$('ver-agendas').focus({preventScroll:true})">${conjunta?'Minha agenda':'Ver equipe'}</button>`:''
 return title(conjunta?'Agenda da equipe':contexto,'Agenda',conjunta?seletor:newBtn())+`<section class="panel weekPicker">
 <div class="weekNav"><h2>${month}</h2>${!conjunta&&permiteEquipe?seletor:''}${day?'<button class="link" aria-label="Voltar para hoje" onclick="pickDay(0)">Hoje</button>':''}
 <button class="earlierWeek" aria-label="Semana anterior" onclick="pickDay(day-7,'.earlierWeek')">${icon('ChevronLeft')}</button><button class="laterWeek" aria-label="Próxima semana" onclick="pickDay(day+7,'.laterWeek')">${icon('ChevronRight')}</button></div>
 <div class="agendaDays">${days}</div>${wvLocal&&day>60?'<p class="muted">As reservas abrem com 60 dias de antecedência.</p>':''}</section>
 ${conjunta?agendasDoDia(day):`<section class="panel dailyList"><div class="between dailyTitle"><h2 aria-live="polite">${day===0?'Hoje':dayLabel(day).split(',')[0]}, ${dateLabel(day)}</h2><button onclick="blockTime()" ${offline||day<0||day>60||!shiftForDay(day)?'disabled':''}>${icon('Lock')} Bloquear horário</button></div>${shiftForDay(day)?'':'<p class="muted">Folga · sem novos horários.</p>'}${timeline(day)}</section>`}`
}
const byId=id=>bookings.find(b=>b.id===id)
function canUndo(b){
 const last=historyActions.at(-1)
 return !!last&&last.id===b.id&&(!b.uuid||last.undoVersion===b.version)
}
function detail(id){
 let b=byId(id)
 modal(b.name,`<p>${dateLabel(b.day)} · ${b.time} · ${esc(services[b.service].name)} · ${money(b.price)}</p><p class="accent">${b.status}${b.paid?' · Pago':''}</p><div class="stack">
 ${active(b)&&(b.day>0||(nuvem&&b.day===0&&clock(b.time)>NOW))?`<p>${nuvem?'Você pode concluir o atendimento a partir do horário reservado.':'O atendimento pode ser concluído no dia da reserva.'}</p>
 <button class="btn" onclick="editBook(${id})" ${offline?'disabled':''}>Remarcar</button>
 <button onclick="ask(${id},'Cancelado')" ${offline?'disabled':''}>Cancelar reserva</button>`:active(b)?`<button class="primary" onclick="finish(${id})">Concluir atendimento</button>
 ${b.status==='Agendado'?`<button class="btn" onclick="change(${id},'Em atendimento')">Iniciar atendimento</button>`:''}
 <button class="btn" onclick="editBook(${id})" ${offline?'disabled':''}>Remarcar</button>
 <button class="btn" onclick="ask(${id},'Faltou')">Registrar falta</button><button onclick="ask(${id},'Cancelado')" ${offline?'disabled':''}>Cancelar reserva</button>`:b.status==='Concluído'&&!b.paid?`<button class="primary" onclick="change(${id},'Concluído',true)">Registrar recebimento</button>`:''}
 ${canUndo(b)?'<button class="btn" onclick="undo()">Desfazer última alteração</button>':''}</div>`)
}
function ask(id,status){modal(status==='Faltou'?'Registrar falta?':'Cancelar reserva?',`<p>${esc(byId(id).name)} · ${byId(id).time}</p><button class="primary" onclick="change(${id},'${status}')">Confirmar</button>`)}
function finish(id){
 let b=byId(id)
 modal('Concluir atendimento',`<p>${esc(b.name)} · ${b.time}</p><h2>${esc(services[b.service].name)} · ${money(b.price)}</h2><p>O cliente já pagou?</p><div class="stack"><button class="primary" onclick="change(${id},'Concluído',true)">Recebi tudo</button><button class="btn" onclick="change(${id},'Concluído')">Ainda não recebi</button></div>`)
}
function change(id,status,paid=false){let b=byId(id);if(b.day>0&&status!=='Cancelado')return toast('Aguarde o dia da reserva.');if(b.uuid)return localUpdate(b,status,paid);historyActions.push({...b});Object.assign(b,{status,paid,receivedDay:paid?0:null});updated(id)}
function updated(id){if(offline)pending.add(id);closeModal();render();toast(offline?'A mudança fica nesta aba até a conexão voltar.':'Atendimento atualizado.')}
function undo(){let prev=historyActions.at(-1),b=byId(prev?.id);if(!b||!canUndo(b))return toast('O atendimento mudou. Confira a agenda.');if(active(prev)&&!active(b)&&list(prev.day).some(x=>x.id!==prev.id&&active(x)&&clock(x.time)<clock(prev.time)+prev.min+(prev.prep??settings.prep)&&clock(prev.time)<clock(x.time)+x.min+(x.prep??settings.prep)))return toast('Conflito com outra reserva');if(b.uuid)return localUpdate(b,prev.status,prev.paid,true);Object.assign(b,historyActions.pop());updated(prev.id)}

function availableMinutes(d,from=0,to=1440){
 const shift=shiftForDay(d)
 if(!shift)return 0
 from=Math.max(from,shift.start)
 to=Math.min(to,shift.end)
 const blocked=blocks.filter(b=>b.day===d).reduce((v,b)=>v+Math.max(0,Math.min(to,b.end)-Math.max(from,b.start)),0)
 return Math.max(0,to-from-blocked)
}
