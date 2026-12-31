import {criarFila} from './respostas.mjs'
import {criarAssistente} from './assistente.mjs'
import {criarEnvio,criarServidor} from './webhook.mjs'

const env=process.env
if(env.WV_WHATSAPP_ATIVO!=='sim')throw Error('Integração desligada. A ativação exige autorização do responsável.')
const port=Number(env.WV_WHATSAPP_PORTA||4184)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Porta inválida.')
const {consultar,confirmarVinculo,registrarEntrega,respostaFila}=await import('./banco.mjs')
const phoneId=env.WV_META_PHONE_ID
const enviar=criarEnvio({phoneId,version:env.WV_META_GRAPH_VERSION,token:env.WV_META_TOKEN})
const processar=criarFila({banco:respostaFila,enviar})
const avisarFila=env.WV_FILA_RESPOSTAS==='sim'?()=>{
 processar().catch(()=>console.error('Confira a fila de respostas e a agenda antes de repetir o pedido.'))
}:undefined
const servidor=criarServidor({
 phoneId,wabaId:env.WV_META_WABA_ID,appSecret:env.WV_META_APP_SECRET,verifyToken:env.WV_META_VERIFY_TOKEN,
 entrega:env.WV_RECIBOS_WHATSAPP==='sim'?registrarEntrega:undefined,
 responder:criarAssistente({consultar,persistir:true,avisarFila,confirmarVinculo:env.WV_VINCULO_WHATSAPP==='sim'?confirmarVinculo:undefined}),enviar
})
servidor.listen(port,'127.0.0.1',()=>{
 console.log('Assistente da equipe aguardando eventos locais.')
 if(avisarFila){
  avisarFila()
  const timer=setInterval(avisarFila,60000)
  servidor.once('close',()=>clearInterval(timer))
 }
})
