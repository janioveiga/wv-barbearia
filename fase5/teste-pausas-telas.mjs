// Cenário isolado, com perfis de demonstração e um PostgreSQL temporário.
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {banco} from './banco.mjs'
import {servir} from './servidor.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
const db=banco(true)
const erros=[]
let app,browser

async function abrir(perfil,width){
  const p=await browser.newPage({
    viewport:{width,height:844},hasTouch:width<768,
    timezoneId:'America/Sao_Paulo',locale:'pt-BR'
  })
  p.setDefaultTimeout(8000)
  p.on('pageerror',e=>erros.push(e.message))
  p.on('response',r=>{if(!r.ok())erros.push(new URL(r.url()).pathname+' '+r.status())})
  await p.goto(app.origem)
  await p.locator('#root[data-view="Dono-0"]').waitFor()
  if(perfil!=='Dono'){
    await p.locator('.profile select').selectOption(perfil)
    await p.locator('#root[data-view="'+perfil+'-0"]').waitFor()
  }
  return p
}
const botao=(p,name)=>p.getByRole('button',{name,exact:true})
async function conferirVagas(bloqueado){
  const p=await abrir('Cliente',390)
  if(await p.locator('.moreHours').count())await p.locator('.moreHours').tap()
  const vagas=await p.locator('.cli-times button').allTextContents()
  for(const hora of ['14:00','15:10'])assert(vagas.includes(hora),'Vaga adjacente ausente '+hora)
  for(const hora of ['14:10','14:50','15:00'])assert.equal(vagas.includes(hora),!bloqueado,hora)
  assert.equal(await botao(p,'Liberar').count(),0)
  await p.close()
}

try{
  await db.iniciar()
  app=await servir(db,0)
  browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
  const dono=await abrir('Dono',390)
  await botao(dono,'Agenda').tap()
  await botao(dono,'Bloquear horário').tap()
  await dono.fill('#eqStart','14:45')
  await dono.fill('#eqEnd','15:10')
  await botao(dono,'Confirmar bloqueio').tap()
  await dono.locator('.pauseRow').waitFor()
  const {blocks}=await db.pausas('Dono')
  assert.equal(blocks.length,1)
  assert.equal(blocks[0].start,885)
  assert.equal(blocks[0].end,910)
  await db.reiniciar()
  await conferirVagas(true)
  const barbeiro=await abrir('Barbeiro',1366)
  await botao(barbeiro,'Agenda').click()
  assert.match(await barbeiro.locator('.pauseRow').innerText(),/14:45.*15:10/s)
  await botao(barbeiro,'Liberar').click()
  assert.deepEqual(await db.pausas('Barbeiro'),{blocks})
  await botao(barbeiro,'Confirmar liberação').click()
  await barbeiro.locator('.pauseRow').waitFor({state:'detached'})
  assert.deepEqual(await db.pausas('Dono'),{blocks:[]})
  await dono.reload()
  await dono.locator('#root[data-view="Dono-0"]').waitFor()
  await botao(dono,'Agenda').tap()
  assert.equal(await dono.locator('.pauseRow').count(),0)
  await conferirVagas(false)
  assert.deepEqual(erros,[])
  console.log('Pausa confirmada no celular, preservada no reinício, liberada pelo barbeiro no computador e refletida nas vagas do cliente.')
}finally{
  await browser?.close()
  await app?.fechar()
  await db.encerrar()
}
