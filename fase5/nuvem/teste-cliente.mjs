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
const servidor=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key},0)
await once(servidor,'listening')
const base='http://localhost:'+servidor.address().port
const db='wv-cliente-'+randomUUID()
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
     execFileSync('bash',['preparar.sh'],{cwd:import.meta.dirname,encoding:'utf8'})+ler('autoatendimento.sql'))
 browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 for(const width of [320,390,1366]){
  const loja=randomUUID(),uid=randomUUID(),cliente=randomUUID(),barbeiro=randomUUID(),servico=randomUUID()
  // Loja fechada continua aceitando reservas para o dia seguinte.
  const dia=sql(`insert into auth.users(id,email_confirmed_at) values ('${uid}',now());
    insert into lojas(id,nome,aberta) values ('${loja}','WV Barbearia',false);
    insert into clientes(id,usuario_id,loja_id,nome,email)
    values ('${cliente}','${uid}','${loja}','André','andre@example.org');
    insert into profissionais(id,loja_id,usuario_id,nome)
    values ('${barbeiro}','${loja}',gen_random_uuid(),'Lucas');
    insert into servicos(id,loja_id,nome,preco,duracao) values ('${servico}','${loja}','Corte clássico',4590,40);
    select (wv_interno.agora_loja()::date+1)::text;`)
  const p=await browser.newPage({viewport:{width,height:800},locale:'pt-BR',timezoneId:'America/Sao_Paulo'})
  const erros=[],acoes=[],conflitos=[]
  p.on('pageerror',e=>erros.push(e.message))
  p.setDefaultTimeout(7000)
  const sessao=randomUUID()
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
    if(pathname==='/auth/v1/token')return responder({access_token:sessao})
    assert.equal(req.headers().authorization,'Bearer '+sessao)
    if(pathname==='/auth/v1/logout')return responder({})
    assert.equal(pathname,'/rest/v1/rpc/wv_autoatendimento')
    const {acao,dados={}}=req.postDataJSON()
    acoes.push(acao)
    const resposta=sql(`begin;set local role authenticated;set local request.jwt.claim.sub='${uid}';
      select public.wv_autoatendimento(:'acao',:'dados'::jsonb);commit;`,
      '-v','acao='+acao,'-v','dados='+JSON.stringify(dados))
    return responder(JSON.parse(resposta))
   }catch(e){
    const codigo=e.stderr?.match(/ERROR:\s+(23P01|40001):/)?.[1]
    if(codigo){
     conflitos.push(codigo)
     return responder({code:codigo},409)
    }
    erros.push(e.stderr||e.message)
    console.error(erros.at(-1))
    return responder({},500)
   }
  })
  const tela=p.locator('#cliente')
  const botao=name=>tela.getByRole('button',{name,exact:true})
  const hora=name=>tela.locator('#cli-vagas').getByText(name,{exact:true})
  async function conferir(etapa){
   assert.deepEqual(erros,[])
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`${width} px, ${etapa}`)
  }
  async function entrar(){
   await p.fill('#login [name=email]','andre@example.org')
   await p.fill('#login [name=password]','acesso-ficticio')
   await p.click('#login button')
   await tela.locator('#cli-servico').waitFor()
   assert.equal(await p.locator('#painel').count(),0)
   await conferir('catálogo')
  }
  const reservas=()=>JSON.parse(sql(`select coalesce(json_agg(json_build_array(
   to_char(inicio at time zone 'America/Sao_Paulo','YYYY-MM-DD HH24:MI'),status,profissional_id,servico_id,preco)), '[]')
   from reservas where cliente_id='${cliente}';`))
  try{
   await p.goto(base+'/cliente')
   await entrar()
   await tela.locator('#cli-servico').selectOption(servico)
   await tela.locator('#cli-barbeiro').selectOption(width===390?barbeiro:'')
   await tela.locator('#cli-dia').fill(dia)
   await hora('12:00').waitFor()
   assert.match(await tela.innerText(),/Fechada/)
   await conferir('horários livres')
   if(process.env.WV_CAPTURAS)await p.screenshot({path:'/tmp/wv-vagas-'+width+'.png',fullPage:true})
   await hora('12:00').click()
   await botao('Confirmar reserva').waitFor()
   assert.deepEqual(reservas(),[])
   await conferir('revisão')
   // Uma pausa surgiu enquanto o cliente estava lendo a confirmação.
   sql(`insert into wv_interno.ocupacoes(pausa,id,loja_id,profissional_id,periodo)
    values(true,gen_random_uuid(),'${loja}','${barbeiro}','[${dia} 12:00-03,${dia} 12:30-03)');`)
   await botao('Confirmar reserva').click()
   await hora('14:00').waitFor()
   await hora('12:00').waitFor({state:'hidden'})
   assert.deepEqual(reservas(),[])
   await hora('14:00').click()
   assert.match(await tela.innerText(),/45,90/)
   sql(`update servicos set preco=4850 where id='${servico}';`)
   await botao('Confirmar reserva').click()
   await hora('14:00').waitFor()
   assert.deepEqual(conflitos,['23P01','40001'])
   assert.deepEqual(reservas(),[])
   assert.match(await tela.innerText(),/48,50/)
   await hora('14:00').click()
   assert.match(await tela.innerText(),/48,50/)
   await botao('Confirmar reserva').click()
   await botao('Remarcar').waitFor()
   assert.deepEqual(reservas(),[[dia+' 14:00','agendado',barbeiro,servico,4850]])
   await conferir('reserva')
   if(process.env.WV_CAPTURAS)await p.screenshot({path:'/tmp/wv-cliente-'+width+'.png',fullPage:true})
   await p.reload()
   await entrar()
   await botao('Minhas reservas').click()
   await botao('Remarcar').waitFor()
   assert.match(await tela.innerText(),/14:00/)
   await botao('Remarcar').click()
   await hora('14:10').click()
   await botao('Confirmar remarcação').click()
   await botao('Cancelar reserva').waitFor()
   assert.deepEqual(reservas(),[[dia+' 14:10','agendado',barbeiro,servico,4850]])
   await botao('Cancelar reserva').click()
   await botao('Confirmar cancelamento').waitFor()
   await conferir('confirmação do cancelamento')
   await botao('Confirmar cancelamento').click()
   await tela.getByText('Cancelado',{exact:true}).waitFor()
   assert.deepEqual(reservas(),[[dia+' 14:10','cancelado',barbeiro,servico,4850]])
   assert.deepEqual(acoes.filter(a=>['criar','remarcar','cancelar'].includes(a)),['criar','criar','criar','remarcar','cancelar'])
   await p.click('#sair')
   await p.locator('#login').waitFor()
   assert.equal(await tela.isVisible(),false)
   await conferir('saída')
   console.log(width+' px OK · loja fechada, disputa de vaga, novo preço, criação, nova sessão, remarcação, cancelamento e saída. PostgreSQL local.')
  }catch(e){
   console.error({width,acoes,erros,tela:await p.locator('body').innerText()})
   throw e
  }finally{await p.close()}
 }
}finally{
 servidor.close()
 try{await browser?.close()}finally{if(criado)docker(['rm','-fv',db])}
}
