// Exclusivo do processo servidor, nunca importar no painel do navegador.
export async function consultar(telefone,acao,dados={}){
 if(!/^55[1-9]{2}[0-9]{8,9}$/.test(telefone)||!['agenda','cadastrar','metricas','oferecer','confirmar_fila','confirmar','cancelar'].includes(acao))return null
 return rpc('wv_whatsapp',{telefone,acao,dados})
}
export async function confirmarVinculo(telefone,codigo){
 if(!/^55[1-9]{2}[0-9]{8,9}$/.test(telefone)||typeof codigo!=='string'||!/^\d{8}$/.test(codigo))return false
 return await rpc('wv_confirmar_whatsapp',{telefone,codigo})===true
}
export const proximoAviso=()=>rpc('wv_proximo_aviso',{})
export const registrarEntrega=(id,estado)=>rpc('wv_entrega_aviso',{id,estado})
export const registrarResultado=(id,ok)=>rpc('wv_resultado_aviso',{id,ok})
async function rpc(nome,corpo){
 const {SUPABASE_URL:url,WV_SUPABASE_SECRET_KEY:key}=process.env
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||!/^sb_secret_[\w-]+$/.test(key))throw Error('Configure o acesso privado ao banco.')
 const resposta=await fetch(url+'/rest/v1/rpc/'+nome,{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
  headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(corpo)})
 if(!resposta.ok)throw Error('Não foi possível consultar o banco.')
 const texto=await resposta.text()
 return texto?JSON.parse(texto):null
}

export const respostaFila=(chave=null)=>rpc('wv_respostas',{chave})
