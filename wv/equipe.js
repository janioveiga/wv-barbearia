const eqDays=d=>Array.from({length:Math.max(61,d+1)},(_,i)=>`<option value="${i}" ${i===d?'selected':''}>${i?'':'Hoje · '}${dateLabel(i)}</option>`).join('')
const eqClean=s=>s.trim().replace(/\s+/g,' ')
const eqContacts=new Map(people.map((name,i)=>[i,'cliente'+(i+1)+'@example.com']))
const eqNorm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
function eqContactKey(raw){
 const text=raw.trim().toLowerCase()
 if(text.includes('@')){
   const [local,domain,...rest]=text.split('@')
   return !rest.length&&local.length<=64&&/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*$/.test(local)&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)?text:''
 }
 if(!/^\+?[\d ()-]+$/.test(text))return ''
 const digits=text.replace(/\D/g,'')
 const national=digits.length>=12&&digits.startsWith('55')?digits.slice(2):digits
 if(text.startsWith('+')&&digits===national)return ''
 return /^[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/.test(national)?'+55'+national:''
}
function eqContactLabel(i){
 const c=eqContacts.get(i)||''
 return c.startsWith('+55')?c.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/,'($1) $2-$3'):c
}
const eqContactField='<label id="eqContactLabel">E-mail ou telefone com DDD<input id="eqContact" autocomplete="off" autocapitalize="none" maxlength="254" placeholder="Use um contato fictício" required></label>'
function eqRegister(name){
 const contact=eqContactKey($('eqContact').value)
 const other=[...eqContacts].find(([,c])=>c===contact)
 if(!name||!contact||other){
   $('eqError').textContent=!name?'Digite o nome.':other?'Contato já cadastrado. Confira os dados.':'Confira o e-mail ou o telefone com DDD.'
   $(name?'eqContact':'eqName').focus()
   return null
 }
 if(wvLocal)return localRegister(name,contact)
 const id=people.push(name)-1
 eqContacts.set(id,contact)
 return id
}
function eqMatch(){
 const key=eqNorm(eqClean($('eqName').value))
 const matches=people.map((name,i)=>i).filter(i=>eqNorm(people[i])===key)
 // Diferencie homônimos. Mostre o contato completo só se a máscara também coincidir.
 const hint=i=>matches.some(j=>j!==i&&eqHint(i)===eqHint(j))?eqContactLabel(i):eqHint(i)
 $('eqChoose').style.display=matches.length?'grid':'none'
 $('eqPerson').innerHTML=(matches.length>1?'<option value="">Selecione pelo contato</option>':'')+matches.map(i=>`<option value="${i}">${esc(hint(i))}</option>`).join('')+'<option value="new">Novo cadastro</option>'
 eqSelectPerson()
}
function eqSelectPerson(){
 const create=$('eqPerson').value==='new'
 $('eqContactLabel').style.display=create?'grid':'none'
 $('eqContact').required=create
 $('eqContact').disabled=!create
 if(!create)$('eqContact').value=''
 $('eqError').textContent=''
}
function editBook(id=0){
 if(offline||role==='Cliente')return
 const b=byId(id),d=Math.max(0,b?.day??day)
 modal(b?'Remarcar':'Novo horário',`<form class="stack" onsubmit="event.preventDefault();eqSave(${id})">
 ${b?`<p>${esc(b.name)} · ${esc(eqContactLabel(b.clientId))}<br>${dateLabel(b.day)} às ${b.time}</p>`:`
 <label>Cliente<input id="eqName" list="eqNames" maxlength="50" required autocomplete="off" placeholder="Escolha ou digite um nome" oninput="eqMatch()"></label>
 <datalist id="eqNames">${[...new Set(people.filter(Boolean))].map(n=>`<option value="${esc(n)}"></option>`).join('')}</datalist>
 <label id="eqChoose" style="display:none">Cadastro<select id="eqPerson" required onchange="eqSelectPerson()"><option value="new">Novo cadastro</option></select></label>
 ${eqContactField}`}
 <label>Serviço<select id="eqService" onchange="eqTimes(${id})" ${b?'disabled':''}>${services.map((s,i)=>`<option value="${i}" ${b?.service===i?'selected':''}>${esc(s.name)} · ${money(b?.price??s.price)}</option>`).join('')}</select></label>
 <label>Dia<select id="eqDay" onchange="eqTimes(${id})">${eqDays(d)}</select></label>
 <label>Horário livre<select id="eqTime" required></select></label>
 <div role="alert" id="eqError" class="accent"></div>
 <button id="eqSubmit" class="primary">${b?'Confirmar remarcação':'Agendar'}</button></form>`)
 eqTimes(id)
}
function eqOptions(id){
 const b=byId(id),d=+$('eqDay').value,s=+$('eqService').value
 return slots(d,s,id).filter(t=>!b||b.day!==d||b.time!==t)
}
function eqTimes(id){
 const times=eqOptions(id)
 $('eqTime').innerHTML=times.map(t=>`<option>${t}</option>`).join('')||'<option value="">Sem horários disponíveis</option>'
 $('eqSubmit').disabled=!times.length
 $('eqError').textContent=times.length?'':'Escolha outro dia ou serviço.'
}
async function eqSave(id){
 const b=byId(id),d=+$('eqDay').value,service=+$('eqService').value,time=$('eqTime').value
 if(offline||role==='Cliente'||id&&(!b||!active(b)))return
 if(!eqOptions(id).includes(time))return eqTimes(id)
 if(b){
   if(b.uuid){
     if(!await localSaveBooking(b,b.clientId,d,time,service))return
   }else Object.assign(b,{day:d,time,prep:settings.prep,status:'Agendado'})
   historyActions=historyActions.filter(x=>x.id!==id)
 }else{
   const name=eqClean($('eqName').value),choice=$('eqPerson').value
   if(!choice)return
   const i=choice==='new'?await eqRegister(name):Number(choice)
   if(i===null||!people[i]||eqNorm(people[i])!==eqNorm(name))return
   if(wvLocal){
     if(choice==='new'){
       eqMatch()
       $('eqPerson').value=String(i)
       eqSelectPerson()
     }
     if(!await localSaveBooking(null,i,d,time,service))return
   }else{
     seed(d,time,i,service)
     if(i===24)bookings.at(-1).mine=true
   }
 }
 closeModal()
 page=1
 day=d
 render()
 toast(b?'Horário remarcado.':'Horário agendado.')
}
function eqConflict(d,start,end){
 return blocks.some(b=>b.day===d&&start<b.end&&end>b.start)||list(d).some(b=>!['Faltou','Cancelado'].includes(b.status)&&end>clock(b.time)&&start<clock(b.time)+(b.min??services[b.service].min)+(b.prep??settings.prep))
}
function suggestPause(){
 const d=+$('eqDay').value
 const shift=shiftForDay(d)
 if(!shift){
  $('eqStart').value=$('eqEnd').value=''
  $('eqError').textContent='Dia de folga. Escolha outro dia.'
  return
 }
 let start=d?shift.start:Math.max(NOW+(nuvem?1:0),shift.start)
 while(start+30<=shift.end&&eqConflict(d,start,start+30))start++
 const free=start+30<=shift.end
 $('eqStart').value=free?hour(start):''
 $('eqEnd').value=free?hour(start+30):''
 $('eqError').textContent=free?'':'Não há 30 minutos livres. Escolha um intervalo menor ou outro dia.'
}
function blockTime(){
 if(offline||role==='Cliente'||day<0||day>60)return
 modal('Bloquear horário',`<form class="stack" onsubmit="event.preventDefault();eqBlock(this)">
 <label>Dia<select id="eqDay" onchange="suggestPause()">${eqDays(day)}</select></label>
 <div class="pauseTimes"><label>Início<input type="time" required id="eqStart"></label>
 <label>Fim<input type="time" required id="eqEnd"></label></div>
 <div class="accent" id="eqError" role="alert"></div><button class="primary">Confirmar bloqueio</button></form>`)
 suggestPause()
}
async function eqBlock(form){
 if(offline||role==='Cliente'||localBusy)return
 const d=+$('eqDay').value,start=clock($('eqStart').value),end=clock($('eqEnd').value)
 const shift=shiftForDay(d)
 if(!shift||start>=end||start<shift.start||end>shift.end||d*1440+start<NOW)return $('eqError').textContent='Escolha um intervalo futuro dentro do expediente.'
 if(eqConflict(d,start,end))return $('eqError').textContent='Já existe uma reserva, preparação ou bloqueio nesse intervalo.'
 if(wvLocal){
  const key=[d,start,end].join('/')
  if(form.dataset.key!==key){form.dataset.key=key;form.dataset.uid=crypto.randomUUID()}
  if(!await localAgenda(role,'POST',{id:form.dataset.uid,date:metDateValue(d),start,end},null,'pausas'))return
 }else blocks.push({day:d,start,end})
 day=d
 closeModal()
 render()
 toast('Horário bloqueado.')
}
function confirmRelease(index){
 const b=blocks[index]
 if(!b||offline||role==='Cliente')return
 modal('Liberar horário?',`<p>${dateLabel(b.day)} · ${hour(b.start)} às ${hour(b.end)}</p><button id="releasePause" class="primary">Confirmar liberação</button>`)
 $('releasePause').onclick=async()=>{
  if(offline||localBusy||role==='Cliente'||!blocks.includes(b))return
  if(wvLocal){
   if(!await localAgenda(role,'DELETE',{id:b.id},null,'pausas'))return
  }else blocks.splice(blocks.indexOf(b),1)
  closeModal()
  render()
  toast('Horário liberado.')
 }
}
function clients(){
 return `<section class="clientDirectory">${nuvem?'<p class="muted">Visitas na sua agenda nos últimos 120 dias.</p>':''}<div class="directoryTools"><input type="search" placeholder="Buscar nome, e-mail ou telefone" aria-label="Buscar nome, e-mail ou telefone" oninput="$('eqList').innerHTML=eqRows(this.value)"><button class="newSlot" onclick="eqNew()" ${offline?'disabled':''}>${icon('Plus')} Novo cliente</button></div><div id="eqList">${eqRows('')}</div></section>`
}
function eqHint(i){
 const contact=eqContacts.get(i)||''
 if(contact.startsWith('+55'))return 'Telefone final '+contact.slice(-4)
 const [local,domain]=contact.split('@')
 return local.slice(0,2)+'•••@'+domain
}
function eqRows(q){
 const key=eqNorm(q),digits=q.replace(/\D/g,'')
 return people.map((name,i)=>({name,i})).filter(x=>eqNorm(x.name).includes(key)||eqContacts.get(x.i)?.includes(key)||digits&&eqContacts.get(x.i)?.startsWith('+')&&eqContacts.get(x.i).includes(digits)).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(({name,i})=>{
   const n=bookings.filter(b=>b.clientId===i&&b.status==='Concluído').length
   return `<button class="between" onclick="eqHistory(${i})"><span style="overflow-wrap:anywhere">${esc(name)}<small style="display:block" class="muted">${esc(eqHint(i))} · ${n} ${n===1?'visita':'visitas'}</small></span>${icon('ChevronRight')}</button>`
 }).join('')||'<p>Nenhum cliente encontrado.</p>'
}
function eqHistory(i){
 const rows=bookings.filter(b=>b.clientId===i).sort((a,b)=>b.day-a.day||clock(b.time)-clock(a.time))
 modal(people[i],`<p class="muted">${esc(eqContactLabel(i))}</p>`+ (nuvem&&!fichasVinculadas.has(i)?botaoConvite(i)+(acessoAtivo&&!offline?`<button onclick="corrigirFicha(${i})">Corrigir cadastro</button>`:''):'')+ (rows.map(b=>`<p style="border-top:1px solid var(--line);padding-top:12px">${dateLabel(b.day)} · ${b.time} · ${esc(b.status)}<br><span class="muted">${esc(services[b.service].name)} · ${money(b.price)}</span></p>`).join('')||'<p>Ainda sem horários.</p>'))
}
function eqNew(){
 if(offline||role==='Cliente')return
 modal('Novo cliente',`<form class="stack" onsubmit="event.preventDefault();eqAdd()"><label>Nome<input id="eqName" autocomplete="off" maxlength="50" required></label>${eqContactField}<div id="eqError" role="alert" class="accent"></div><button class="primary">Cadastrar</button></form>`)
}
async function eqAdd(){
 if(offline||role==='Cliente')return
 if(await eqRegister(eqClean($('eqName').value))===null)return
 closeModal()
 render()
 toast('Cliente cadastrado.')
}

function corrigirFicha(i){
 if(!acessoAtivo||offline||localBusy||fichasVinculadas.has(i))return
 const id=[...localIndices].find(([,n])=>n===i)?.[0]
 if(!id)return
 modal('Corrigir cadastro',`<form id="corrigir-ficha" class="stack">
 <label>Nome<input id="eqName" maxlength="50" autocomplete="off" required></label>${eqContactField}
 <p class="muted">Confira com o cliente antes de substituir o contato. As reservas serão mantidas.</p>
 <output role="alert" class="accent"></output><button class="primary">Salvar cadastro</button></form>`)
 $('eqName').value=people[i]
 $('eqContact').value=eqContactLabel(i)
 const form=$('corrigir-ficha'),erro=form.querySelector('output'),botao=form.querySelector('button')
 form.onsubmit=async evento=>{
  evento.preventDefault()
  if(localBusy||offline)return
  const nome=eqClean($('eqName').value),contato=eqContactKey($('eqContact').value)
  if(!nome||!contato){erro.textContent='Confira o nome e o contato informado.';return}
  localBusy=botao.disabled=true
  try{
   const {status,resultado}=await consultarEquipe('clientes','corrigir',{id,nome,contato})
   if(status!==200||!resultado?.ok){
    erro.textContent=status===403?'Esta ficha já tem uma conta ou não está disponível para edição.':
      status===409?'O contato já está cadastrado.':'Confira o nome e o contato.'
    return
   }
   people[i]=nome
   eqContacts.set(i,contato)
   for(const b of bookings)if(b.clientId===i)b.name=nome
   if(form.isConnected)closeModal()
   renderPreservandoBusca()
   toast('Cadastro atualizado.')
   agendarLeitura()
  }catch{erro.textContent='Não foi possível confirmar a alteração. Atualize a lista antes de tentar novamente.'}
  finally{localBusy=botao.disabled=false}
 }
}
