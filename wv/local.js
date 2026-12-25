// Integração exclusiva da demonstração local. O HTML avulso permanece autônomo.
const wvLocal=window.WV_LOCAL===true && location.hostname==='127.0.0.1'
let localBusy=false, localReady=false
async function localRequest(method,path,body){
 if(!wvLocal||role!=='Dono'||localBusy)return false
 if(offline){toast('Reconecte para salvar no banco local.');return false}
 if(!localReady&&method!=='GET'){toast('Atualize a página para carregar o banco local.');return false}
 localBusy=true
 try{
  const response=await fetch('/api/'+path,{
   method,cache:'no-store',mode:'same-origin',signal:AbortSignal.timeout(8000),
   headers:{'X-WV-Perfil':'Dono',...(body?{'Content-Type':'application/json'}:{})},
   body:body?JSON.stringify(body):undefined
  })
  if(!response.ok)throw Error()
  const state=await response.json()
  const rows=state.expenses.map(e=>({...e,day:metFromDate(e.date)}))
  settings.open=state.open
  if(state.goal>0)settings.goal=state.goal
  metExpenses.splice(0,metExpenses.length,...rows)
  localReady=true
  return true
 }catch{
  toast(method==='GET'?'Não foi possível abrir o banco local. Atualize a página.':'Não foi possível confirmar a alteração. Confira a conexão e tente de novo.')
  return false
 }finally{localBusy=false}
}
async function startWV(){
 if(wvLocal){
  if(!localReady){
   people.length=0
   eqContacts.clear()
   bookings.length=0
  }
  $('root').innerHTML='<main class="wrap" role="status">Carregando a barbearia…</main>'
  if(!await localRequest('GET','estado')||!await localClients(role)||!await localAgenda(role)){
   $('root').innerHTML='<main class="wrap"><p>Banco local indisponível.</p><button class="primary" onclick="startWV()">Tentar de novo</button></main>'
   return
  }
 }
 render()
}

// A posição na lista é local. O UUID nunca depende da ordem dos resultados.
const localIndices=new Map()
async function localClients(profileName,customer,stage=false){
 if(!wvLocal)return true
 if(localBusy||offline)return false
 localBusy=true
 try{
  let rows=[]
  if(profileName!=='Cliente'){
   const response=await fetch('/api/clientes',{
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
   rows=(await response.json()).clients
  }
  if(stage)return rows
  applyClients(rows)
  return true
 }catch{
  toast('Não foi possível confirmar os cadastros. Confira a conexão e tente novamente.')
  return false
 }finally{localBusy=false}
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
  for(const i of localIndices.values()){
   delete people[i]
   eqContacts.delete(i)
  }
  for(const {id,name,contact} of rows){
   if(!localIndices.has(id))localIndices.set(id,people.length)
   const i=localIndices.get(id)
   people[i]=name
   eqContacts.set(i,contact)
  }
}
