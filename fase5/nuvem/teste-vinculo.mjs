// Duas sessões isoladas usam o servidor e as funções reais em um banco descartável.
// A autenticação e o transporte até o PostgreSQL são simulados. Não usa a nuvem.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {setTimeout as esperar} from 'node:timers/promises'
import {iniciar} from './servidor.mjs'

const {chromium}=createRequire(import.meta.url)('playwright')
const url='https://abcdefghijklmnopqrst.supabase.co',key='sb_publishable_teste'
const servidor=iniciar({SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key},0)
await once(servidor,'listening')
const base='http://localhost:'+servidor.address().port
const db='wv-vinculo-'+randomUUID()
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',stdio:'pipe'})
const sql=(q,...args)=>docker(['exec','-i',db,'psql','-XqAt','-U','postgres','-v','ON_ERROR_STOP=1',...args],q).trim()
const ler=nome=>readFileSync(new URL(nome,import.meta.url),'utf8')
const schema=ler('../../fase4/perfis-teste.sql')+
 execFileSync('bash',['preparar.sh'],{cwd:import.meta.dirname,encoding:'utf8'})+
 ler('autoatendimento.sql')+'\n'+ler('vinculo.sql')
const permitidas=['wv_meu_perfil','wv_turno','wv_estado','wv_servicos','wv_clientes','wv_agenda',
 'wv_pausas','wv_convite','wv_aceitar_convite','wv_autoatendimento']
let browser,criado=false
async function pagina(width,uid,email,erros,chamadas){
 const p=await browser.newPage({viewport:{width,height:820},locale:'pt-BR',timezoneId:'America/Sao_Paulo'})
 p.on('pageerror',e=>erros.push(e.message))
 p.setDefaultTimeout(8000)
 let sessao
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
   if(pathname==='/auth/v1/token'){
    assert.equal(req.postDataJSON().email,email)
    sessao=randomUUID()
    return responder({access_token:sessao,user:{id:uid,email}})
   }
   assert(sessao&&req.headers().authorization==='Bearer '+sessao)
   if(pathname==='/auth/v1/logout'){sessao=null;return responder({})}
   const rpc=pathname.split('/').at(-1)
   assert(permitidas.includes(rpc)&&pathname==='/rest/v1/rpc/'+rpc)
   chamadas.push(rpc)
   const vars=['-v','uid='+uid]
   const parametros=Object.entries(req.postDataJSON()).map(([nome,valor])=>{
    assert(['cliente','codigo','unidade','profissional','acao','dados'].includes(nome))
    vars.push('-v',nome+'='+(typeof valor==='object'?JSON.stringify(valor):valor))
    return nome+" => :'"+nome+"'"
   })
   const resposta=sql(`begin;set local role authenticated;set local request.jwt.claim.sub=:'uid';
      select public.${rpc}(${parametros.join(',')});commit;`,...vars)
   return responder(JSON.parse(resposta))
  }catch(e){
   erros.push(e.stderr?.split('\n')[0]||e.message)
   console.error(erros.at(-1))
   return responder({},500)
  }
 })
 return p
}
async function entrar(p,email,codigo){
 await p.fill('#login [name=email]',email)
 await p.fill('#login [name=password]','acesso-ficticio')
 if(codigo){
  await p.click('#usar-convite')
  await p.fill('#codigo-convite',codigo)
 }
 await p.click('#login button')
}
async function semExcesso(alvo){
 assert(await alvo.locator('body').evaluate(body=>body.scrollWidth<=body.ownerDocument.documentElement.clientWidth))
}
try{
 docker(['run','--pull=never','--network','none','--name',db,'-d','-e','POSTGRES_PASSWORD='+randomUUID(),'postgres:17-alpine'])
 criado=true
 for(let i=0;i<100;i++){
  try{docker(['exec',db,'pg_isready','-h','127.0.0.1','-U','postgres']);break}
  catch(e){if(i===99)throw e;await esperar(300)}
 }
 sql('create role anon;create role authenticated;\n'+schema)
 browser=await chromium.launch({executablePath:'/usr/bin/chromium'})
 for(const [desktop,celular] of [[1366,320],[390,390]]){
  const dono=randomUUID(),uid=randomUUID(),cliente=randomUUID(),loja=randomUUID()
  const emailDono='dono'+desktop+'@example.org',email='cliente'+celular+'@example.org'
  sql(`insert into auth.users(id,email,email_confirmed_at) values ('${dono}','${emailDono}',now()),('${uid}','${email}',now());
   insert into lojas(id,nome) values ('${loja}','WV Barbearia');
   insert into profissionais(loja_id,usuario_id,nome,dono) values ('${loja}','${dono}','Lucas',true);
   insert into clientes(id,loja_id,nome,email) values ('${cliente}','${loja}','André','${email}');
   insert into servicos(loja_id,nome,preco,duracao) values ('${loja}','Corte clássico',4000,35);
   insert into reservas(id,loja_id,profissional_id,cliente_id,servico_id,inicio)
   select gen_random_uuid(),p.loja_id,p.id,'${cliente}',s.id,
     ((wv_interno.agora_loja()::date+1)+time '14:00') at time zone 'America/Sao_Paulo'
   from profissionais p join servicos s on s.loja_id=p.loja_id where p.loja_id='${loja}';`)
  const conta=()=>sql(`select usuario_id from clientes where id='${cliente}'`)
  const erros=[],chamadas=[]
  const equipe=await pagina(desktop,dono,emailDono,erros,chamadas)
  const p=await pagina(celular,uid,email,erros,chamadas)
  await equipe.goto(base)
  await entrar(equipe,emailDono)
  const f=equipe.frameLocator('#painel')
  await f.getByRole('button',{name:'Clientes',exact:true}).click()
  await f.locator('#eqList button').filter({hasText:'André'}).click()
  await f.locator('#eqInvite').click()
  await f.locator('#eqConfirmInvite').waitFor()
  assert(!chamadas.includes('wv_convite'))
  await f.locator('#eqConfirmInvite').click()
  const codigo=await f.locator('#eqInviteCode').inputValue()
  assert(/^[0-9a-f-]{36}$/i.test(codigo))
  await semExcesso(f)
  assert.equal(conta(),'')
  await p.goto(base+'/cliente')
  await entrar(p,email,codigo)
  await p.locator('#confirmar-vinculo').waitFor()
  await semExcesso(p)
  assert.equal(conta(),'')
  assert(!chamadas.includes('wv_aceitar_convite'))
  await p.click('#confirmar-vinculo')
  await p.locator('#cliente #cli-servico').waitFor()
  assert.equal(conta(),uid)
  assert(await p.evaluate(c=>![location.href,JSON.stringify(localStorage),JSON.stringify(sessionStorage)].some(v=>v.includes(c)),codigo))
  await p.click('#sair')
  await p.locator('#login').waitFor()
  await p.reload()
  await entrar(p,email)
  await p.locator('#cliente #cli-servico').waitFor()
  await p.getByRole('button',{name:'Minhas reservas',exact:true}).click()
  const anterior=p.locator('#cliente .cli-reserva')
  await anterior.waitFor()
  assert.match(await anterior.innerText(),/14:00/)
  assert.match(await anterior.innerText(),/Corte clássico/)
  assert.deepEqual(chamadas.filter(n=>n.includes('convite')),['wv_convite','wv_aceitar_convite'])
  assert.equal(conta(),uid)
  assert.deepEqual(erros,[])
  await p.close()
  await equipe.close()
  console.log(`Equipe ${desktop} px e cliente ${celular} px · geração, confirmação, vínculo no PostgreSQL, reentrada sem código e reserva anterior OK`)
 }
}finally{
 await browser?.close()
 if(criado)docker(['rm','-fv',db])
 servidor.close()
}
