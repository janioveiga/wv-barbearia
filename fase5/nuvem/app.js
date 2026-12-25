const el=id=>document.getElementById(id)
const login=el('login'),sair=el('sair'),aviso=el('aviso')
const cliente=location.pathname==='/cliente'
const rota=cliente?'/cliente':'/'
const titulo=cliente?'Minhas reservas':'Acesso da equipe'
const principal=document.querySelector('main')
let config,token,perfil,desmontar
if(cliente){
 document.title='WV Barbearia · Reservas'
 el('titulo').textContent=titulo
 principal.querySelector('p').textContent='Cliente · Ambiente de teste'
 const css=document.createElement('link')
 css.rel='stylesheet'
 css.href='/cliente.css'
 document.head.append(css)
}
function fecharCliente(){
 desmontar?.()
 desmontar=null
 el('cliente')?.remove()
 principal.hidden=false
}
function limpar(){
 token=perfil=null
 fecharCliente()
 nova.reset()
 nova.hidden=true
 primeiro.hidden=false
 ocultarSenhas()
 canal?.close()
 el('painel')?.remove()
 sair.hidden=true
 login.hidden=false
 login.reset()
 el('titulo').textContent=titulo
}
async function enviar(path,body,method='POST'){
 config??=await (await fetch('/config')).json()
 const r=await fetch(config.url+path,{method,redirect:'error',credentials:'omit',cache:'no-store',
  signal:AbortSignal.timeout(12000),headers:{apikey:config.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:JSON.stringify(body)})
 if(!r.ok){
  const {code}=await r.json().catch(()=>({}))
  const status=['23505','23P01','40001','P0002'].includes(code)?409:code==='42501'?403:['23503','23514'].includes(code)?422:r.status
  throw Object.assign(Error(),{status})
 }
 return r.status===204?null:r.json()
}
async function identificar(){
 if(cliente){
  const catalogo=await enviar('/rest/v1/rpc/wv_autoatendimento',{acao:'catalogo',dados:{}})
  if(!Array.isArray(catalogo?.services)||!Array.isArray(catalogo?.professionals))throw Error()
  perfil={catalogo}
 }else{
  perfil=await enviar('/rest/v1/rpc/wv_meu_perfil',{})
  if(!perfil?.profissional)throw Error()
 }
}
async function abrirReservas(){
 const {abrirCliente}=await import('./cliente.js')
 const area=document.createElement('section')
 area.id='cliente'
 area.setAttribute('aria-label','Reservas')
 document.body.append(area)
 const sessao=token
 const ativa=()=>area.isConnected&&token===sessao
 const expirarSessao=()=>{
  if(!ativa())return
  limpar()
  aviso.textContent='Sua sessão expirou. Entre novamente.'
  login.elements.email.focus()
 }
 const rpc=async(acao,dados={})=>{
  if(!ativa())throw Object.assign(Error(),{status:401})
  if(acao==='catalogo'&&perfil.catalogo){
   const inicial=perfil.catalogo
   delete perfil.catalogo
   return inicial
  }
  try{
   const resposta=await enviar('/rest/v1/rpc/wv_autoatendimento',{acao,dados})
   if(!ativa())throw Object.assign(Error(),{status:401})
   return resposta
  }catch(e){
   if(e.status===401||e.status===403)expirarSessao()
   throw e
  }
 }
 desmontar=abrirCliente(rpc,expirarSessao)
 principal.hidden=true
 sair.hidden=false
}
function turno(dados){
 const {unidade,profissional}=perfil
 return enviar('/rest/v1/rpc/'+(dados?'wv_salvar_turno':'wv_turno'),{unidade,profissional,dados})
}
// A sessão fica na página de acesso. O painel recebe apenas dados da equipe.
let canal
const operacoes={
 estado:['ler','loja','despesas','meta'],clientes:['ler','criar'],
 servicos:['ler','criar','editar'],agenda:['ler','criar','alterar'],
 pausas:['ler','bloquear','desbloquear'],turno:['ler','salvar']
}
function abrirPainel(){
 primeiro.hidden=login.hidden=true
 const painel=document.createElement('iframe')
 painel.id='painel'
 painel.title='Painel da equipe'
 painel.sandbox='allow-scripts allow-modals allow-forms'
 painel.src='/painel#'+crypto.randomUUID()
 document.body.append(painel)
}
addEventListener('message',evento=>{
 const painel=el('painel')
 if(!token||!perfil||!painel||evento.source!==painel.contentWindow||
    evento.data!==new URL(painel.src).hash||!evento.ports[0])return
 canal?.close()
 const porta=evento.ports[0]
 canal=porta
 const sessao=token
 let tema
 try{tema=localStorage.getItem('wv.theme')}catch{}
 porta.postMessage({dono:perfil.dono,nome:perfil.nome,tema})
 canal.onmessage=async({data})=>{
  if(token!==sessao||!token||!painel.isConnected)return
  const {id,recurso,acao,dados}=data
  if(recurso==='tema'&&['dark','light'].includes(dados)){
   try{localStorage.setItem('wv.theme',dados)}catch{}
   return
  }
  if(recurso==='sair'){sair.click();return}
  if(!Object.hasOwn(operacoes,recurso)||!operacoes[recurso].includes(acao))return
  const responder=(status,resultado)=>porta.postMessage({id,status,resultado})
  try{
   const resultado=recurso==='turno'?await turno(acao==='ler'?undefined:dados):
    await enviar('/rest/v1/rpc/wv_'+recurso,{acao,dados})
   responder(200,resultado)
  }catch(e){
   if(e.status===401&&token===sessao){
    limpar()
    aviso.textContent='Sua sessão expirou. Entre novamente.'
    return
   }
   responder(e.status||503)
  }
 }
})
async function executar(acao){
 const botoes=document.querySelectorAll('button')
 if(sair.disabled)return
 botoes.forEach(b=>b.disabled=true)
 aviso.textContent='Aguarde…'
 try{await acao()}
 catch{
  if(cliente&&!login.hidden){
   await encerrar()
   aviso.textContent='Confira o e-mail, a senha e a conexão. Se o problema continuar, peça à barbearia para conferir seu cadastro.'
   login.elements.email.focus()
  }
  else if(login.hidden)aviso.textContent='Não foi possível confirmar a alteração. Confira os horários e entre novamente para consultar o registro.'
  else{limpar();aviso.textContent='Entre novamente com uma conta da equipe. Confira os dados e a conexão.'}
 }finally{botoes.forEach(b=>b.disabled=false)}
}
login.onsubmit=e=>{
 e.preventDefault()
 executar(async()=>{
  const dados=Object.fromEntries(new FormData(login))
  login.elements.password.value=''
  token=(await enviar('/auth/v1/token?grant_type=password',dados)).access_token
  if(!token)throw Error()
  await identificar()
  if(cliente)await abrirReservas()
  else abrirPainel()
  aviso.textContent=''
 })
}
sair.onclick=()=>executar(async()=>{
 // A requisição captura o token antes de apagar os dados visíveis.
 const saida=enviar('/auth/v1/logout?scope=local',{})
 limpar()
 try{await saida;aviso.textContent='Você saiu.'}
 catch{aviso.textContent='Sessão apagada neste navegador. Não foi possível confirmar a saída no servidor.'}
})

// Somente o verificador temporário e um resumo do e-mail atravessam abas.
const chave=cliente?'wv.cliente.acesso':'wv.primeiro.acesso',prazo=15*60*1000
function ocultarSenhas(){
 for(const id of ['senha1','senha2'])el(id).type=el('visivel').checked?'text':'password'
}
el('visivel').onchange=ocultarSenhas
const base64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
const resumo=async valor=>base64url(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(valor)))
function expirar(){
 const pedido=JSON.parse(localStorage.getItem(chave)||'null')
 if(!pedido)return
 if(Date.now()>=pedido.fim)localStorage.removeItem(chave)
 else setTimeout(expirar,pedido.fim-Date.now()+10)
}
primeiro.onclick=()=>{
 const campo=login.elements.email
 if(!campo.reportValidity())return
 login.elements.password.value=''
 executar(async()=>{
  const email=campo.value.trim().toLowerCase()
  const verificador=base64url(crypto.getRandomValues(new Uint8Array(48)))
  try{
   const pedido={verificador,conta:await resumo(email),fim:Date.now()+prazo}
   localStorage.setItem(chave,JSON.stringify(pedido))
   expirar()
   await enviar('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+rota),
    {email,code_challenge:await resumo(verificador),code_challenge_method:'s256'})
   aviso.textContent='Confira seu e-mail. Se o endereço estiver cadastrado, abra o link mais recente em até 15 minutos neste navegador. Mantenha o servidor aberto.'
  }catch{
   aviso.textContent='Não foi possível confirmar o envio. Confira a conexão e aguarde alguns minutos antes de tentar de novo.'
  }
 })
}
async function encerrar(){
 let ok=true
 try{if(token)await enviar('/auth/v1/logout?scope=local',{})}catch{ok=false}
 limpar()
 return ok
}
async function retorno(code){
 primeiro.hidden=login.hidden=true
 try{
  const pedido=JSON.parse(localStorage.getItem(chave)||'null')
  if(!code||!pedido||Date.now()>=pedido.fim)throw Error()
  localStorage.removeItem(chave)
  const r=await enviar('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:pedido.verificador})
  token=r.access_token
  if(!token||!r.user?.email||await resumo(r.user.email.toLowerCase())!==pedido.conta)throw Error()
  await identificar()
  el('titulo').textContent='Defina sua senha'
  aviso.textContent=''
  nova.hidden=false
  el('senha1').focus()
 }catch{
  await encerrar()
  aviso.textContent='Não foi possível validar o acesso. Solicite outro link e abra no mesmo navegador.'
 }
}
nova.onsubmit=e=>{
 e.preventDefault()
 if(!token||!(cliente?perfil?.catalogo:perfil?.profissional))return
 if(el('senha1').value!==el('senha2').value){
  aviso.textContent='As senhas estão diferentes. Confira o segundo campo.'
  el('senha2').focus()
  return
 }
 executar(async()=>{
  try{
   const senha=el('senha1').value
   nova.reset()
   ocultarSenhas()
   const usuario=await enviar('/auth/v1/user',{password:senha},'PUT')
   if(!usuario?.id)throw Error()
  }catch{
   await encerrar()
   aviso.textContent='Não foi possível confirmar a alteração. Tente entrar ou solicite outro link.'
   return
  }
  aviso.textContent=await encerrar()?'Senha salva. Entre com seu e-mail e a nova senha.':'Senha salva. A saída no servidor não foi confirmada. Entre novamente.'
  login.elements.email.focus()
 })
}
try{expirar()}catch{}
if(location.search||location.hash){
 const code=new URLSearchParams(location.search).get('code')
 history.replaceState(null,'',rota)
 executar(()=>retorno(code))
}
