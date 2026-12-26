import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {banco} from './banco.mjs'
import {servir} from './servidor.mjs'

// Banco de uso único. O aplicativo local usa identidades de demonstração.
const db=banco(true)
let app
try{
  await db.iniciar()
  app=await servir(db,0)
  const origin=app.origem
  const inicio=await fetch(origin)
  const cookie=inicio.headers.get('set-cookie').split(';')[0]
  await inicio.text()
  async function pedido(perfil,method='GET',dados,status=200,caminho='turno'){
    const r=await fetch(origin+'/api/'+caminho,{method,headers:{
      cookie,origin,'x-wv-perfil':perfil,'content-type':'application/json'
    },body:JSON.stringify(dados)})
    const body=await r.json()
    assert.equal(r.status,status,JSON.stringify({perfil,method,dados,body,status:r.status}))
    return body
  }
  const hoje=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
  const amanha=new Date(Date.parse(hoje)+86400000).toISOString().slice(0,10)
  const padrao={start:540,end:1140,step:10,prep:5,lead:0,cancel:2}
  for(const perfil of ['Dono','Barbeiro','Cliente'])assert.deepEqual(await pedido(perfil),padrao)
  await pedido('Cliente','PUT',padrao,403)
  await pedido('Visitante','GET',undefined,403)
  for(const invalido of [{step:0},{step:121},{step:1.5},{prep:-1},{prep:121},{start:-1},{start:'540'},
      {end:1440},{end:604},{step:undefined},{lead:10081},{lead:-1},{cancel:-1},{cancel:169},{chave:1}]){
    await pedido('Dono','PUT',{...padrao,...invalido},400)
  }
  const client=randomUUID()
  await pedido('Barbeiro','POST',{id:client,name:'Exemplo turno',contact:'turno@example.org'},200,'clientes')
  const anterior={id:randomUUID(),client,date:hoje,time:'18:00',paid:false,status:'agendado',service:0}
  const week=Array(7).fill(null)
  week[new Date(hoje).getUTCDay()]={start:480,end:1020}
  const semanal={...padrao,week}
  for(const w of [null,[],Array(7).fill(null),week.map(d=>d&&{...d,end:500}),week.map(d=>d&&{...d,extra:true})]){
    await pedido('Dono','PUT',{...padrao,week:w},400)
  }
  assert.deepEqual(await pedido('Barbeiro','PUT',semanal),semanal)
  await db.reiniciar()
  assert.deepEqual(await pedido('Cliente'),semanal)
  await pedido('Cliente','GET',undefined,403,'historico')
  const historico=await pedido('Barbeiro','GET',undefined,200,'historico')
  assert.deepEqual(historico.at(-1),{date:hoje,start:540,end:1140,week})
  assert.deepEqual(await pedido('Dono','GET',undefined,200,'historico'),historico)
  await pedido('Barbeiro','POST',anterior,400,'agenda')
  await pedido('Barbeiro','POST',{...anterior,date:amanha,time:'12:00'},400,'agenda')
  await pedido('Barbeiro','POST',{id:randomUUID(),date:amanha,start:720,end:750},400,'pausas')
  assert.deepEqual(await pedido('Dono','PUT',padrao),padrao)
  console.log('Escala semanal, reinício, folgas, limites e retorno ao padrão OK')
  const {bookings}=await pedido('Barbeiro','POST',anterior,200,'agenda')
  const regras={...padrao,step:19,lead:50,cancel:12}
  assert.deepEqual(await pedido('Dono','PUT',regras),regras)
  for(const mudanca of [{lead:1},{step:10},{cancel:2}]){
    await pedido('Barbeiro','PUT',{...regras,...mudanca},403)
  }
  const turno={...regras,start:481,end:1220,prep:19}
  assert.deepEqual(await pedido('Barbeiro','PUT',turno),turno)
  await db.reiniciar()
  for(const perfil of ['Dono','Barbeiro','Cliente'])assert.deepEqual(await pedido(perfil),turno)
  const novo={...anterior,id:randomUUID(),time:'14:40'}
  for(const [date,time] of [[hoje,'14:21'],[hoje,'14:41'],[amanha,'07:42'],[amanha,'19:25']]){
    await pedido('Dono','POST',{...novo,date,time},400,'agenda')
  }
  const criado=await pedido('Dono','POST',novo,200,'agenda')
  assert.equal(criado.bookings.find(b=>b.id===novo.id).prep,19)
  assert.equal(criado.bookings.find(b=>b.id===anterior.id).prep,5)
  await pedido('Dono','POST',{...novo,id:randomUUID(),date:amanha,time:'08:01'},200,'agenda')
  await pedido('Dono','POST',{...novo,id:randomUUID(),date:amanha,time:'19:06'},200,'agenda')
  await pedido('Dono','POST',{id:randomUUID(),date:hoje,start:919,end:930},409,'pausas')
  await pedido('Barbeiro','POST',{id:randomUUID(),date:hoje,start:1201,end:1220},200,'pausas')
  await pedido('Dono','POST',{id:randomUUID(),date:hoje,start:1220,end:1221},400,'pausas')
  // A alteração de horário passa a usar o novo preparo sem mudar o serviço.
  const versao=criado.bookings.find(b=>b.id===novo.id).version
  const alterar={...novo,version:versao,date:amanha}
  await pedido('Barbeiro','PUT',{...turno,prep:11})
  await pedido('Dono','PUT',{...alterar,time:'15:00'},400,'agenda')
  const remarcada=await pedido('Dono','PUT',{...alterar,time:'14:59'},200,'agenda')
  assert.equal(remarcada.bookings.find(b=>b.id===novo.id).prep,11)
  await pedido('Dono','PUT',{...turno,end:1050})
  const fim=await pedido('Barbeiro','PUT',{...anterior,version:bookings[0].version,status:'concluido',paid:true},200,'agenda')
  assert.equal(fim.bookings.find(b=>b.id===anterior.id).paid,true)
  console.log('Turnos aprovados. Perfis simulados, limites, reinício do banco, preparo histórico, intervalo de 19 minutos, antecedência, pausas e conclusão fora do novo turno.')
}finally{
  await app?.fechar()
  await db.encerrar()
}
