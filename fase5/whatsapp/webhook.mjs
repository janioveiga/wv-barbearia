import {createServer} from 'node:http'
import {createHmac,timingSafeEqual} from 'node:crypto'

const numero=de=>typeof de==='string'&&/^55[1-9]{2}\d{8,9}$/.test(de)
const iguais=(a,b)=>a.length===b.length&&timingSafeEqual(a,b)
const idMeta=s=>typeof s==='string'&&/^\d{1,40}$/.test(s)
const maxBytes=1024*1024

// O destino vem da configuração do servidor. Não aceita URLs vindas da conversa.
export function criarEnvio({phoneId,version,token,fetcher=fetch,modelosPermitidos=[]}){
 if(!idMeta(phoneId)||!/^v\d{1,3}\.\d$/.test(version)||!token)throw Error('Configuração de envio incompleta.')
 return async(de,resposta)=>{
  const modelo=resposta.type==='template'&&modelosPermitidos.includes(resposta.template?.name)
  if(!numero(de)||(!modelo&&!['text','interactive'].includes(resposta.type)))throw Error('Resposta inválida.')
  const r=await fetcher('https://graph.facebook.com/'+version+'/'+phoneId+'/messages',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify({...resposta,messaging_product:'whatsapp',recipient_type:'individual',to:de})
  })
  if(!r.ok||!(await r.json()).messages?.[0]?.id)throw Error('Entrega não confirmada pela Meta.')
 }
}

function* recebidas(evento,wabaId,phoneId,agora){
 if(evento?.object!=='whatsapp_business_account'||!Array.isArray(evento.entry))return
 for(const entrada of evento.entry){
  if(entrada?.id!==wabaId||!Array.isArray(entrada.changes))continue
  for(const c of entrada.changes){
   const v=c?.value
   if(c?.field!=='messages'||v?.messaging_product!=='whatsapp'||v.metadata?.phone_number_id!==phoneId||!Array.isArray(v.messages))continue
   for(const m of v.messages){
    if(!numero(m?.from)||typeof m.id!=='string'||!/^wamid\.[\w=+/.-]{1,240}$/.test(m.id))continue
    if(!/^\d{10}$/.test(m.timestamp)||Math.abs(agora()-Number(m.timestamp)*1000)>300000)continue
    if(m.type==='text'&&typeof m.text?.body==='string'&&m.text.body.length<=256)yield m
    if(m.type==='interactive'&&m.interactive?.type==='button_reply'&&typeof m.interactive.button_reply?.id==='string')yield m
   }
  }
 }
}
export function criarServidor({appSecret,verifyToken,wabaId,phoneId,agora=Date.now,responder,enviar}){
 if(!appSecret||!verifyToken||!idMeta(wabaId)||!idMeta(phoneId)||typeof responder!=='function'||typeof enviar!=='function')throw Error('Configuração incompleta.')
 const recentes=new Map()
 // Limite em memória para o piloto com uma instância. O banco verifica a versão novamente.
 async function tratar(m){
  const agoraMs=agora()
  for(const [chave,r] of recentes)if(r.ate<=agoraMs)recentes.delete(chave)
  if(recentes.has(m.id))return recentes.get(m.id).operacao
  if(recentes.size>=5000)throw Error('Fila cheia')
  const operacao=(async()=>{
   const resposta=await responder(m)
   if(resposta)await enviar(m.from,resposta)
  })()
  recentes.set(m.id,{ate:agoraMs+610000,operacao})
  try{await operacao}catch(e){recentes.delete(m.id);throw e}
 }
 return createServer({requestTimeout:12000,headersTimeout:5000},async(req,res)=>{
  function fim(status,body=''){
   res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'})
   res.end(body)
  }
  try{
   const {pathname,searchParams:q}=new URL(req.url,'http://localhost')
   if(pathname!=='/webhook')return fim(404)
   if(req.method==='GET'){
    const desafio=q.get('hub.challenge')
    if(q.get('hub.mode')!=='subscribe'||!/^\d{1,64}$/.test(desafio)||
      !iguais(Buffer.from(q.get('hub.verify_token')||''),Buffer.from(verifyToken)))return fim(403)
    return fim(200,desafio)
   }
   if(req.method!=='POST')return fim(405)
   const assinatura=req.headers['x-hub-signature-256']
   if(!/^sha256=[a-f0-9]{64}$/.test(assinatura))return fim(403)
   if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return fim(415)
   let tamanho=0
   const partes=[]
   for await(const bloco of req){
    tamanho+=bloco.length
    if(tamanho>maxBytes)return fim(413)
    partes.push(bloco)
   }
   const raw=Buffer.concat(partes)
   const esperado=createHmac('sha256',appSecret).update(raw).digest()
   if(!iguais(esperado,Buffer.from(assinatura.slice(7),'hex')))return fim(403)
   let evento
   try{evento=JSON.parse(raw.toString('utf8'))}catch{return fim(400)}
   for(const m of recebidas(evento,wabaId,phoneId,agora))await tratar(m)
   fim(200)
  }catch{fim(503)}
 })
}
