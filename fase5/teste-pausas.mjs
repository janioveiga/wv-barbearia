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
  async function pedido(perfil,method='GET',dados,status=200,caminho='pausas'){
    const r=await fetch(origin+'/api/'+caminho,{method,headers:{
      cookie,origin,'x-wv-perfil':perfil,'content-type':'application/json'
    },body:JSON.stringify(dados)})
    const body=await r.json()
    if(status===null)return r.status
    assert.equal(r.status,status,JSON.stringify({perfil,method,dados,body,status:r.status}))
    return body
  }
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
  const intervalo={date,start:885,end:904}
  const id=randomUUID(),pausa={id,...intervalo}
  assert.deepEqual(await pedido('Dono'),{blocks:[]})
  await pedido('Cliente','POST',pausa,403)
  await pedido('Cliente','DELETE',{id},403)
  const dia=n=>new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10)
  for(const erro of [{date:dia(-1)},{date:dia(61)},{start:829},{id:1},{date:'2026-02-29'},{start:539},{start:904},{end:1141},{end:900.5},{end:'919'},{nome:'Lucas'}]){
    await pedido('Dono','POST',{...pausa,...erro},400)
  }
  await pedido('Barbeiro','DELETE',pausa,400)
  assert.deepEqual(await pedido('Barbeiro','POST',pausa),{blocks:[pausa]})
  assert.deepEqual(await pedido('Dono','POST',pausa),{blocks:[pausa]})
  await pedido('Dono','POST',{...pausa,start:960,end:980},409)
  await pedido('Dono','POST',{...pausa,id:randomUUID()},409)
  await db.reiniciar()
  assert.deepEqual(await pedido('Dono'),{blocks:[pausa]})
  assert.deepEqual(await pedido('Cliente'),{blocks:[intervalo]})
  const client=randomUUID()
  await pedido('Barbeiro','POST',{id:client,name:'Teste',contact:'pausa@example.com'},200,'clientes')
  const reserva={id:randomUUID(),client,date,time:'14:00',status:'agendado',service:0,paid:false}
  await pedido('Dono','POST',{...reserva,time:'14:10'},409,'agenda')
  const primeira=(await pedido('Dono','POST',reserva,200,'agenda')).bookings[0]
  const preparo={id:randomUUID(),date,start:880,end:885}
  await pedido('Dono','POST',preparo,409)
  await pedido('Dono','PUT',{...reserva,version:primeira.version,time:'14:20'},409,'agenda')
  const falta=(await pedido('Dono','PUT',{...reserva,version:primeira.version,status:'falta'},200,'agenda')).bookings[0]
  await pedido('Barbeiro','POST',preparo)
  await pedido('Dono','PUT',{...reserva,version:falta.version},409,'agenda')
  assert.deepEqual(await pedido('Dono','DELETE',{id:preparo.id}),{blocks:[pausa]})
  await pedido('Dono','PUT',{...reserva,version:falta.version},200,'agenda')
  assert.deepEqual(await pedido('Barbeiro','DELETE',{id}),{blocks:[]})
  await pedido('Barbeiro','POST',pausa,409)
  const futura={id:randomUUID(),date:dia(60),start:540,end:1140}
  assert.deepEqual(await pedido('Dono','POST',futura),{blocks:[futura]})
  await pedido('Dono','POST',{...reserva,id:randomUUID(),date:futura.date,time:'09:00'},409,'agenda')
  const tentativas=await Promise.all([
    pedido('Dono','POST',{...reserva,id:randomUUID(),time:'16:00'},null,'agenda'),
    pedido('Barbeiro','POST',{id:randomUUID(),date,start:1004,end:1020},null)
  ])
  assert.deepEqual(tentativas.sort(),[200,409])
  console.log('Pausas aprovadas. Perfis simulados, privacidade, validação, reenvio, reinício, horários adjacentes, preparação, remarcação, reversão e concorrência.')
}finally{
  await app?.fechar()
  await db.encerrar()
}
