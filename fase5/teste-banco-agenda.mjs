import {banco} from './banco.mjs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const db=banco(true)
try{
 await db.iniciar()
 const data=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date(Date.now()+86400000))
 const cli={id:randomUUID(),name:'Lucas',contact:'teste@teste.com.br'}
 await db.clientes('Dono',cli)
 const r={id:randomUUID(),client:cli.id,service:0,date:data,time:'09:00',status:'agendado',paid:false}
 const conflito=e=>e.status===409
 await assert.rejects(db.agenda('Barbeiro','criar',r),conflito)
 const a=await db.agenda('Dono','criar',r)
 console.log(a)
 assert.deepEqual(await db.agenda('Dono','criar',r),a)
 assert.deepEqual(await db.agenda('Barbeiro','ler'),a)
 assert.equal((await db.ocupados()).slots.length,1)
 await assert.rejects(db.agenda('Dono','criar',{...r,id:randomUUID(),time:'09:40'}),conflito)
 await assert.rejects(db.agenda('Dono','criar',{...r,id:randomUUID(),time:'18:20'}),conflito)
 const editar=async(d,status,paid=false,time=d.time)=>(await db.agenda('Barbeiro','alterar',{...d,status,paid,time})).bookings[0]
 const novo=await editar(a.bookings[0],'agendado',false,'12:00')
 assert.equal(novo.time,'12:00')
 await assert.rejects(editar(a.bookings[0],'falta'),conflito)
 const fim=await editar(novo,'concluido',true)
 assert(fim.paid&&fim.receivedDate)
 const revertido=await editar(fim,'agendado')
 assert(!revertido.paid&&!revertido.receivedDate)
 const falta=await editar(revertido,'falta')
 assert.equal((await db.ocupados()).slots.length,0)
 const [v1,v2]=await Promise.allSettled([db.agenda('Dono','criar',{...r,id:randomUUID()}),db.agenda('Dono','criar',{...r,id:randomUUID()})])
 assert.equal([v1,v2].filter(x=>x.status==='fulfilled').length,1)
 await db.reiniciar()
 assert.equal((await db.agenda('Dono','ler')).bookings.length,2)
 console.log('OK')
}finally{await db.encerrar()}
