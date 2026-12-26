const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')
const {randomUUID}=require('node:crypto')
const despesas=Array.from({length:205},(_,i)=>({id:randomUUID(),item:'Despesa '+i,date:'2026-01-01',amount:10}))
const calls=[]
let falha=false
const ctx=vm.createContext({
 nuvem:true,role:'Dono',offline:false,AbortSignal,settings:{},metExpenses:[],metFromDate:()=>0,toast:()=>{},
 async bancoFetch(url,op){
  const cursor=new URL(url,'http://localhost').searchParams.get('after')
  calls.push([url,op.method])
  if(cursor&&falha)return {ok:false}
  const offset=cursor?despesas.findIndex(d=>d.id===cursor)+1:0
  const expenses=despesas.slice(offset,offset+100)
  return {ok:true,json:async()=>({expenses,goal:100,open:true,
    next:offset+100<despesas.length?expenses.at(-1).id:undefined})}
 }
})
vm.runInContext(readFileSync(__dirname+'/local.js','utf8'),ctx)
;(async()=>{
 assert.equal(await ctx.localRequest('GET','estado'),true)
 assert.equal(ctx.metExpenses.length,205)
 assert.deepEqual(calls.map(c=>c[0]),['/api/estado','/api/estado?after='+despesas[99].id,'/api/estado?after='+despesas[199].id])
 falha=true
 despesas[0]={...despesas[0],item:'Alterada'}
 assert.equal(await ctx.localRequest('GET','estado'),false)
 assert.equal(ctx.metExpenses[0].item,'Despesa 0')
 assert.equal(ctx.metExpenses.length,205)
 falha=false
 calls.length=0
 assert.equal(await ctx.localRequest('POST','despesas',despesas.at(-1)),true)
 assert.deepEqual(calls.map(c=>c[1]),['POST','GET','GET'])
 assert.equal(ctx.metExpenses[0].item,'Alterada')
 console.log('205 despesas no painel, falha parcial preserva a lista e uma gravação por envio OK')
})()
