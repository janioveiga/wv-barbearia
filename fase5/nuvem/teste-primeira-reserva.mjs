// Integração local. Apenas a identidade e o transporte HTTP são simulados.
// O navegador usa o servidor da aplicação e as funções reais do PostgreSQL.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {setTimeout as esperar} from 'node:timers/promises'
import {iniciar} from './servidor.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co', key='sb_publishable_teste'
const servidor=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key},0,{cadastro:true,acesso:true})
await once(servidor,'listening')
const base='http://localhost:'+servidor.address().port
const db='wv-primeira-reserva-'+randomUUID()
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',stdio:'pipe'})
function sql(q,...args){
 return docker(['exec','-i',db,'psql','-XqAt','-U','postgres','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose',...args],q).trim()
}
const ler=nome=>readFileSync(new URL(nome,import.meta.url),'utf8')
let browser,criado=false
try{
 assert.equal((await fetch(base+'/cliente')).status,200,'Rota do cliente')
 docker(['run','--pull=never','--network','none','--name',db,'-d','-e','POSTGRES_PASSWORD='+randomUUID(),'postgres:17-alpine'])
 criado=true
 for(let i=0;i<100;i++){
  try{docker(['exec',db,'pg_isready','-h','127.0.0.1','-U','postgres']);break}
  catch(e){if(i===99)throw e;await esperar(300)}
 }
 sql('create role anon;create role authenticated;\n'+ler('../../fase4/perfis-teste.sql')+
     execFileSync('bash',['preparar.sh'],{cwd:import.meta.dirname,encoding:'utf8'})+
     ['autoatendimento.sql','vagas-publicas.sql','vinculo.sql','primeiro-cliente.sql'].map(ler).join('\n'))
 const loja=randomUUID(),dono=randomUUID(),barbeiro=randomUUID(),servico=randomUUID()
 sql(`insert into auth.users(id,email,email_confirmed_at) values ('${dono}','dono@example.org',now());
     insert into lojas(id,nome,aberta) values ('${loja}','WV Barbearia',true);
     insert into profissionais(id,loja_id,usuario_id,nome,dono)
     values ('${barbeiro}','${loja}','${dono}','Lucas',true);
     insert into servicos(id,loja_id,nome,preco,duracao)
     values ('${servico}','${loja}','Corte clássico',4590,40);`)
 browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 for(const [indice,width] of [320,390,1366].entries()){
  const uid=randomUUID(),email='visitante'+width+'@example.org',password=randomUUID(),nome='André Lima'
  const dia=sql(`select (wv_interno.agora_loja()::date+${indice+1})::text`)
  const p=await browser.newPage({viewport:{width,height:820},locale:'pt-BR',timezoneId:'America/Sao_Paulo',serviceWorkers:'block'})
  const erros=[],acoes=[]
  p.on('pageerror',e=>erros.push(e.message))
  p.setDefaultTimeout(8000)
  let sessao
  const vinculo=()=>sql(`select count(*) from clientes where usuario_id='${uid}'`)
  const confirmado=()=>sql(`select email_confirmed_at is not null from auth.users where id='${uid}'`)
  const reserva=()=>sql(`select count(*) from reservas r join clientes c on c.id=r.cliente_id
     where c.usuario_id='${uid}' and r.loja_id='${loja}' and r.profissional_id='${barbeiro}'
     and r.servico_id='${servico}' and r.inicio='${dia} 14:00-03' and r.status='agendado' and r.preco=4590`)
  await p.route('**/*',async rota=>{
   const req=rota.request(),{origin,pathname}=new URL(req.url())
   if(origin===base)return rota.continue()
   const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'apikey,authorization,content-type'}
   const responder=(json,status=200)=>rota.fulfill({headers,json,status})
   try{
    assert.equal(origin,url)
    if(req.method()==='OPTIONS')return responder({})
    assert.equal(req.method(),'POST')
    assert.equal(req.headers().apikey,key)
    const dados=req.postDataJSON()
    if(pathname==='/rest/v1/rpc/wv_vagas_publicas'){
     assert(!req.headers().authorization)
     return responder(JSON.parse(sql("begin;set local role anon;select public.wv_vagas_publicas(:'acao',:'dados'::jsonb);commit;",'-v','acao='+dados.acao,'-v','dados='+JSON.stringify(dados.dados))))
    }
    if(pathname==='/auth/v1/signup'){
     assert.deepEqual(dados,{email,password})
     assert(!req.headers().authorization)
     sql(`insert into auth.users(id,email) values ('${uid}','${email}')`)
     return responder({id:uid})
    }
    if(pathname==='/auth/v1/verify'||pathname==='/auth/v1/token'){
     assert(!req.headers().authorization)
     if(pathname.endsWith('/verify')){
      assert.deepEqual(dados,{email,token:'045678',type:'signup'})
      sql(`update auth.users set email_confirmed_at=now() where id='${uid}'`)
     }else assert.deepEqual(dados,{email,password})
     assert.equal(confirmado(),'t')
     sessao=randomUUID()
     return responder({access_token:sessao,user:{id:uid,email,email_confirmed_at:new Date().toISOString()}})
    }
    assert(sessao&&req.headers().authorization==='Bearer '+sessao)
    if(pathname==='/auth/v1/logout'){sessao=null;return responder({})}
    const inicio=`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';`
    if(pathname==='/rest/v1/rpc/wv_primeiro_cliente'){
     assert.deepEqual(dados,{nome})
     acoes.push('ficha')
     const r=JSON.parse(sql(inicio+"select public.wv_primeiro_cliente(:'nome');commit;",'-v','nome='+dados.nome))
     assert.equal(r.linked,true)
     return responder(r)
    }
    assert.equal(pathname,'/rest/v1/rpc/wv_autoatendimento')
    const {acao,dados:pedido={}}=dados
    acoes.push(acao)
    return responder(JSON.parse(sql(inicio+"select public.wv_autoatendimento(:'acao',:'dados'::jsonb);commit;",
      '-v','acao='+acao,'-v','dados='+JSON.stringify(pedido))))
   }catch(e){
    erros.push(e.stderr?.split('\n')[0]||e.message)
    console.error(erros.at(-1))
    return responder({},500)
   }
  })
  const enviar=id=>p.locator('#'+id+' button[type=submit]').click()
  const tela=p.locator('#cliente')
  const botao=name=>tela.getByRole('button',{name,exact:true})
  async function conferir(){
   assert.deepEqual(erros,[])
   assert(await p.evaluate(()=>!localStorage.length&&!sessionStorage.length&&document.documentElement.scrollWidth<=innerWidth))
  }
  try{
   await p.goto(base+'/cliente')
   await p.click('#consultar-vagas')
   await tela.locator('#cli-dia').fill(dia)
   await tela.locator('#cli-vagas').getByText('14:00',{exact:true}).click()
   await botao('Entrar para confirmar').click()
   await p.click('#criar-conta')
   await p.fill('#cadastro [name=email]',email)
   await p.fill('#cadastro [name=password]',password)
   await p.fill('#cadastro [name=repeat]',password)
   await enviar('cadastro')
   await p.waitForSelector('#verificar-email:visible')
   assert.equal(confirmado(),'f')
   assert.equal(vinculo(),'0')
   await p.fill('#verificar-email [name=token]','045678')
   await enviar('verificar-email')
   await p.click('#primeira-visita')
   await p.fill('#nova-ficha [name=nome]',nome)
   assert.equal(confirmado(),'t')
   assert.equal(vinculo(),'0')
   await conferir()
   await p.locator('#nova-ficha').getByRole('button',{name:'Criar ficha e agendar'}).click()
   await botao('Confirmar reserva').waitFor()
   assert.equal(vinculo(),'1')
   assert.equal(sql(`select count(*) from clientes where usuario_id='${uid}' and loja_id='${loja}' and nome='${nome}' and email='${email}'`),'1')
   assert.match(await tela.innerText(),/14:00/)
   assert.equal(reserva(),'0')
   await botao('Confirmar reserva').click()
   await botao('Remarcar').waitFor()
   assert.equal(reserva(),'1')
   await conferir()
   await p.click('#sair')
   await p.waitForSelector('#login button:enabled')
   await p.reload()
   await p.fill('#login [name=email]',email)
   await p.fill('#login [name=password]',password)
   await p.click('#login button')
   await botao('Minhas reservas').click()
   await botao('Remarcar').waitFor()
   assert.match(await tela.innerText(),/14:00/)
   assert.equal(vinculo(),'1')
   assert.equal(reserva(),'1')
   assert.deepEqual(acoes.filter(a=>a==='ficha'||a==='criar'),['ficha','criar'])
   await conferir()
   console.log(width+' px OK · conta e confirmação simuladas, horário preservado ao cadastrar, ficha sem convite, primeira reserva e reentrada no PostgreSQL local.')
  }finally{await p.close()}
 }
}finally{
 servidor.close()
 try{await browser?.close()}finally{if(criado)docker(['rm','-fv',db])}
}
