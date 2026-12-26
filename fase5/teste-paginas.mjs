import assert from 'node:assert/strict'
import {banco} from './banco.mjs'
import {servir} from './servidor.mjs'
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('playwright')
const db=banco(true)
let app,browser
try{
 await db.iniciar()
 assert.match(db.containerTeste,/^wv-teste-/)
 execFileSync('docker',['exec','-i',db.containerTeste,'psql','-U','postgres','-v','ON_ERROR_STOP=1'],{input:`
  insert into clientes(loja_id,nome,email,cadastrado_por)
  select loja_id,'Fictício '||i,i||'@example.org',usuario_id from profissionais cross join generate_series(1,205) i where dono;`})
 app=await servir(db,0)
 browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 const p=await browser.newPage({viewport:{width:390,height:844}})
 const pages=[]
 p.on('response',r=>{if(r.url().includes('/api/clientes'))pages.push(r)})
 await p.goto(app.origem)
 await p.waitForFunction(()=>localReady&&!localBusy&&localIndices.size===205,null,{timeout:8000})
 assert.deepEqual(await Promise.all(pages.map(async r=>(await r.json()).clients.length)),[100,100,5])
 const headers={'X-WV-Perfil':'Barbeiro'}
 const response=await p.request.get(pages[1].url(),{headers})
 assert.deepEqual(await response.json(),{clients:[]})
 assert.equal((await p.request.get(app.origem+'/api/clientes?after=abc',{headers})).status(),400)
 const lista=await p.evaluate(()=>people.filter(Boolean))
 await p.route('**/api/clientes?after=*',r=>r.fulfill({status:503,json:{}}))
 assert.equal(await p.evaluate(()=>localClients('Dono')),false)
 assert.deepEqual(await p.evaluate(()=>people.filter(Boolean)),lista)
 console.log('Falha na segunda página preservou os 205 clientes já carregados')
 console.log('205 clientes em três páginas, sem duplicação, cursor inválido e separação entre perfis OK')
}finally{
 await browser?.close()
 await app?.fechar()
 await db.encerrar()
}
