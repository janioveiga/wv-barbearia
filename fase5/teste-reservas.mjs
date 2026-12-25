// Cenário de ponta a ponta. Somente dados fictícios em PostgreSQL temporário.
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {banco} from './banco.mjs'
import {servir} from './servidor.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const db=banco(true)
let app,browser
try{
  await db.iniciar()
  app=await servir(db,0)
  browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
  const erros=[]
  const abrir=async width=>{
    const p=await browser.newPage({viewport:{width,height:844},timezoneId:'America/Sao_Paulo',hasTouch:width===390,locale:'pt-BR'})
    p.on('pageerror',e=>erros.push(e.message))
    p.on("response",r=>{if(!r.ok())console.error(new URL(r.url()).pathname,r.status())})
    p.setDefaultTimeout(8000)
    await p.goto(app.origem)
    await p.locator('#root[data-view="Dono-0"]').waitFor()
    return p
  }
  let p=await abrir(390)
  const botao=name=>p.getByRole('button',{name,exact:true}).first().click()
  const linha=nome=>p.locator('.booking').filter({hasText:nome})
  const fechar=()=>p.locator('dialog').waitFor({state:'hidden'})
  const novo=async (nome,hora,email)=>{
    await botao('Novo horário')
    await p.locator('#eqName').fill(nome)
    await p.locator('#eqContact').fill(email)
    await p.locator('#eqService').selectOption('0')
    await p.locator('#eqDay').selectOption('0')
    await p.locator('#eqTime').selectOption(hora)
    await p.locator('#eqSubmit').click()
    await fechar()
    await linha(nome).waitFor()
  }
  const indicadores=async faltas=>{
    await botao('Métricas')
    await p.locator('.periods').getByText('Hoje',{exact:true}).click()
    const texto=async el=>(await el.innerText()).replace(/\s+/g,'')
    assert.equal(await texto(p.locator('.metRevenue h2')),'R$45')
    assert.equal(await texto(p.locator('.metRevenue .between').filter({hasText:'Recebido no período'}).locator('b')),'R$45')
    const relatorio=p.locator('details.report').filter({hasText:'Ocupação por horário'})
    if(!await relatorio.evaluate(el=>el.open))await relatorio.locator('summary').click()
    await relatorio.locator('.between').filter({hasText:'Faltas'}).locator('b').waitFor({state:'visible'})
    assert.equal(await texto(relatorio.locator('.between').filter({hasText:'Faltas'}).locator('b')),String(faltas))
  }
  const gravado=async (horario,situacao,pago)=>{
    const {bookings}=await db.agenda('Dono','ler')
    const encontrados=bookings.filter(b=>b.time===horario)
    assert.equal(encontrados.length,1)
    assert.equal(encontrados[0].status,situacao)
    assert.equal(encontrados[0].paid,pago)
    return encontrados[0]
  }
  const primeiro='Bruno da Silva'
  const segundo='Pedro de Souza'
  await novo(primeiro,'14:00','bruno@example.org')
  const reserva=await gravado('14:00','agendado',false)
  await p.reload()
  await p.locator('.nextVisit').filter({hasText:primeiro}).waitFor()
  await botao('Concluir')
  await botao('Recebi tudo')
  await fechar()
  assert.equal((await gravado('14:00','concluido',true)).id,reserva.id)
  await indicadores(0)
  await p.close()
  console.log('390 px • Novo cliente, agendamento às 14h, recarga, conclusão direta, recebimento e faturamento de R$ 45.')
  p=await abrir(1366)
  await indicadores(0)
  await botao('Hoje')
  await novo(segundo,'15:00','pedro@example.org')
  await linha(segundo).click()
  await botao('Registrar falta')
  await botao('Confirmar')
  await fechar()
  await gravado('15:00','falta',false)
  await indicadores(1)
  await botao('Agenda')
  await linha(segundo).click()
  await botao('Desfazer última alteração')
  await fechar()
  await gravado('15:00','agendado',false)
  await p.reload()
  await indicadores(0)
  await botao('Agenda')
  await linha(segundo).waitFor()
  assert.equal((await gravado('14:00','concluido',true)).id,reserva.id)
  await p.locator('.profile select').selectOption('Cliente')
  await p.locator('#root[data-view="Cliente-0"]').waitFor()
  if(await p.locator('.moreHours').count())await p.locator('.moreHours').click()
  const horarios=await p.locator('.cli-times button').allTextContents()
  assert(horarios.includes('15:50'),'Deve haver uma vaga após o segundo atendimento.')
  for(const hora of ['14:00','14:40','15:00','15:40'])assert(!horarios.includes(hora),'Horário ocupado ou em preparação oferecido ao cliente: '+hora)
  assert(!((await p.locator('main').innerText()).includes(segundo)))
  assert.deepEqual(erros,[])
  console.log('1366 px • Recebimento em outra sessão, falta, desfazer, recarga e disponibilidade conferidos.')
}finally{
  await browser?.close()
  await app?.fechar()
  await db.encerrar()
}
