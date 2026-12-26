import {banco} from './banco.mjs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const db=banco(true)
try {
 await db.iniciar()
 assert.match(db.containerTeste,/^wv-teste-/)
 execFileSync('docker',['exec','-i',db.containerTeste,'psql','-U','postgres','-v','ON_ERROR_STOP=1'],{input:`
  begin;
  set local timezone='America/Sao_Paulo';
  insert into clientes(loja_id,nome,email,cadastrado_por)
   select loja_id,'Cliente fictício','agenda@example.org',usuario_id from profissionais where not dono;
  alter table reservas disable trigger reservar;
  insert into reservas(loja_id,profissional_id,cliente_id,servico_id,inicio,duracao,preco,preparo,periodo)
   select p.loja_id,p.id,c.id,s.id,t,40,4500,5,tstzrange(t,t+interval '45 minutes')
   from profissionais p join clientes c using(loja_id)
   cross join (select id from servicos order by id limit 1) s
   cross join generate_series(current_date+interval '1 day',current_date+interval '1 day 1004 hours',interval '1 hour') t
   where not p.dono;
  alter table reservas enable trigger reservar;
  commit;`})
 const {bookings}=await db.agenda('Dono','ler')
 const {slots}=await db.ocupados()
 assert.equal(bookings.length,1005)
 assert.equal(new Set(bookings.map(b=>b.id)).size,1005)
 assert.deepEqual(slots,bookings.map(({date,time,min,prep})=>({date,time,min,prep})))
 assert.deepEqual(slots,slots.slice().sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)))
 console.log('1.005 reservas no banco local, sem repetição e sem identificadores na consulta de vagas')
} finally {await db.encerrar()}

// Simula páginas da API em ordem de identificador diferente da ordem dos horários.
const ids=[1,2,3].map(i=>'10000000-0000-4000-8000-00000000000'+i)
const mocks={
 '/api/pausas':{blocks:[]},
 '/api/turno':{},
 '/api/agenda':{bookings:[{id:ids[0],date:'2026-01-03',time:'12:00'}],next:ids[0]},
 ['/api/agenda?after='+ids[0]]:{bookings:[{id:ids[1],date:'2026-01-01',time:'10:00'}],next:ids[1]},
 ['/api/agenda?after='+ids[1]]:{bookings:[{id:ids[2],date:'2026-01-01',time:'09:00'}]}
}
const ctx={wvLocal:true,offline:false,localBusy:false,role:'Dono',bookings:[],seq:0,settings:{},blocks:[],
 localIndices:new Map(),localShift:d=>d,metFromDate:d=>d,toast:()=>{},AbortSignal,
 bancoFetch:async url=>({ok:!!mocks[url],status:mocks[url]?200:503,json:async()=>structuredClone(mocks[url])})}
runInNewContext(readFileSync(new URL('../wv/agenda-local.js',import.meta.url),'utf8'),ctx)
assert(await ctx.localAgenda('Dono'))
assert.deepEqual(ctx.bookings.map(b=>b.uuid),[ids[2],ids[1],ids[0]])
const previous=JSON.stringify(ctx.bookings)
delete mocks['/api/agenda?after='+ids[1]]
assert.equal(await ctx.localAgenda('Dono'),false)
assert.equal(JSON.stringify(ctx.bookings),previous)
mocks['/api/agenda?after='+ids[0]].next=ids[0]
assert.equal(await ctx.localAgenda('Dono'),false)
assert.equal(JSON.stringify(ctx.bookings),previous)
console.log('Painel reuniu três páginas em ordem de horário e preservou a agenda após falha ou cursor repetido')
