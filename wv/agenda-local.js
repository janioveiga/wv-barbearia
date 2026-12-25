// IDs numéricos mantêm os botões da tela estáveis durante atualizações.
const localIds=new Map()
const localStatuses={agendado:'Agendado',iniciado:'Em atendimento',concluido:'Concluído',falta:'Faltou',cancelado:'Cancelado'}
function applyAgenda(data,profileName){
 const drafts=bookings.filter(b=>b.mine)
 const records=profileName==='Cliente'?
  data.slots.map(s=>({id:++seq,day:metFromDate(s.date),time:s.time,min:s.min,prep:s.prep,status:'Agendado'})):
  data.bookings.map(row=>{
   if(!localIds.has(row.id))localIds.set(row.id,++seq)
   return {id:localIds.get(row.id),uuid:row.id,version:row.version,client:row.client,
    clientId:localIndices.get(row.client)??row.client,day:metFromDate(row.date),time:row.time,
    name:row.name,service:row.service,price:row.price,min:row.min,prep:row.prep,
    status:localStatuses[row.status],paid:row.paid,receivedDay:row.receivedDate?metFromDate(row.receivedDate):null}
  })
 bookings.splice(0,bookings.length,...records,...drafts)
}
async function localAgenda(profileName,method='GET',body){
 if(!wvLocal)return true
 if(offline||localBusy){toast('Aguarde a conexão para atualizar a agenda.');return false}
 localBusy=true
 try{
  const request=(verb,data)=>fetch('/api/agenda',{
    method:verb,cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(10000),
    headers:{'X-WV-Perfil':profileName,...(data?{'Content-Type':'application/json'}:{})},
    body:data?JSON.stringify(data):undefined
  })
  const response=await request(method,body)
  if(response.status===409){
   const fresh=await request('GET')
   if(!fresh.ok)throw Error()
   applyAgenda(await fresh.json(),profileName)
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
  applyAgenda(await response.json(),profileName)
  return true
 }catch{
  toast('Não foi possível confirmar a agenda. Recarregue para conferir antes de repetir.')
  return false
 }finally{localBusy=false}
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
 if(undoing)historyActions.pop()
 else historyActions.push({...b})
 updated(b.id)
}
