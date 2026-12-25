// Convites do piloto local. O servidor também confere o dono e o cadastro.
function podeConvidar(i){
 return nuvem&&convitesAtivos&&role==='Dono'&&!offline&&eqContacts.get(i)?.includes('@')
}
function botaoConvite(i){
 return podeConvidar(i)?`<button id="eqInvite" onclick="revisarConvite(${i})">Criar convite</button>`:''
}
function revisarConvite(i){
 if(!podeConvidar(i))return
 const cliente=[...localIndices].find(([,indice])=>indice===i)?.[0]
 if(!cliente)return
 modal('Criar convite?',`<div class="stack">
 <p>Confira o cadastro com ${esc(people[i])}. O acesso exige a confirmação deste e-mail.</p>
 <strong style="overflow-wrap:anywhere">${esc(eqContactLabel(i))}</strong>
 <p class="muted">Gerar um novo código invalida o anterior.</p>
 <button id="eqConfirmInvite" class="primary">Gerar código</button>
 <button onclick="eqHistory(${i})">Voltar</button></div>`)
 const gerar=$('eqConfirmInvite')
 gerar.focus()
 gerar.onclick=async()=>{
  if(gerar.disabled||!podeConvidar(i))return
  gerar.disabled=true
  gerar.textContent='Gerando…'
  try{
   const {status,resultado}=await consultarEquipe('convite','criar',{cliente})
   if(!gerar.isConnected||!$('sheet').open)return
   if(status!==200||!resultado?.code||!Number.isInteger(resultado.minutes))throw Error()
   mostrarConvite(resultado)
  }catch{
   if(!gerar.isConnected||!$('sheet').open)return
   gerar.disabled=false
   gerar.textContent='Gerar código'
   toast('Não foi possível confirmar o convite. Confira o cadastro, o vínculo e a conexão.')
  }
 }
}
function mostrarConvite({code,minutes}){
 modal('Convite criado',`<div class="stack">
 <p>Entregue o código apenas ao titular do cadastro. Ele vale por ${minutes} minutos e só pode ser usado uma vez.</p>
 <label>Código de convite<input id="eqInviteCode" readonly autocomplete="off" spellcheck="false"></label>
 <button id="eqCopyInvite" class="primary">Copiar código</button>
 <output id="eqCopyStatus" role="status"></output>
 <p class="muted">Na página /cliente, escolha “Tenho um convite”. Use o e-mail confirmado do cadastro.</p></div>`)
 const campo=$('eqInviteCode'),copiar=$('eqCopyInvite'),retorno=$('eqCopyStatus')
 campo.value=code
 const expirar=setTimeout(()=>{
  if(!campo.isConnected)return
  campo.value=''
  copiar.disabled=true
  retorno.textContent='O código expirou. Gere outro convite.'
 },minutes*60000)
 $('sheet').addEventListener('close',()=>{
  clearTimeout(expirar)
  campo.value=''
  campo.remove()
 },{once:true})
 copiar.focus()
 copiar.onclick=async()=>{
  try{
   await navigator.clipboard.writeText(campo.value)
   retorno.textContent='Código copiado.'
  }catch{
   campo.focus()
   campo.select()
   retorno.textContent='Código selecionado. Use a opção Copiar do seu aparelho.'
  }
 }
}
