// Processo separado do webhook. Só chama a Meta quando as duas ativações estão presentes.
import {setTimeout as aguardar} from 'node:timers/promises'
import {proximoAviso,registrarResultado} from './banco.mjs'
import {criarEnvio} from './webhook.mjs'

const tipos=['cliente','barbeiro','resumo','alteracao']
const nomeValido=s=>typeof s==='string'&&/^[a-z0-9_]{1,100}$/.test(s)
export function modelosDoAmbiente(env){
 if(env.WV_WHATSAPP_ATIVO!=='sim'||env.WV_AVISOS_ATIVOS!=='sim')throw Error('Avisos desativados.')
 const modelos=Object.fromEntries(tipos.map(t=>[t,env['WV_MODELO_'+t.toUpperCase()]]))
 if(!Object.values(modelos).every(nomeValido))throw Error('Configure os modelos aprovados pela Meta.')
 return modelos
}

export function montarModelo({type,phone,date,time,count,change},modelos){
 if(!tipos.includes(type)||!nomeValido(modelos[type])||!/^55[1-9]{2}\d{8,9}$/.test(phone)||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||
    new Date(date).toISOString().slice(0,10)!==date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
  throw Error('Aviso inválido.')
 const dia=date.split('-').reverse().join('/')
 const valores=[dia,time]
 if(type==='resumo'){
  if(!Number.isSafeInteger(count)||count<1)throw Error('Resumo inválido.')
  valores.splice(1,0,String(count))
 }
 if(type==='alteracao'){
  if(!['nova','cancelada','remarcada'].includes(change))throw Error('Alteração inválida.')
  valores.unshift(change)
 }
 return {type:'template',template:{name:modelos[type],language:{code:'pt_BR'},
   components:[{type:'body',parameters:valores.map(text=>({type:'text',text}))}]}}
}

// Uma tentativa por aviso, mesmo que a confirmação da Meta se perca.
// Se houver erro, encerrar o ciclo em vez de consumir a cota com falhas seguidas.
export function criarProcessador({modelos,enviar,proximo=proximoAviso,registrar=registrarResultado}){
 let ocupado=false
 return async function processar(){
  if(ocupado)return 0
  ocupado=true
  try{
   let quantidade=0
   while(quantidade<10){
    const aviso=await proximo()
    if(!aviso)break
    if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(aviso.id))throw Error('Identificador inválido.')
    try{
     if(!Number.isSafeInteger(aviso.custoCentavos)||aviso.custoCentavos<1||aviso.custoCentavos>5000)throw Error("Reserva de custo ausente.")
     await enviar(aviso.phone,{...montarModelo(aviso,modelos),biz_opaque_callback_data:'wv:'+aviso.id})
    }catch{
     await registrar(aviso.id,false)
     throw Error('Envio sem confirmação.')
    }
    if(await registrar(aviso.id,true)!==true)throw Error('O banco não confirmou o registro.')
    quantidade++
   }
   return quantidade
  }finally{ocupado=false}
 }
}

if(import.meta.main){
 const env=process.env
 const modelos=modelosDoAmbiente(env)
 const enviar=criarEnvio({phoneId:env.WV_META_PHONE_ID,version:env.WV_META_GRAPH_VERSION,
   token:env.WV_META_TOKEN,modelosPermitidos:Object.values(modelos)})
 const processar=criarProcessador({modelos,enviar})
 for(;;){
  try{
   const n=await processar()
   if(n)console.log('Avisos aceitos pela Meta neste ciclo',n)
   await aguardar(30000)
  }catch{
   console.error('Ciclo interrompido. Confira as permissões, os modelos e os resultados antes de reiniciar.')
   process.exitCode=1
   break
  }
 }
}
