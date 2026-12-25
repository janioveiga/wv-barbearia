// Percorre a página servida por Node, com perfis de demonstração e dados fictícios.
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {banco} from './banco.mjs'
import {servir} from './servidor.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
const db=banco(true), erros=[]
let app,browser
try{
  await db.iniciar()
  app=await servir(db,0)
  browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
  async function abrir(width){
    const p=await browser.newPage({viewport:{width,height:844},hasTouch:width<768,timezoneId:'America/Sao_Paulo',locale:'pt-BR'})
    p.setDefaultTimeout(8000)
    p.on('pageerror',e=>erros.push(e.message))
    await p.goto(app.origem)
    await p.locator('#root[data-view="Dono-0"]').waitFor()
    return p
  }
  const p=await abrir(390)
  const clicar=(tela,name)=>tela.getByRole('button',{name,exact:true}).click()
  const perfil=async(tela,nome)=>{
    await tela.locator('.profile select').selectOption(nome)
    await tela.locator('#root[data-view="'+nome+'-0"]').waitFor()
  }
  const editar=async tela=>{
    await clicar(tela,'Ajustes')
    assert.equal(await tela.getByRole('button',{name:'Editar turno'}).count(),1,'Turno deve ser editável no servidor local')
    await clicar(tela,'Editar turno')
    assert(await tela.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth))
  }
  const campo=(tela,nome)=>tela.locator('dialog input[name="'+nome+'"]')
  const salvar=async tela=>{
    await clicar(tela,'Salvar horários')
    await tela.locator('dialog').waitFor({state:'hidden'})
  }
  await clicar(p,'Novo horário')
  await p.fill('#eqName','Teste de turno')
  await p.fill('#eqContact','turno@example.org')
  await p.selectOption('#eqTime','14:00')
  await p.click('#eqSubmit')
  await p.locator('.booking').filter({hasText:'Teste de turno'}).waitFor()
  await editar(p)
  await campo(p,'end').fill('09:30')
  await clicar(p,'Salvar horários')
  assert(await p.locator('dialog output').evaluate(el=>el.textContent.length>0&&el===document.activeElement))
  for(const [nome,valor] of Object.entries({start:'09:00',end:'18:00',prep:'20',step:'15',lead:'15',cancel:'4'}))await campo(p,nome).fill(valor)
  await p.route('**/api/turno',r=>r.fulfill({status:503,json:{}}),{times:1})
  await clicar(p,'Salvar horários')
  await p.locator('dialog output').filter({hasText:/confirmar|salvar/i}).waitFor()
  assert.equal(await campo(p,'end').inputValue(),'18:00')
  await salvar(p)
  await p.close()
  await db.reiniciar()
  const equipe=await abrir(1366)
  assert.equal(await equipe.locator('.nextLine time').innerText(),'14:00')
  const conferir=async(tela,fim)=>{
    await perfil(tela,'Cliente')
    if(await tela.locator('.moreHours').count())await tela.locator('.moreHours').click()
    const vagas=await tela.locator('.cli-times button').allTextContents()
    assert.equal(vagas[0],'14:45','Manter o preparo de cinco minutos da reserva anterior')
    assert.equal(vagas.at(-1),fim)
    assert.equal(await tela.getByRole('button',{name:'Ajustes'}).count(),0)
  }
  await conferir(equipe,'17:00')
  await perfil(equipe,'Barbeiro')
  await editar(equipe)
  for(const [nome,valor] of Object.entries({step:'15',lead:'15',cancel:'4'})){
    assert.equal(await campo(equipe,nome).inputValue(),valor)
    assert.equal(await campo(equipe,nome).isEditable(),false)
  }
  await campo(equipe,'end').fill('17:00')
  await campo(equipe,'prep').fill('15')
  await salvar(equipe)
  const cliente=await abrir(320)
  await conferir(cliente,'16:00')
  await equipe.reload()
  await equipe.locator('#root[data-view="Dono-0"]').waitFor()
  await editar(equipe)
  assert.equal(await campo(equipe,'prep').inputValue(),'15')
  assert.equal(await campo(equipe,'end').inputValue(),'17:00')
  assert.deepEqual(erros,[])
  console.log('Turno em 320, 390 e 1366 px. Validação, falha de gravação, reinício do banco, permissões simuladas, preparo anterior e vagas do cliente conferidos.')
}finally{
  await browser?.close()
  await app?.fechar()
  await db.encerrar()
}
