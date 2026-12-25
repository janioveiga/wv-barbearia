import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {banco} from './banco.mjs'
import {servir} from './servidor.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
const db=banco(true)
let app,browser
try{
  await db.iniciar()
  app=await servir(db,0)
  browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
  for(const width of [390,1366]){
    const p=await browser.newPage({viewport:{width,height:844},timezoneId:'America/Sao_Paulo',hasTouch:width===390,locale:'pt-BR'})
    const erros=[]
    p.on('pageerror',e=>erros.push(e.message))
    p.setDefaultTimeout(6000)
    const botao=name=>p.getByRole('button',{name,exact:true}).first().click()
    const perfil=async role=>{
      await p.locator('.profile select').selectOption(role)
      await p.locator('#root[data-view="'+role+'-0"]').waitFor()
    }
    const pedido=async(role,body,status=200)=>{
      const resposta=await p.request.fetch(app.origem+'/api/clientes',{
        method:body?'POST':'GET',headers:{Origin:app.origem,'X-WV-Perfil':role},data:body
      })
      assert.equal(resposta.status(),status,'Resposta inesperada a '+role+' em /api/clientes')
      return resposta.json()
    }
    const nome="Davi D'Ávila "+width
    const email='davi.'+width+'@example.com'
    const final=String(width).padStart(4,'0')
    const fone='+553890000'+final
    const homonimos=p.locator('#eqList button').filter({hasText:nome})
    const cadastrar=async(contato,esperarErro=false)=>{
      await botao('Novo cliente')
      await p.locator('#eqName').fill(nome)
      await p.locator('#eqContact').fill(contato)
      await botao('Cadastrar')
      if(esperarErro){
        await p.locator('#eqError').filter({hasText:/\S/}).waitFor()
        await botao('Fechar')
      }else await p.locator('dialog').waitFor({state:'hidden'})
    }
    await p.goto(app.origem)
    await botao('Clientes')
    await cadastrar(' '+email.toUpperCase()+' ')
    await cadastrar(email,true)
    await homonimos.first().waitFor()
    assert.equal(await homonimos.count(),1)
    const dono=(await pedido('Dono')).clients.find(c=>c.contact===email)
    assert.equal(dono.name,nome)
    await perfil('Barbeiro')
    await botao('Clientes')
    await p.locator('#eqList').waitFor()
    assert.equal(await homonimos.count(),0)
    await cadastrar('(38) 90000-'+final)
    await cadastrar(fone,true)
    const barbeiro=(await pedido('Barbeiro')).clients.filter(c=>c.name===nome)
    assert.equal(barbeiro.length,1)
    assert.equal(barbeiro[0].contact,fone)
    assert.notEqual(barbeiro[0].id,dono.id)
    const duplicata=await pedido('Barbeiro',{id:randomUUID(),name:'Outro nome',contact:email},409)
    assert(!JSON.stringify(duplicata).includes(nome))
    assert(!JSON.stringify(duplicata).includes(dono.id))
    await perfil('Cliente')
    assert.equal(await p.locator('.clientDirectory').count(),0)
    await pedido('Cliente',undefined,403)
    await pedido('Cliente',{id:randomUUID(),name:nome,contact:email},403)
    await p.reload()
    await botao('Clientes')
    await homonimos.nth(1).waitFor()
    assert.equal(await homonimos.count(),2)
    assert(!(await homonimos.allTextContents()).join('').includes(email))
    const telefone=homonimos.filter({hasText:'Telefone final '+final})
    await telefone.click()
    assert((await p.locator('dialog').innerText()).includes('(38) 90000-'+final))
    await botao('Fechar')
    await homonimos.filter({hasText:'da•••@example.com'}).click()
    assert((await p.locator('dialog').innerText()).includes(email))
    await botao('Fechar')
    await perfil('Barbeiro')
    await botao('Clientes')
    await telefone.waitFor()
    assert.equal(await homonimos.count(),1)
    await botao('Hoje')
    await botao('Novo horário')
    const inline='reserva.'+width+'@example.com'
    await p.locator('#eqName').fill('Cadastro na agenda '+width)
    await p.locator('#eqContact').fill(inline)
    await p.locator('#eqDay').selectOption('1')
    await botao('Agendar')
    await p.locator('dialog').waitFor({state:'hidden'})
    assert.equal((await pedido('Barbeiro')).clients.filter(c=>c.contact===inline).length,1)
    await p.reload()
    await botao('Clientes')
    await p.getByText('Cadastro na agenda '+width,{exact:false}).first().waitFor()
    assert.deepEqual(erros,[])
    await p.close()
    console.log(width+' px • Cadastro, recarga, homônimos, máscaras, contatos únicos e perfis conferidos.')
  }
}finally{
  await browser?.close()
  await app?.fechar()
  await db.encerrar()
}
