import {respostaConfirmada} from './assistente.mjs'

// O banco reserva cada tentativa antes da chamada externa. Não repetir envios incertos.
export function criarFila({banco,enviar}){
 let ativo=false,acordar=false
 return async function processar(){
  if(ativo){acordar=true;return}
  ativo=true
  try{
   for(let i=0;i<10;i++){
    acordar=false
    const item=await banco()
    if(!item){
     if(acordar)continue
     return
    }
    await enviar(item.telefone,respostaConfirmada(item))
    if(await banco(item.chave)!==true)throw Error('Aceite não registrado.')
   }
  }finally{ativo=false}
 }
}
