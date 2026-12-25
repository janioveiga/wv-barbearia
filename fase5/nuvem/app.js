const el=id=>document.getElementById(id)
const login=el('login'),form=el('turno'),sair=el('sair'),aviso=el('aviso')
const campos=['start','end','prep','step','lead','cancel']
let config,token,perfil
function limpar(){
 token=perfil=null
 form.reset()
 form.hidden=sair.hidden=true
 login.hidden=false
 login.reset()
 el('titulo').textContent='Acesso da equipe'
}
async function enviar(path,body){
 config??=await (await fetch('/config')).json()
 const r=await fetch(config.url+path,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',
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
 login.hidden=true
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
