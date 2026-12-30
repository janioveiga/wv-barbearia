// IDs numéricos mantêm os botões da tela estáveis durante atualizações.
const localIds=new Map()
let clientDrafts=[]
const localStatuses={agendado:'Agendado',iniciado:'Em atendimento',concluido:'Concluído',falta:'Faltou',cancelado:'Cancelado'}
function applyAgenda(data,profileName){
 if(role==='Cliente')clientDrafts=bookings.filter(b=>b.mine)
 const drafts=profileName==='Cliente'?clientDrafts:[]
 const records=profileName==='Cliente'?
  data.slots.map(s=>({id:++seq,day:metFromDate(s.date),time:s.time,min:s.min,prep:s.prep,status:'Agendado'})):
  data.bookings.map(row=>{
   if(!localIds.has(row.id))localIds.set(row.id,++seq)
   return {id:localIds.get(row.id),uuid:row.id,version:row.version,client:row.client,
    clientId:localIndices.get(row.client)??row.client,day:metFromDate(row.date),time:row.time,
    priorVisit:row.priorVisit,name:row.name,service:row.service,price:row.price,min:row.min,prep:row.prep,
    status:localStatuses[row.status],paid:row.paid,receivedDay:row.receivedDate?metFromDate(row.receivedDate):null}
  })
 bookings.splice(0,bookings.length,...records,...drafts)
}
async function localAgenda(profileName,method='GET',body,contacts,resource='agenda',catalog){
 if(!wvLocal)return true
 if(offline||localBusy){toast('Aguarde a conexão para atualizar a agenda.');return false}
 if(!catalog)localBusy=true
 try{
  const request=(verb,data,path=resource)=>bancoFetch('/api/'+path,{
    method:verb,cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(10000),
    headers:{'X-WV-Perfil':profileName,...(data?{'Content-Type':'application/json'}:{})},
    body:data?JSON.stringify(data):undefined
  },catalog)
  async function sync(response){
   const [agenda,pauses,shift]=await Promise.all(['agenda','pausas','turno'].map(async path=>{
    const res=response&&resource===path?response:await request('GET',null,path)
    if(!res.ok)throw Error()
    return res.json()
   }))
   if(!Array.isArray(profileName==='Cliente'?agenda.slots:agenda.bookings)||!Array.isArray(pauses.blocks))throw Error()
   if(profileName!=='Cliente'&&agenda.next!==undefined){
    // A lista visível só muda depois de conferir todas as páginas.
    const rows=[]
    let page=agenda,after=''
    const seen=new Set()
    while(true){
     if(!Array.isArray(page.bookings))throw Error()
     let last=after
     for(const row of page.bookings){
      if(typeof row.id!=='string'||row.id<=after||seen.has(row.id))throw Error()
      seen.add(row.id)
      if(row.id>last)last=row.id
      rows.push(row)
     }
     if(page.next===undefined)break
     if(!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(page.next)||page.next!==last||last===after)throw Error()
     after=last
     const res=await request('GET',null,'agenda?after='+after)
     if(!res.ok)throw Error()
     page=await res.json()
    }
    agenda.bookings=rows.sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||a.id.localeCompare(b.id))
   }
   const schedule=localShift(shift,catalog)
   const intervals=pauses.blocks.map(b=>({...b,day:metFromDate(b.date)}))
   if(catalog)return {agenda,schedule,intervals}
   if(contacts)applyClients(contacts)
   applyAgenda(agenda,profileName)
   Object.assign(settings,schedule)
   blocks.splice(0,blocks.length,...intervals)
  }
  const response=await request(method,body)
  if(catalog)return response.ok?await sync(response):false
  if(response.status===409){
   await sync()
   historyActions=[]
   closeModal()
   render()
   toast('A agenda mudou. Confira o horário antes de tentar novamente.')
   return false
  }
  if(!response.ok){
   if(response.status===400||response.status===403){
    toast('Confira o horário, o cadastro e a permissão para alterar esta reserva.')
    return false
   }
   throw Error()
  }
  await sync(response)
  return true
 }catch{
  if(catalog)return false
  toast('Não foi possível confirmar a agenda. Recarregue para conferir antes de repetir.')
  return false
 }finally{if(!catalog)localBusy=false}
}
async function localSaveBooking(b,clientId,d,time,service){
 const client=b?.client??[...localIndices].find(([,i])=>i===clientId)?.[0]
 if(!client)return false
 const form=$('eqSubmit').form
 const draft=JSON.stringify([client,d,time,service])
 if(form.dataset.slot!==draft){form.dataset.slot=draft;form.dataset.uid=crypto.randomUUID()}
 const ok=await localAgenda(role,b?'PUT':'POST',{id:b?.uuid??form.dataset.uid,client,
  service,date:metDateValue(d),time,status:'agendado',paid:false,version:b?.version})
 if(ok)historyActions=[]
 return ok
}
async function localUpdate(b,status,paid,undoing=false){
 const code=Object.keys(localStatuses).find(k=>localStatuses[k]===status)
 const saved=await localAgenda(role,'PUT',{id:b.uuid,version:b.version,client:b.client,
   service:b.service,date:metDateValue(b.day),time:b.time,status:code,paid})
 if(!saved)return
 // Cada desfazer vale somente para a versão que esta sessão gravou.
 historyActions=undoing?[]:[{...b,undoVersion:byId(b.id).version}]
 updated(b.id)
}
