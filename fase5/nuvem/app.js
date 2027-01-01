const el=id=>document.getElementById(id)
const login=el('login'),sair=el('sair'),aviso=el('aviso')
const cliente=location.pathname==='/cliente'
const rota=cliente?'/cliente':'/'
const titulo=cliente?'Minhas reservas':'Acesso da equipe'
const principal=document.querySelector('main')
let config,token,perfil,desmontar,convitePendente,limiteRevisao
const criarConta=el('criar-conta')
let limparCadastro=()=>{},continuarCadastro
const usarConvite=el('usar-convite'),codigoConvite=el('codigo-convite')
function mostrarCodigo(ativo){
 usarConvite.setAttribute('aria-expanded',String(ativo))
 usarConvite.textContent=ativo?'Entrar sem convite':'Tenho um convite'
 el('campo-convite').hidden=codigoConvite.disabled=!ativo
 codigoConvite.value=''
 login.querySelector('button').textContent=ativo?'Revisar convite':'Entrar'
 if(criarConta)criarConta.hidden=ativo
 primeiro.hidden=ativo
}
usarConvite.onclick=()=>{
 mostrarCodigo(codigoConvite.disabled)
 aviso.textContent=''
 if(!codigoConvite.disabled)codigoConvite.focus()
}
function limparConvite(){
 clearTimeout(limiteRevisao)
 convitePendente=null
 el('vinculo').hidden=true
 el('conta-convite').textContent=''
 usarConvite.hidden=!cliente
 mostrarCodigo(false)
}
function revisarConvite(codigo,email){
 limparCadastro()
 convitePendente=codigo
 limiteRevisao=setTimeout(()=>{
  if(!convitePendente)return
  executar(async()=>{
   await encerrar()
   aviso.textContent='A revisão do convite expirou. Peça um novo código à barbearia.'
   login.elements.email.focus()
  })
 },15*60*1000)
 login.reset()
 primeiro.hidden=login.hidden=usarConvite.hidden=true
 el('titulo').textContent='Confirmar vínculo'
 el('conta-convite').textContent=email
 el('vinculo').hidden=false
 aviso.textContent=''
}
el('cancelar-vinculo').onclick=()=>sair.click()
el('confirmar-vinculo').onclick=()=>executar(async()=>{
 if(!cliente||!token||!convitePendente)return
 clearTimeout(limiteRevisao)
 const codigo=convitePendente
 convitePendente=null
 let aceito=false
 try{
  const resultado=await enviar('/rest/v1/rpc/wv_aceitar_convite',{codigo})
  if(resultado?.linked!==true)throw Error()
  aceito=true
  await identificar()
  limparConvite()
  await abrirReservas()
  aviso.textContent=''
 }catch(e){
  await encerrar()
  aviso.textContent=aceito?'Cadastro vinculado. Entre novamente para ver as reservas.':
   e.status===403?'Não foi possível vincular. Confira o e-mail confirmado e peça um novo código à barbearia.':
   'Não recebemos a confirmação. Tente entrar sem convite antes de pedir outro código.'
  login.elements.email.focus()
 }
})
if(cliente){
 usarConvite.hidden=false
 if(criarConta)el('primeiro').textContent='Esqueci minha senha'
 document.title='WV Barbearia · Reservas'
 el('titulo').textContent=titulo
 principal.querySelector('p').textContent='Cliente · Ambiente de teste'
 const css=document.createElement('link')
 css.rel='stylesheet'
 css.href='/cliente.css'
 document.head.append(css)
}
const consultarVagas=el('consultar-vagas')
let escolhaPendente=null,limparDados
if(consultarVagas)consultarVagas.onclick=async()=>{
 if(token||principal.hidden||login.hidden)return
 consultarVagas.disabled=true
 try{
  const {abrirCliente}=await import('./cliente.js')
  if(token||principal.hidden||login.hidden||sair.disabled)return
  login.elements.password.value=''
  const area=document.createElement('section')
  area.id='cliente'
  document.body.append(area)
  principal.hidden=true
  const entrar=dados=>{
   if(!area.isConnected)return
   escolhaPendente=dados
   fecharCliente()
   aviso.textContent=dados?'Entre ou crie sua conta. Vamos conferir o horário novamente antes de confirmar.':''
   login.elements.email.focus()
  }
  desmontar=abrirCliente((acao,dados)=>enviar('/rest/v1/rpc/wv_vagas_publicas',{acao,dados}),
   ()=>{entrar(null);aviso.textContent='A consulta de horários está indisponível.'},{visitante:entrar})
 }catch{fecharCliente();aviso.textContent='Não foi possível abrir a agenda.'}
 finally{consultarVagas.disabled=false}
}
function fecharCliente(){
 limparDados?.()
 limparDados=null
 el('area-dados')?.remove()
 desmontar?.()
 desmontar=null
 el('cliente')?.remove()
 principal.hidden=false
}
let conviteEquipe,temporizadorEquipe
function ocultarConviteEquipe(){
 conviteEquipe=null
 el('convite-equipe').hidden=true
 el('loja-equipe').textContent=el('nome-equipe').textContent=''
}
function limpar(){
 limparMfa()
 clearInterval(temporizadorEquipe)
 ocultarConviteEquipe()
 token=perfil=null
 limparCadastro()
 limparConvite()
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
  const falha=await r.json().catch(()=>({}))
  const code=falha?.error_code||falha?.code
  const status=['23505','23P01','40001','P0002'].includes(code)?409:code==='42501'?403:['23503','23514','22023'].includes(code)?422:r.status
  throw Object.assign(Error(),{status,code})
 }
 return r.status===204?null:r.json()
}
async function mostrarConviteEquipe(){
 const convite=await enviar('/rest/v1/rpc/wv_convite_equipe',{acao:'ler'})
 if(!convite?.id||!convite.shop||!convite.name)throw Error()
 conviteEquipe=convite.id
 login.reset()
 login.hidden=primeiro.hidden=true
 el('titulo').textContent='Convite para a equipe'
 el('loja-equipe').textContent=convite.shop
 el('nome-equipe').textContent='Seu nome na agenda será '+convite.name+'.'
 el('convite-equipe').hidden=false
 sair.hidden=false
 aviso.textContent=''
}
function decidirConviteEquipe(acao){
 if(!token||cliente||!conviteEquipe||!config?.equipe)return
 executar(async()=>{
  const convite=conviteEquipe
  try{
   const resposta=await enviar('/rest/v1/rpc/wv_convite_equipe',{acao,convite})
   if(acao==='recusar'){
    await encerrar()
    aviso.textContent='Convite recusado.'
    return
   }
   if(resposta?.accepted!==true)throw Error()
   await identificar()
   ocultarConviteEquipe()
   sair.hidden=true
   abrirPainel()
   aviso.textContent=''
  }catch{
   await encerrar()
   aviso.textContent='Não conseguimos confirmar a alteração. Entre de novo ou peça ao dono para conferir o convite.'
  }
 })
}
el('aceitar-equipe').onclick=()=>decidirConviteEquipe('aceitar')
el('recusar-equipe').onclick=()=>decidirConviteEquipe('recusar')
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
 let sessao=token
 const ativa=()=>area.isConnected&&token===sessao
 const expirarSessao=()=>{
  if(!ativa())return
  limpar()
  aviso.textContent='Sua sessão expirou. Entre novamente.'
  login.elements.email.focus()
 }
 const rpc=async(acao,dados={},recurso='autoatendimento')=>{
  const lembrete=recurso==='lembretes'
  if(recurso!=='autoatendimento'&&(!lembrete||config.avisos!==true||!['ler','salvar'].includes(acao)))throw Error('Recurso indisponível')
  if(!ativa())throw Object.assign(Error(),{status:401})
  if(acao==='catalogo'&&perfil.catalogo){
   const inicial=perfil.catalogo
   delete perfil.catalogo
   return inicial
  }
  try{
   const resposta=await enviar(lembrete?'/rest/v1/rpc/wv_lembretes':'/rest/v1/rpc/wv_autoatendimento',{acao,dados})
   if(!ativa())throw Object.assign(Error(),{status:401})
   return resposta
  }catch(e){
   if(e.status===401||e.status===403)expirarSessao()
   throw e
  }
 }
 if(config.acesso){
  const {meusDados}=await import('./meus-dados.js')
  if(!ativa())return
  const bloco=document.createElement('div')
  bloco.id='area-dados'
  area.before(bloco)
  const vigente=async(...args)=>{
   if(!ativa())throw Error()
   const resultado=await enviar(...args)
   if(!ativa())throw Error()
   return resultado
  }
  async function reautenticar(senha){
   const usuario=await vigente('/auth/v1/user',undefined,'GET')
   if(!usuario?.email||!usuario.id)throw Error()
   const nova=await vigente('/auth/v1/token?grant_type=password',{email:usuario.email,password:senha})
   if(!nova?.access_token||nova.user?.id!==usuario.id||!ativa())throw Object.assign(Error(),{status:400})
   // A saída local captura o token anterior antes da troca de sessão.
   const anterior=enviar('/auth/v1/logout?scope=local',{}).catch(()=>{})
   token=sessao=nova.access_token
   await anterior
   if(!ativa())throw Error()
  }
  limparDados=meusDados({area:bloco,enviar:vigente,reautenticar,sair:async mensagem=>{
   if(!ativa())return
   await encerrar()
   aviso.textContent=mensagem
  }})
 }
 desmontar=abrirCliente(rpc,expirarSessao,{avisosAtivos:config.avisos===true,retomar:escolhaPendente})
 escolhaPendente=null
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
 meuWhatsApp:['ler','iniciar','cancelar','revogar'],
 profissionais:['ler','criar','renomear','resumo','revogar'],convite:['criar'],estado:['ler','loja','despesas','meta'],clientes:['ler','criar','corrigir'],
 servicos:['ler','criar','editar'],agenda:['ler','criar','alterar'],
 feedback:['ler','salvar','restaurar','exportar'],avisos:['ler','salvar','orcamento','definir_orcamento'],historico:['ler'],pausas:['ler','bloquear','desbloquear'],turno:['ler','salvar']
}
// O banco verifica toda operação. A releitura retira da tela dados que já tinham sido carregados.
let verificandoAcesso=false
async function conferirAcesso(){
 const painel=el('painel')
 if(verificandoAcesso||cliente||!painel||!token||!perfil||sair.disabled)return
 const sessao=token
 verificandoAcesso=true
 try{
  const novo=await enviar('/rest/v1/rpc/wv_meu_perfil',{})
  if(token!==sessao||!painel.isConnected)return
  if(novo?.profissional!==perfil.profissional||novo.unidade!==perfil.unidade||novo.dono!==perfil.dono)throw Error()
 }catch{
  if(token!==sessao||!painel.isConnected)return
  limpar()
  aviso.textContent='Não foi possível confirmar seu acesso à equipe. Entre novamente.'
 }finally{verificandoAcesso=false}
}
addEventListener('focus',conferirAcesso)
addEventListener('online',conferirAcesso)
addEventListener('pageshow',e=>{if(e.persisted)conferirAcesso()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)conferirAcesso()})
function feedbackAtivo(){
 return config.feedback===true&&config.mfa===true&&config.equipe===true&&perfil.dono===true
}
function feedbackValido(acao,dados){
 if(!dados||Object.getPrototypeOf(dados)!==Object.prototype)return false
 const campos=(...nomes)=>Object.keys(dados).length===nomes.length&&nomes.every(n=>Object.hasOwn(dados,n))
 if(acao==='ler')return campos()
 if(acao==='exportar'){
  if(typeof dados.individual!=='boolean'||typeof dados.identificado!=='boolean')return false
  if(!dados.individual)return campos('individual','identificado')
  return campos('individual','identificado','cliente')&&typeof dados.cliente==='string'&&
   /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(dados.cliente)
 }
 if(!Number.isSafeInteger(dados.revisao)||dados.revisao<0||dados.revisao>2147483647)return false
 if(acao==='restaurar')return campos('revisao')
 const textos=dados.feedbacks
 return acao==='salvar'&&campos('revisao','feedbacks')&&Array.isArray(textos)&&textos.length>=1&&textos.length<=10&&
  [...textos].every(t=>typeof t==='string'&&t.trim()&&t.length<=600&&!t.includes('\0'))
}
function abrirPainel(){
 temporizadorEquipe=setInterval(()=>{if(!document.hidden)conferirAcesso()},60000)
 primeiro.hidden=login.hidden=true
 const painel=document.createElement('iframe')
 painel.id='painel'
 painel.title='Painel da equipe'
 painel.sandbox='allow-scripts allow-modals allow-forms'+(feedbackAtivo()?' allow-downloads':'')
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
 let proximaAgenda,tema
 try{tema=localStorage.getItem('wv.theme')}catch{}
 const convites=config.convites===true&&perfil.dono===true
 const equipe=config.equipe===true&&perfil.dono===true
 const vinculoWhatsApp=config.vinculoWhatsApp===true&&config.mfa===true&&config.equipe===true
 const orcamentoWhatsApp=equipe&&config.mfa===true&&config.avisos===true&&config.orcamentoWhatsApp===true
 porta.postMessage({equipe,convites,vinculoWhatsApp,orcamentoWhatsApp,acesso:config.acesso===true,feedback:feedbackAtivo(),avisos:config.avisos===true,historico:config.equipe===true,dono:perfil.dono,nome:perfil.nome,tema})
 canal.onmessage=async({data})=>{
  if(token!==sessao||!token||!painel.isConnected)return
  const {id,recurso,acao,dados}=data
  if(recurso==='tema'&&['dark','light'].includes(dados)){
   try{localStorage.setItem('wv.theme',dados)}catch{}
   return
  }
  if(recurso==='sair'){sair.click();return}
  if(typeof recurso!=='string'||!Object.hasOwn(operacoes,recurso)||!operacoes[recurso].includes(acao))return
  const responder=(status,resultado)=>porta.postMessage({id,status,resultado})
  try{
   if(recurso==='clientes'&&acao==='corrigir'){
    if(!config.acesso)return responder(403)
    return responder(200,await enviar('/rest/v1/rpc/wv_corrigir_ficha',{dados}))
   }
   if(recurso==='feedback'){
    if(!feedbackAtivo())return responder(403)
    if(!feedbackValido(acao,dados))return responder(422)
    return responder(200,await enviar('/rest/v1/rpc/wv_feedback',{p_acao:acao,p_dados:dados}))
   }
   if(recurso==='meuWhatsApp'){
    if(!vinculoWhatsApp)return responder(403)
    return responder(200,await enviar('/rest/v1/rpc/wv_meu_whatsapp',{acao,dados}))
   }
   if(recurso==='avisos'){
    if(config.avisos!==true)return responder(403)
    if(['orcamento','definir_orcamento'].includes(acao)&&!orcamentoWhatsApp)return responder(403)
   }
   if(recurso==='historico'){
    if(!config.equipe)return responder(403)
    const {unidade,profissional}=perfil
    return responder(200,await enviar('/rest/v1/rpc/wv_historico_turno',{unidade,profissional}))
   }
   if(recurso==='profissionais'&&!equipe)return responder(403)
   if(recurso==='convite'){
    if(!convites)return responder(403)
    return responder(200,await enviar('/rest/v1/rpc/wv_convite',{cliente:dados.cliente}))
   }
   // Só solicitar páginas maiores na sequência anunciada pelo banco da sessão.
   const agenda=recurso==='agenda'
   const emLote=agenda&&acao==='ler'&&proximaAgenda&&dados?.after===proximaAgenda
   if(agenda)proximaAgenda=undefined
   const resultado=recurso==='turno'?await turno(acao==='ler'?undefined:dados):
    await enviar('/rest/v1/rpc/wv_'+recurso,{acao:emLote?'ler_lote':acao,dados})
   if(agenda&&resultado?.lote===500&&typeof resultado.next==='string')proximaAgenda=resultado.next
   responder(200,resultado)
  }catch(e){
   if(e.status===401&&token===sessao){
    limpar()
    aviso.textContent='Sua sessão expirou. Entre novamente.'
    return
   }
   if(e.status===403&&token===sessao)conferirAcesso()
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
  else{await encerrar();aviso.textContent='Entre novamente com uma conta da equipe. Confira os dados e a conexão.'}
 }finally{
  botoes.forEach(b=>b.disabled=false)
  if(convitePendente)el('confirmar-vinculo').focus()
  if(conviteEquipe)el('aceitar-equipe').focus()
 }
}
async function finalizarLogin(sessao,emailInformado){
  try{await identificar()}catch(e){
   if(!cliente&&config.equipe&&perfil===null&&!e.status)return mostrarConviteEquipe()
   // Apenas a tela experimental oferece retomar uma conta confirmada ainda sem ficha.
   if(e.status===403&&cliente&&continuarCadastro&&emailInformado?.trim()&&sessao.user?.email_confirmed_at&&
      sessao.user.email?.trim().toLowerCase()===emailInformado?.trim().toLowerCase()){
    return continuarCadastro(sessao.user.email)
   }
   throw e
  }
  if(cliente)await abrirReservas()
  else abrirPainel()
  aviso.textContent=''
}
let fatorPendente,limiteMfa,recuperando=false
function limparMfa(){
 clearTimeout(limiteMfa)
 recuperando=false
 fatorPendente=null
 el('mfa').reset()
 el('mfa').hidden=true
 el('mfa-segredo').textContent=''
 el('mfa-segredo').hidden=true
}
async function iniciarMfa(usuario,paraSenha=false){
 const fatores=usuario?.factors??[]
 const verificado=fatores.find(f=>f.status==='verified'&&f.factor_type==='totp')
 if(!verificado&&fatores.some(f=>f.status==='verified'))throw Error()
 let fator=verificado
 if(!fator){
  if(paraSenha)throw Error()
  fator=await enviar('/auth/v1/factors',{factor_type:'totp',friendly_name:'WV '+crypto.randomUUID().slice(0,8),issuer:'WV Barbearia'})
  if(!fator?.totp?.secret)throw Error()
  el('mfa-segredo').textContent=fator.totp.secret
  el('mfa-segredo').hidden=false
 }
 if(!fator?.id)throw Error()
 recuperando=paraSenha
 fatorPendente=fator.id
 login.reset()
 login.hidden=primeiro.hidden=true
 sair.hidden=false
 el('titulo').textContent=verificado?'Confirme seu acesso':'Proteja sua conta'
 el('mfa-ajuda').textContent=verificado?'Digite o código atual do seu aplicativo autenticador.':'No aplicativo autenticador, adicione uma conta com esta chave. Guarde a chave em segurança e não a compartilhe.'
 el('mfa').hidden=false
 aviso.textContent=''
 el('mfa-codigo').focus()
 limiteMfa=setTimeout(()=>{limpar();aviso.textContent='O tempo de confirmação terminou. Entre novamente.'},300000)
}
el('mfa').onsubmit=e=>{
 e.preventDefault()
 if(!fatorPendente||!token)return
 executar(async()=>{
  const sessao=token,fator=fatorPendente,codigo=el('mfa-codigo').value
  el('mfa-codigo').value=''
  const path='/auth/v1/factors/'+encodeURIComponent(fator)
  try{
   const desafio=await enviar(path+'/challenge',{})
   if(token!==sessao||!desafio?.id)return
   const resposta=await enviar(path+'/verify',{challenge_id:desafio.id,code:codigo})
   if(token!==sessao)return
   if(!resposta?.access_token)throw Error()
   token=resposta.access_token
  }catch(e){
   if(token!==sessao)return
   aviso.textContent=e.status===429?'Aguarde para tentar de novo.':'Confira o código mais recente e tente de novo.'
   el('mfa-codigo').focus()
   return
  }
  const paraSenha=recuperando
  limparMfa()
  if(paraSenha)return definirSenha()
  try{await finalizarLogin({})}
  catch{await encerrar();aviso.textContent='Acesso indisponível. Confira o vínculo com a equipe.'}
 })
}
login.onsubmit=e=>{
 e.preventDefault()
 executar(async()=>{
  const dados=Object.fromEntries(new FormData(login))
  const codigo=cliente&&!codigoConvite.disabled?codigoConvite.value.toLowerCase():''
  codigoConvite.value=''
  login.elements.password.value=''
  const sessao=await enviar('/auth/v1/token?grant_type=password',dados)
  token=sessao.access_token
  if(!token)throw Error()
  if(codigo)return revisarConvite(codigo,dados.email)
  if(!cliente&&config.mfa)return iniciarMfa(sessao.user)
  await finalizarLogin(sessao,dados.email)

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
   aviso.textContent='Confira seu e-mail. Se o endereço estiver cadastrado, abra o link mais recente em até 15 minutos neste navegador.'+(location.protocol==='https:'?'':' Mantenha o servidor aberto.')
  }catch{
   aviso.textContent='Não foi possível confirmar o envio. Confira a conexão e aguarde alguns minutos antes de tentar de novo.'
  }
 })
}
async function encerrar(){
 const saida=token?enviar('/auth/v1/logout?scope=local',{}):null
 limpar()
 try{await saida;return true}catch{return false}
}
async function retorno(code){
 usarConvite.hidden=true
 primeiro.hidden=login.hidden=true
 try{
  const pedido=JSON.parse(localStorage.getItem(chave)||'null')
  if(!code||!pedido||Date.now()>=pedido.fim)throw Error()
  localStorage.removeItem(chave)
  const r=await enviar('/auth/v1/token?grant_type=pkce',{auth_code:code,code_verifier:pedido.verificador})
  token=r.access_token
  if(!token||!r.user?.email||await resumo(r.user.email.toLowerCase())!==pedido.conta)throw Error()
  if(!cliente&&r.user.factors?.some(f=>f.status==='verified'))return await iniciarMfa(r.user,true)
  await definirSenha()
 }catch{
  await encerrar()
  aviso.textContent='Não foi possível validar o acesso. Solicite outro link e abra no mesmo navegador.'
 }
}
async function definirSenha(){
 try{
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

// O servidor fornece estes formulários somente ao teste de cadastro em /cliente.
if(cliente&&criarConta){
 const etapas=el('passos'),cadastro=el('cadastro'),verificar=el('verificar-email'),inserir=el('inserir-convite')
 const ficha=el('nova-ficha'),visita=el('primeira-visita')
 const voltar=el('voltar-login'),campos=cadastro.elements
 const numero=verificar.elements.token,codigo=inserir.elements.codigo
 codigo.pattern=codigoConvite.pattern
 let email='',limite
 function etapa(atual,titulo){
  aviso.textContent=''
  el('titulo').textContent=titulo
  for(const form of [cadastro,verificar,inserir,ficha])form.hidden=form!==atual
  visita.hidden=atual!==inserir
  etapas.hidden=false
  voltar.textContent=token?'Sair e continuar depois':'Voltar para entrar'
  if(atual===inserir){
   el('titulo').tabIndex=-1
   el('titulo').focus()
  }else atual.querySelector('input').focus()
 }
 limparCadastro=()=>{
  clearTimeout(limite)
  email=''
  el('destino').textContent=''
  for(const form of [cadastro,verificar,inserir,ficha])form.reset()
  for(const campo of etapas.querySelectorAll('[aria-invalid]'))campo.removeAttribute('aria-invalid')
  etapas.hidden=true
  criarConta.hidden=true
 }
 function erro(campo,mensagem){
  aviso.textContent=mensagem
  campo.setAttribute('aria-invalid','true')
  campo.focus()
 }
 etapas.oninput=e=>e.target.removeAttribute('aria-invalid')
 criarConta.onclick=()=>{
  if(token||login.hidden||sair.disabled)return
  campos.email.value=login.elements.email.value
  login.reset()
  login.hidden=usarConvite.hidden=criarConta.hidden=primeiro.hidden=true
  etapa(cadastro,'Criar conta')
 }
 voltar.onclick=()=>executar(async()=>{
  const confirmado=!!token
  const ok=await encerrar()
  aviso.textContent=!ok?'A sessão foi limpa aqui. Não foi possível confirmar a saída no servidor.':
   confirmado?'Entre com e-mail e senha para continuar.':''
  login.elements.email.focus()
 })
 cadastro.onsubmit=e=>{
  e.preventDefault()
  if(token||cadastro.hidden||etapas.hidden)return
  if(campos.password.value!==campos.repeat.value){
   erro(campos.repeat,'As senhas estão diferentes. Confira o segundo campo.')
   return
  }
  executar(async()=>{
   email=campos.email.value.trim().toLowerCase()
   const password=campos.password.value
   campos.password.value=campos.repeat.value=''
   try{
    const resposta=await enviar('/auth/v1/signup',{email,password})
    // Se o provedor estiver aceitando contas sem confirmação, interromper aqui.
    if(resposta?.access_token){
     token=resposta.access_token
     await encerrar()
     aviso.textContent='Não foi possível iniciar a confirmação por e-mail. Fale com a equipe.'
     return
    }
   }catch(e){
    if(e.code==='weak_password'){
     erro(campos.password,'Escolha uma senha mais forte e exclusiva para a WV.')
     return
    }
    if(!['user_already_exists','email_exists'].includes(e.code)){
     erro(campos.password,e.status===429?'Aguarde alguns minutos antes de tentar de novo.':'Não foi possível pedir o código. Confira a conexão e tente novamente.')
     return
    }
   }
   cadastro.reset()
   el('destino').textContent=email
   etapa(verificar,'Confirmar e-mail')
  })
 }
 verificar.onsubmit=e=>{
  e.preventDefault()
  if(token||verificar.hidden||etapas.hidden||!email)return
  executar(async()=>{
   const valor=numero.value
   numero.value=''
   let resposta
   try{
    resposta=await enviar('/auth/v1/verify',{email,type:'signup',token:valor})
   }catch(e){
    erro(numero,e.status===429?'Aguarde alguns minutos antes de tentar novamente.':
     [400,403,422].includes(e.status)?'Código inválido ou expirado. Confira o último e-mail ou volte para entrar.':
     'Não foi possível confirmar o e-mail. Confira sua conexão.')
    return
   }
   token=resposta?.access_token
   if(!token||!resposta.user?.email_confirmed_at||resposta.user.email?.trim().toLowerCase()!==email){
    await encerrar()
    aviso.textContent='Não foi possível confirmar esta conta. Entre novamente.'
    return
   }
   continuarCadastro(email)
  })
 }
 continuarCadastro=endereco=>{
  email=endereco
  login.reset()
  login.hidden=usarConvite.hidden=criarConta.hidden=primeiro.hidden=true
  el('destino').textContent=''
  etapa(inserir,'E-mail confirmado')
  function expirarCadastro(){
   if(etapas.hidden)return
   if(sair.disabled){limite=setTimeout(expirarCadastro,1000);return}
   executar(async()=>{
    await encerrar()
    aviso.textContent='A sessão terminou. Entre com seu e-mail e senha para continuar.'
   })
  }
  limite=setTimeout(expirarCadastro,15*60*1000)
 }
 visita.onclick=()=>{
  inserir.reset()
  etapa(ficha,'Primeira visita')
 }
 el('voltar-convite').onclick=()=>{
  ficha.reset()
  etapa(inserir,'Vincular cadastro')
 }
 ficha.onsubmit=e=>{
  e.preventDefault()
  if(!token||ficha.hidden||etapas.hidden)return
  const campo=ficha.elements.nome
  const nome=campo.value.trim().replace(/\s+/g,' ')
  if(!/\p{L}/u.test(nome)||/[<>]/.test(nome))return erro(campo,'Confira seu nome.')
  executar(async()=>{
   let criada=false
   try{
    const resposta=await enviar('/rest/v1/rpc/wv_primeiro_cliente',{nome})
    if(resposta?.linked!==true)throw Error()
    criada=true
    await identificar()
    limparCadastro()
    await abrirReservas()
    aviso.textContent=''
   }catch(e){
    if(!criada&&e.status===422)return erro(campo,'Confira seu nome.')
    if(!criada&&[403,409].includes(e.status)){
     ficha.reset()
     etapa(inserir,'Vincular cadastro')
     aviso.textContent='Não foi possível criar uma ficha. Confira com a equipe e peça um convite.'
     return
    }
    await encerrar()
    aviso.textContent='Entre novamente para conferir seu cadastro antes de tentar outra vez.'
   }
  })
 }
 inserir.onsubmit=e=>{
  e.preventDefault()
  if(!token||inserir.hidden||etapas.hidden||sair.disabled)return
  revisarConvite(codigo.value.toLowerCase(),email)
  el('confirmar-vinculo').focus()
 }
}
