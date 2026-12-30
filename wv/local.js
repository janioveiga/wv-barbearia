// Integração exclusiva da demonstração local. O HTML avulso permanece autônomo.
const wvLocal=nuvem||window.WV_LOCAL===true && location.hostname==='127.0.0.1'
let localBusy=false, localReady=false
async function localRequest(method,path,body,stage=false){
 if(!wvLocal||(role!=='Dono'&&!(nuvem&&method==='GET'))||localBusy)return false
 if(offline){toast('Reconecte para salvar no banco local.');return false}
 if(!localReady&&method!=='GET'){toast('Atualize a página para carregar os dados da barbearia.');return false}
 if(!stage)localBusy=true
 try{
  const response=await bancoFetch('/api/'+path,{
   method,cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(8000),
   headers:{'X-WV-Perfil':'Dono',...(body?{'Content-Type':'application/json'}:{})},
   body:body?JSON.stringify(body):undefined
  })
  if(!response.ok)throw Error()
  const state=await response.json()
  // Carrega as próximas páginas sem repetir a operação que originou a resposta.
  // Só troca o estado após receber todos os lançamentos.
  const rows=[],seen=new Set()
  let page=state
  while(true){
   if(!Array.isArray(page.expenses))throw Error()
   for(const e of page.expenses){
    if(!e.id||seen.has(e.id))throw Error()
    seen.add(e.id)
    rows.push({...e,day:metFromDate(e.date)})
   }
   if(!page.next)break
   if(role!=='Dono'||page.next!==page.expenses.at(-1)?.id||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(page.next))throw Error()
   const next=await bancoFetch('/api/estado?after='+page.next,{
    method:'GET',cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(8000),
    headers:{'X-WV-Perfil':'Dono'}
   })
   if(!next.ok)throw Error()
   page=await next.json()
  }
  if(stage)return {open:state.open,goal:state.goal,expenses:rows}
  settings.open=state.open
  if(state.goal>0)settings.goal=state.goal
  metExpenses.length=0
  for(const row of rows)metExpenses.push(row)
  localReady=true
  return true
 }catch{
  if(stage)return false
  toast(method==='GET'?'Não foi possível abrir os dados da barbearia. Atualize a página.':'Não foi possível confirmar a alteração. Confira a conexão e tente de novo.')
  return false
 }finally{if(!stage)localBusy=false}
}
let historyEnabled=!nuvem
async function carregarHistorico(perfil){
 setShiftHistory([])
 if(!historyEnabled||perfil==='Cliente')return
 try{
  if(nuvem){
   const {status,resultado}=await consultarEquipe('historico')
   if(status===200)setShiftHistory(resultado)
  }else{
   const res=await fetch('/api/historico',{headers:{'X-WV-Perfil':perfil},cache:'no-store',signal:AbortSignal.timeout(8000)})
   if(res.ok)setShiftHistory(await res.json())
  }
 }catch{
  // O painel sinaliza a falta de histórico e exclui dias sem escala conhecida.
 }
}
async function startWV(){
 if(wvLocal){
  if(!localReady){
   people.length=0
   eqContacts.clear()
   bookings.length=0
  }
  await carregarHistorico(role)
  $('root').innerHTML='<main class="wrap" role="status">Carregando a barbearia…</main>'
  if((nuvem&&!await carregarCatalogo())||!await localRequest('GET','estado')||!await localClients(role)||!await localAgenda(role)){
   $('root').innerHTML='<main class="wrap"><p>Não foi possível carregar a barbearia.</p><button class="primary" onclick="startWV()">Tentar de novo</button>'+(nuvem?'<button onclick="sairEquipe()">Sair</button>':'')+'</main>'
   return
  }
 }
 render()
}

// A posição na lista é local. O UUID nunca depende da ordem dos resultados.
const localIndices=new Map(),fichasVinculadas=new Set()
async function localClients(profileName,customer,stage=false,background=false){
 if(!wvLocal)return true
 if(localBusy||offline)return false
 if(!background)localBusy=true
 try{
  let rows=[]
  if(profileName!=='Cliente'){
   const response=await bancoFetch('/api/clientes',{
    method:customer?'POST':'GET',cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(8000),
    headers:{'X-WV-Perfil':profileName,...(customer?{'Content-Type':'application/json'}:{})},
    body:customer?JSON.stringify(customer):undefined
   })
   if(response.status===409){
    const note=$('eqError')
    const message='Não foi possível cadastrar. Confira o contato e tente de novo.'
    if(note)note.textContent=message
    else toast(message)
    return false
   }
   if(!response.ok)throw Error()
   // Só substitui a lista em memória após receber todas as páginas.
   let page=customer?null:await response.json()
   let after
   const seen=new Set()
   while(true){
    if(!page){
     const op={method:'GET',cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(8000),
       headers:{'X-WV-Perfil':profileName}}
     const result=await bancoFetch('/api/clientes'+(after?'?after='+after:''),op)
     if(!result.ok)throw Error()
     page=await result.json()
    }
    if(!Array.isArray(page.clients))throw Error()
    for(const c of page.clients){
     if(seen.has(c.id))throw Error()
     seen.add(c.id)
     rows.push(c)
    }
    if(!page.next)break
    if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(page.next)||
       page.next!==page.clients.at(-1)?.id||(after&&page.next<=after))throw Error()
    after=page.next
    page=null
   }
   rows.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id))
  }
  if(stage)return rows
  applyClients(rows)
  return true
 }catch{
  if(background)return false
  toast('Não foi possível confirmar os cadastros. Confira a conexão e tente novamente.')
  return false
 }finally{if(!background)localBusy=false}
}

async function localRegister(name,contact){
 const field=$('eqContact')
 const form=field.form
 if(localBusy||!form)return null
 const draft=JSON.stringify([name,contact])
 if(field.dataset.draft!==draft){
  field.dataset.draft=draft
  field.dataset.registration=crypto.randomUUID()
 }
 const id=field.dataset.registration
 const controls=[...form.elements].filter(el=>!el.disabled)
 controls.forEach(el=>el.disabled=true)
 const ok=await localClients(role,{id,name,contact})
 controls.forEach(el=>el.disabled=false)
 if(!form.isConnected||!$('sheet').open){
  render()
  if(ok)toast('Cliente cadastrado. Nenhuma reserva foi criada.')
  return null
 }
 return ok?localIndices.get(id)??null:null
}

function applyClients(rows){
  fichasVinculadas.clear()
  for(const i of localIndices.values()){
   delete people[i]
   eqContacts.delete(i)
  }
  for(const {id,name,contact,linked} of rows){
   if(!localIndices.has(id))localIndices.set(id,people.length)
   const i=localIndices.get(id)
   if(linked)fichasVinculadas.add(i)
   people[i]=name
   eqContacts.set(i,contact)
  }
}

// Só aceita as regras de agenda. Evita misturar outros ajustes à resposta do turno.
function localShift({start,end,step,prep,lead,cancel,week},catalog=services){
 if(![start,end,step,prep,lead,cancel].every(Number.isInteger)||start<0||end>=1440||end<=start||
    step<1||step>120||prep<0||prep>120||lead<0||lead>10080||cancel<0||cancel>168||
    catalog.some(s=>s.min+prep>end-start))throw Error('Turno inválido.')
 if(week!==undefined){
  const valid=d=>d===null||(d&&Number.isInteger(d.start)&&Number.isInteger(d.end)&&
    d.start>=0&&d.end<1440&&d.end-d.start>=prep+Math.max(1,...catalog.map(s=>s.min)))
  if(!Array.isArray(week)||week.length!==7||!week.some(Boolean)||!week.every(valid))throw Error('Escala inválida.')
  week=week.map(d=>d&&{start:d.start,end:d.end})
 }
 return {start,end,step,prep,lead,cancel,week}
}
async function localSaveShift(data){
 if(!wvLocal||!localReady||offline||localBusy||role==='Cliente')return 'Aguarde a conexão para salvar o turno.'
 localBusy=true
 try{
  const response=await bancoFetch('/api/turno',{
   method:'PUT',cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(10000),
   headers:{'X-WV-Perfil':role,'Content-Type':'application/json'},body:JSON.stringify(data)
  })
  if(response.status===403)return 'O dono define os intervalos e prazos da agenda. Recarregue para conferir as regras.'
  if(response.status===400)return 'Confira o expediente e os prazos antes de salvar.'
  if(response.status===409)return 'As regras mudaram. Recarregue a página para conferir o turno.'
  if(!response.ok)throw Error()
  Object.assign(settings,localShift(await response.json()))
  return ''
 }catch{
  return 'Não foi possível confirmar o turno. Confira a conexão e tente salvar novamente.'
 }finally{localBusy=false}
}
