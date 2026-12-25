const el=id=>document.getElementById(id)
const login=el('login'),form=el('turno'),sair=el('sair'),aviso=el('aviso')
const campos=['start','end','prep','step','lead','cancel']
const nova=el('nova'),primeiro=el('primeiro')
let config,token,perfil
function limpar(){
 token=perfil=null
 nova.reset()
 nova.hidden=true
 primeiro.hidden=false
 ocultarSenhas()
 form.reset()
 form.hidden=sair.hidden=true
 login.hidden=false
 login.reset()
 el('titulo').textContent='Acesso da equipe'
}
async function enviar(path,body,method='POST'){
 config??=await (await fetch('/config')).json()
 const r=await fetch(config.url+path,{method,redirect:'error',credentials:'omit',cache:'no-store',
  signal:AbortSignal.timeout(12000),headers:{apikey:config.key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},
  body:JSON.stringify(body)})
 if(r.status===401||r.status===403){limpar();throw Error()}
 if(!r.ok)throw Error()
 return r.status===204?null:r.json()
}
function turno(dados){
 const {unidade,profissional}=perfil
 return enviar('/rest/v1/rpc/'+(dados?'wv_salvar_turno':'wv_turno'),{unidade,profissional,dados})
}
function mostrar(t){
 if(!campos.every(k=>Number.isInteger(t?.[k])))throw Error()
 for(const k of campos)form.elements[k].value=['start','end'].includes(k)?
  [Math.floor(t[k]/60),t[k]%60].map(n=>String(n).padStart(2,'0')).join(':'):t[k]
 el('gerais').disabled=!perfil.dono
 el('titulo').textContent='Turno de '+perfil.nome
 primeiro.hidden=login.hidden=true
 form.hidden=sair.hidden=false
}
async function executar(acao){
 const botoes=document.querySelectorAll('button')
 if(sair.disabled)return
 botoes.forEach(b=>b.disabled=true)
 aviso.textContent='Aguarde…'
 try{await acao()}
 catch{
  if(login.hidden)aviso.textContent='Não foi possível confirmar a alteração. Confira os horários e entre novamente para consultar o registro.'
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
  perfil=await enviar('/rest/v1/rpc/wv_meu_perfil',{})
  if(!perfil?.profissional)throw Error()
  mostrar(await turno())
  aviso.textContent=''
 })
}
form.onsubmit=e=>{
 e.preventDefault()
 executar(async()=>{
  const valores=campos.map(k=>{
   const v=form.elements[k].value
   return [k,v.includes(':')?Number(v.slice(0,2))*60+Number(v.slice(3)):Number(v)]
  })
  const dados=Object.fromEntries(valores)
  if(dados.end-dados.start<60+dados.prep){aviso.textContent='Reserve tempo para o serviço mais longo e o preparo.';return}
  mostrar(await turno(dados))
  aviso.textContent='Horários salvos.'
 })
}
sair.onclick=()=>executar(async()=>{
 try{await enviar('/auth/v1/logout?scope=local',{});aviso.textContent='Você saiu.'}
 catch{aviso.textContent='Sessão apagada neste navegador. Não foi possível confirmar a saída no servidor.'}
 finally{limpar()}
})

// Somente o verificador temporário e um resumo do e-mail atravessam abas.
const chave='wv.primeiro.acesso',prazo=15*60*1000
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
   await enviar('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+'/'),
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
  perfil=await enviar('/rest/v1/rpc/wv_meu_perfil',{})
  if(!perfil?.profissional)throw Error()
  el('titulo').textContent='Defina sua senha'
  aviso.textContent=''
  nova.hidden=false
  el('senha1').focus()
 }catch{
  await encerrar()
  aviso.textContent='Não foi possível validar o acesso da equipe. Solicite outro link e abra no mesmo navegador.'
 }
}
nova.onsubmit=e=>{
 e.preventDefault()
 if(!token||!perfil?.profissional)return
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
 history.replaceState(null,'','/')
 executar(()=>retorno(code))
}
