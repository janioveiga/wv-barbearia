// Apenas banco descartável e dados fictícios.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {banco} from './banco.mjs'
const db=banco(true)
try{
 await db.iniciar()
 assert.match(db.containerTeste,/^wv-teste-/)
 const antes=await db.consultar()
 const total=30000
 execFileSync('docker',['exec','-i',db.containerTeste,'psql','-U','postgres','-v','ON_ERROR_STOP=1'],{input:`
  insert into despesas(loja_id,descricao,categoria,valor,data)
  select loja_id,'Lançamento de teste em massa '||i,'Produtos',123,(now() at time zone 'America/Sao_Paulo')::date-i%11
  from profissionais cross join generate_series(1,${total}) i where dono;`})
 const dados={id:randomUUID(),item:'Lançamento antigo',category:'Produtos',centavos:1800,date:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(Date.now()-30*86400000))}
 const estado=await db.consultar('despesas',dados)
 const bytes=Buffer.byteLength(JSON.stringify(estado))
 assert(bytes>4194304)
 assert.equal(estado.expenses.length,total+antes.expenses.length+1)
 assert.equal(new Set(estado.expenses.map(d=>d.id)).size,estado.expenses.length)
 assert.equal(estado.expenses.find(d=>d.id===dados.id).amount,18)
 for(let i=1;i<estado.expenses.length;i++){
  const a=estado.expenses[i-1],b=estado.expenses[i]
  assert(a.date>b.date||a.date===b.date&&a.id<b.id)
 }
 assert.deepEqual(await db.consultar('despesas',dados),estado)
 console.log(total,'despesas fictícias adicionadas,',bytes,'bytes no conjunto. Ordem, reenvio e leitura acima de 4 MiB OK')
}finally{await db.encerrar()}
