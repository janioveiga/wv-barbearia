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
  const pagina=await fetch(origin)
  const cookie=pagina.headers.get('set-cookie').split(';')[0]
  assert.match(await pagina.text(),/window.WV_LOCAL=true/)
  async function pedido(url,body,status=200,h={}){
    const method=body===undefined?'GET':url==='despesas'?'POST':'PUT'
    const r=await fetch(origin+'/api/'+url,{method,credentials:'same-origin',
      headers:{cookie,origin,'x-wv-perfil':'Dono','content-type':'application/json',...h},body:JSON.stringify(body)})
    assert.equal(r.status,status)
    return r.json()
  }
  const inicial=await pedido('estado')
  assert.equal(inicial.expenses.length,2)
  assert.equal(inicial.open,true)
  assert.equal(inicial.goal,12000)
  for(const goal of [0,-5,123.456,10000000,'12500',null])await pedido('meta',{goal},400)
  await pedido('meta',{goal:15000},403,{'x-wv-perfil':'Barbeiro'})
  await pedido('meta',{goal:15000},403,{'x-wv-perfil':'Cliente'})
  assert.equal((await pedido('meta',{goal:10500})).goal,10500)
  assert.equal((await pedido('meta',{goal:10840.95})).goal,10840.95)
  await pedido('estado',undefined,403,{cookie:''})
  await pedido('estado',undefined,403,{'x-wv-perfil':'Cliente'})
  await pedido('loja',{open:false},403,{'x-wv-perfil':'Barbeiro'})
  await pedido('loja',{open:false},403,{origin:'https://example.org'})
  await pedido('loja',{open:false},415,{'content-type':'text/plain'})
  await pedido('loja',{open:'false'},400)
  assert.equal((await pedido('loja',{open:false})).open,false)
  const e={id:randomUUID(),category:'Produtos',item:"Óleo d'argan",amount:19.99,date:inicial.expenses[0].date}
  for(const campos of [{amount:-10},{amount:0.005},{date:'2026-02-30'},{category:'Inválida'},{id:1},{perfil:'Dono'},{item:''}])
    await pedido('despesas',{...e,...campos},400)
  await pedido('despesas',{...e,item:'a'.repeat(2050)},413)
  const [a,b]=await Promise.all([pedido('despesas',e),pedido('despesas',e)])
  assert.deepEqual(a,b)
  assert.equal(a.expenses.length,3)
  assert.deepEqual(a.expenses.find(d=>d.id===e.id),e)
  await pedido('despesas',{...e,amount:9},409)
  await db.reiniciar()
  assert.deepEqual(await pedido('estado'),a)
  assert.equal((await pedido('estado')).goal,10840.95)
  assert.equal((await pedido('meta',{goal:9000})).goal,9000)
  assert.equal((await pedido('loja',{open:true})).open,true)
  console.log('Aprovado. Origem, perfil, formato, funcionamento, categoria, centavos, meta mensal, reenvio simultâneo e persistência após reinício do PostgreSQL.')
}finally{
  await app?.fechar()
  await db.encerrar()
}
