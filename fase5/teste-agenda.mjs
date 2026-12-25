import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {banco} from './banco.mjs'
import {servir} from './servidor.mjs'

const db=banco(true)
let app
try{
  await db.iniciar()
  app=await servir(db,0)
  const origin=app.origem
  const inicio=await fetch(origin)
  const cookie=inicio.headers.get('set-cookie').split(';')[0]
  await inicio.text()
  async function pedido(perfil,method='GET',dados,status=200,caminho='agenda'){
    const r=await fetch(origin+'/api/'+caminho,{method,headers:{
      cookie,origin,'x-wv-perfil':perfil,'content-type':'application/json'
    },body:JSON.stringify(dados)})
    const body=await r.json()
    if(status!==null)assert.equal(r.status,status,JSON.stringify({perfil,method,dados,body,status:r.status}))
    return status===null?{code:r.status,body}:body
  }
  const hoje=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
  const data=dias=>new Date(Date.parse(hoje)+dias*86400000).toISOString().slice(0,10)
  const idDono=randomUUID(),idBarbeiro=randomUUID()
  await pedido('Dono','POST',{id:idDono,name:'Agendado pelo dono',contact:'reservas@example.com'},200,'clientes')
  await pedido('Barbeiro','POST',{id:idBarbeiro,name:'Cliente de teste',contact:'(38) 99999-8888'},200,'clientes')
  const novo={id:randomUUID(),client:idBarbeiro,date:hoje,time:'14:00',status:'agendado',service:0,paid:false}
  await pedido('Barbeiro','POST',{...novo,client:idDono},403)
  await pedido('Cliente','POST',novo,403)
  await pedido('Cliente','PUT',novo,403)
  assert.deepEqual(await pedido('Cliente'),{slots:[]})
  for(const invalido of [{service:4},{service:'0'},{time:'14:10:00'},{time:'14:05'},{time:'13:40'},
    {time:'18:20'},{time:'09:00',date:data(-1)},{date:data(61)},{date:'2025-02-29'},{id:'1'},{client:5},
    {paid:true},{paid:'false'},{status:'concluido'},{version:randomUUID()},{price:500}]){
    await pedido('Dono','POST',{...novo,...invalido},400)
  }
  const a=await pedido('Barbeiro','POST',novo)
  assert.equal(a.bookings.length,1)
  assert.equal(a.bookings[0].price,45)
  assert.deepEqual(await pedido('Dono','POST',novo),a)
  await pedido('Dono','POST',{...novo,time:'16:00'},409)
  assert.deepEqual(await pedido('Cliente'),{slots:[{date:hoje,time:'14:00',min:40,prep:5}]})
  await pedido('Dono','POST',{...novo,id:randomUUID(),time:'14:40'},409)
  const version=a.bookings[0].version
  await pedido('Dono','PUT',{...novo,version,time:'11:00'},400)
  await pedido('Dono','PUT',{...novo,version,service:1},400)
  await pedido('Dono','PUT',{...novo,version,client:idDono},400)
  async function alterar(bookings,patch,perfil='Barbeiro'){
    const {id,client,date,time,status,service,paid,version}=bookings.find(b=>b.id===novo.id)
    return (await pedido(perfil,'PUT',{id,client,date,time,status,service,paid,version,...patch})).bookings
  }
  let lista=await alterar(a.bookings,{time:'15:00'})
  await pedido('Dono','PUT',{...novo,version,status:'falta'},409)
  lista=await alterar(lista,{date:data(1),time:'14:00'})
  const futura={...novo,date:data(1),version:lista[0].version}
  for(const patch of [{status:'iniciado'},{status:'concluido'},{status:'concluido',paid:true},{status:'falta'}]){
    await pedido('Dono','PUT',{...futura,...patch},400)
    await pedido('Barbeiro','PUT',{...futura,...patch},400)
  }
  assert.deepEqual((await pedido('Dono')).bookings,lista)
  lista=await alterar(lista,{status:'cancelado'})
  lista=await alterar(lista,{status:'agendado'})
  lista=await alterar(lista,{date:hoje})
  assert.equal(lista[0].time,'14:00')
  lista=await alterar(lista,{status:'falta'})
  assert.deepEqual((await pedido('Cliente')).slots,[])
  lista=await alterar(lista,{status:'agendado'})
  lista=await alterar(lista,{status:'concluido'})
  assert.equal(lista[0].paid,false)
  lista=await alterar(lista,{paid:true},'Dono')
  assert.equal(lista[0].receivedDate,hoje)
  await db.reiniciar()
  assert.deepEqual((await pedido('Dono')).bookings,lista)
  lista=await alterar(lista,{paid:false})
  assert.equal(lista[0].receivedDate,null)
  const tentativas=await Promise.all([idDono,idBarbeiro].map(client=>pedido('Dono','POST',
    {...novo,client,id:randomUUID(),date:data(60),time:'09:00'},null)))
  assert.deepEqual(tentativas.map(t=>t.code).sort(),[200,409])
  assert.equal((await pedido('Barbeiro')).bookings.length,2)
  console.log('Agenda local aprovada. Permissões simuladas, horários, dados mínimos, sobreposição, reenvio, remarcação, cancelamento futuro, bloqueio de baixa futura, falta e reversão, recebimento, reinício e duas reservas simultâneas.')
}finally{
  await app?.fechar()
  await db.encerrar()
}
