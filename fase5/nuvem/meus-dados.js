// Os contatos são lidos com o diálogo aberto e descartados ao sair.
// A aplicação não recebe a senha atual em nenhum pedido ao banco.
function criar(tag,...itens){
 const no=document.createElement(tag)
 no.append(...itens)
 return no
}
function botao(texto,acao){
 const b=criar('button',texto)
 b.type='button'
 b.onclick=acao
 return b
}
function linha(...itens){
 const no=criar('div',...itens)
 no.className='dados-linha'
 return no
}
function numero(valor){
 if(!/^[+() .0-9-]+$/.test(valor))return ''
 const digitos=valor.replace(/\D/g,'')
 const local=digitos.length>=12&&digitos.startsWith('55')?digitos.slice(2):digitos
 if(valor.startsWith('+')&&local===digitos)return ''
 return /^[1-9]{2}(9\d{8}|[2-5]\d{7})$/.test(local)?'+55'+local:''
}
const formato=tel=>tel?tel.replace(/^\+55(\d{2})(\d{4,5})(\d{4})$/,'($1) $2-$3'):'Não informado'
const titulos={nome:'Nome',telefone:'Telefone',email:'E-mail',senha:'Senha'}

export function meusDados({area,enviar,reautenticar,sair}){
 const abrir=botao('Meus dados',carregar)
 abrir.id='abrir-dados'
 abrir.setAttribute('aria-haspopup','dialog')
 const titulo=criar('h2','Meus dados')
 titulo.id='titulo-dados'
 const topo=linha(titulo,botao('Fechar',()=>dialogo.close()))
 const aviso=criar('p')
 aviso.setAttribute('role','status')
 const conteudo=criar('section')
 const dialogo=criar('dialog',topo,conteudo,aviso)
 dialogo.id='dados-cliente'
 dialogo.setAttribute('aria-labelledby',titulo.id)
 area.append(abrir,dialogo)
 let ciclo=0,ficha
 const ativo=id=>id===ciclo&&dialogo.isConnected&&dialogo.open
 const rpc=(acao,dados={})=>enviar('/rest/v1/rpc/wv_meus_dados',{acao,dados})
 function descartar(){
  ciclo++
  ficha=null
  conteudo.replaceChildren()
  aviso.textContent=''
 }
 dialogo.onclose=()=>{if(!dialogo.open)descartar()}
 function listar(mensagem='',voltar){
  titulo.textContent='Meus dados'
  conteudo.replaceChildren()
  for(const [chave,texto] of Object.entries(titulos)){
   const valor=chave==='senha'?'••••••••':chave==='telefone'?formato(ficha.telefone):ficha[chave]
   const editar=botao('Editar',()=>formulario(chave))
   editar.setAttribute('aria-label','Editar '+texto.toLowerCase())
   conteudo.append(linha(criar('span',criar('small',texto),criar('span',valor)),editar))
   if(chave===voltar)editar.focus()
  }
  conteudo.append(linha(botao('Privacidade',privacidade)))
  aviso.textContent=mensagem
 }
 function privacidade(){
  const id=++ciclo
  titulo.textContent='Privacidade'
  aviso.textContent=''
  const tipo=criar('select')
  for(const [valor,texto] of Object.entries({acesso:'Acessar meus dados',correcao:'Corrigir informações',exclusao:'Solicitar exclusão',portabilidade:'Pedir portabilidade',revogacao:'Retirar consentimento',oposicao:'Apresentar oposição',informacoes:'Saber como usam meus dados',bloqueio:'Solicitar bloqueio'})){
   tipo.add(new Option(texto,valor))
  }
  const voltar=botao('Voltar',()=>{
   ciclo++
   listar()
   conteudo.lastElementChild.firstElementChild.focus()
  })
  const enviarPedido=botao('Enviar solicitação',async()=>{
   tipo.disabled=enviarPedido.disabled=true
   aviso.textContent='Registrando…'
   try{
    const protocolo=await enviar('/rest/v1/rpc/wv_solicitar_privacidade',{tipo:tipo.value})
    if(!ativo(id))return
    if(typeof protocolo!=='string'||!/^[a-f0-9-]{36}$/i.test(protocolo))throw Error()
    aviso.textContent='Pedido registrado. Guarde o protocolo para consultar a barbearia. '+protocolo
    voltar.focus()
   }catch(e){
    if(!ativo(id))return
    if(e.status===401)return sair('Sua sessão expirou. Entre novamente.')
    aviso.textContent='Não foi possível confirmar o pedido. Tente novamente ou fale com a barbearia.'
    tipo.disabled=enviarPedido.disabled=false
   }
  })
  conteudo.replaceChildren(criar('p','Usamos seus contatos e o histórico de atendimento para cuidar da agenda e dos pagamentos. A barbearia analisa cada pedido antes de alterar ou excluir dados.'),
   criar('label','O que você precisa?',tipo),enviarPedido,linha(voltar))
  tipo.focus()
 }
 async function carregar(){
  const id=++ciclo
  titulo.textContent='Meus dados'
  conteudo.replaceChildren()
  aviso.textContent='Buscando seu cadastro…'
  if(!dialogo.open)dialogo.showModal()
  try{
   const [dados,usuario]=await Promise.all([rpc('ler'),enviar('/auth/v1/user',undefined,'GET')])
   if(!ativo(id))return
   if(!usuario?.email_confirmed_at||!usuario.email)throw Error()
   const mudou=usuario.email.trim().toLowerCase()!==dados.email?.trim().toLowerCase()
   const resposta=mudou?await rpc('sincronizar_email'):dados
   if(!ativo(id))return
   ficha=resposta
   listar(mudou?'E-mail confirmado e atualizado.':usuario.new_email?'Confira os links de confirmação para concluir a troca de e-mail.':'')
  }catch(e){
   if(!ativo(id))return
   if(e.status===401)return sair('Sua sessão expirou. Entre novamente.')
   aviso.textContent=e.status===409?'O e-mail confirmado já consta em outra ficha. Fale com a barbearia.':'Não foi possível consultar seu cadastro. Confira a conexão e tente novamente.'
   conteudo.replaceChildren(botao('Tentar novamente',carregar))
  }
 }
 function formulario(chave){
  const nome=chave==='nome',telefone=chave==='telefone',email=chave==='email',senha=chave==='senha'
  titulo.textContent='Editar '+titulos[chave].toLowerCase()
  aviso.textContent=''
  const form=criar('form')
  form.method='post'
  function campo(rotulo,name,type,autocomplete,maxLength,minLength=1){
   const input=Object.assign(criar('input'),{name,type,autocomplete,maxLength,minLength,required:true})
   form.append(criar('label',rotulo,input))
   return input
  }
  if(email)form.append(criar('p','Confirme a troca pelos links enviados por e-mail. Depois, entre com o novo endereço e abra Meus dados.'))
  if(telefone)form.append(criar('p','Informe o DDD e o número. Para entrar, continue usando o e-mail.'))
  const novo=nome?campo('Nome','nome','text','name',50):
   telefone?campo('Telefone com DDD','telefone','tel','tel',22):
   email?campo('Novo e-mail','email','email','email',254):null
  if(novo)novo.value=telefone?(ficha.telefone?formato(ficha.telefone):''):nome?ficha.nome:''
  const atual=nome?null:campo('Senha atual','atual','password','current-password',256)
  const nova=senha&&campo('Nova senha de pelo menos 12 caracteres','senha','password','new-password',256,12)
  const repetir=senha&&campo('Repita a nova senha','repetir','password','new-password',256,12)
  const salvar=criar('button',email?'Enviar confirmação':'Salvar '+titulos[chave].toLowerCase())
  salvar.type='submit'
  salvar.className='cli-principal'
  form.append(salvar,linha(botao('Cancelar',()=>listar('',chave))))
  conteudo.replaceChildren(form)
  ;(novo||atual).focus()
  form.onsubmit=async e=>{
   e.preventDefault()
   if(salvar.disabled||!form.isConnected)return
   let valor=senha?nova.value:novo.value.trim()
   if(email)valor=valor.toLowerCase()
   if(telefone)valor=numero(valor)
   const avisar=(msg,input)=>{aviso.textContent=msg;input.focus()}
   if(!valor)return avisar(telefone?'Confira o telefone com DDD.':'Preencha o campo.',novo||nova)
   if(!senha&&valor===ficha[chave])return avisar('Informe um valor diferente do atual.',novo)
   if(senha&&nova.value!==repetir.value)return avisar('As senhas estão diferentes.',repetir)
   if(senha&&nova.value===atual.value)return avisar('Escolha uma senha diferente da atual.',nova)
   const id=ciclo
   let validando=!nome
   for(const el of form.elements)el.disabled=true
   aviso.textContent='Conferindo seus dados…'
   try{
    if(atual){
     const validar=reautenticar(atual.value)
     atual.value=''
     await validar
     if(!ativo(id))return
     validando=false
    }
    if(email){
     await rpc('validar_email',{email:valor})
     if(!ativo(id))return
     await enviar('/auth/v1/user',{email:valor},'PUT')
     if(ativo(id))listar('Confira as mensagens nos dois endereços. Após confirmar a troca, entre com o novo e-mail e abra Meus dados.',chave)
    }else if(senha){
     await enviar('/auth/v1/user',{password:valor},'PUT')
     if(!ativo(id))return
     dialogo.close()
     return sair('Senha atualizada. Entre com a nova senha.')
    }else{
     const resposta=await rpc(chave,{[chave]:valor})
     if(!ativo(id))return
     ficha=resposta
     listar(nome?'Nome atualizado.':'Telefone atualizado.',chave)
    }
   }catch(erro){
    if(!ativo(id))return
    if(erro.status===401&&!validando)return sair('Sua sessão expirou. Entre novamente.')
    aviso.textContent=erro.status===429?'Muitas tentativas. Aguarde e tente novamente.':
     validando&&[400,401,403].includes(erro.status)?'Confira a senha atual e tente novamente.':
     erro.status===409||erro.code==='email_exists'?'Esse contato já está cadastrado. Confira os dados.':
     senha&&erro.status===422?'Escolha uma senha mais forte e diferente da anterior.':
     'Não foi possível confirmar a alteração. Confira os dados e a conexão.'
   }finally{
    for(const el of form.elements)el.disabled=false
    if(atual)atual.value=''
    if(senha)nova.value=repetir.value=''
   }
  }
 }
 return ()=>{
  descartar()
  dialogo.close()
  dialogo.remove()
  abrir.remove()
 }
}
