// O piloto só é oferecido pela porta autenticada. Nunca usa o cache da demonstração.
let fbAtivo=false,fbRevisao=0,fbOcupado=false
const fbPermitido=()=>role==='Dono'&&(!wvLocal||(nuvem&&fbAtivo))
function fbReceber(dados){
 if(!Number.isSafeInteger(dados?.revisao)||dados.revisao<0)throw Error()
 const manual=dados.feedbacks===null?null:fbValidar({versao:1,feedbacks:dados.feedbacks})
 fbRevisao=dados.revisao
 fbManual=manual
}
async function fbCarregar(rascunho=''){
 const area=$('fbPainel')
 if(!area||!fbPermitido()||!nuvem)return
 area.innerHTML='<p role="status">Buscando orientações…</p>'
 try{
  const {status,resultado}=await consultarEquipe('feedback')
  if(!area.isConnected)return
  if(status!==200)throw Error()
  fbReceber(resultado)
  area.innerHTML=fbConteudo()
  $('fbTexto').value=rascunho
  if(rascunho)$('fbErro').textContent='Confira as orientações atuais antes de revisar sua resposta de novo.'
 }catch{
  if(!area.isConnected)return
  area.innerHTML='<section class="panel"><p role="alert">Não foi possível consultar as orientações. Confira sua conexão e o acesso com verificação em duas etapas.</p><button class="btn">Tentar novamente</button></section>'
  area.querySelector('button').onclick=()=>fbCarregar(rascunho)
 }
}
async function fbGravar(restaurar){
 const area=$('fbPainel')
 if(!area||fbOcupado||!fbPermitido())return
 const dados={revisao:fbRevisao}
 if(!restaurar)dados.feedbacks=fbProposta.feedbacks
 const texto=$('fbTexto').value
 if(restaurar)closeModal()
 fbOcupado=true
 area.inert=true
 try{
  const {status,resultado}=await consultarEquipe('feedback',restaurar?'restaurar':'salvar',dados)
  if(!area.isConnected)return
  if(status===409){
   fbLimpar()
   $('fbErro').innerHTML='As orientações mudaram em outro aparelho. Seu texto foi mantido. <button class="link">Conferir alterações</button>'
   $('fbErro').querySelector('button').onclick=()=>fbCarregar(texto)
   return
  }
  if(status!==200)throw Error()
  fbReceber(resultado)
  area.innerHTML=fbConteudo()
  toast(restaurar?'Orientações fixas restauradas.':'Orientações salvas na barbearia.')
 }catch{
  if(area.isConnected)$('fbErro').textContent='Não foi possível confirmar a alteração. Confira a conexão e tente novamente.'
 }finally{fbOcupado=false;area.inert=false}
}
const fbFixos=[
 'Confira os horários de amanhã e reserve tempo para a preparação entre clientes.',
 'Antes de fechar o caixa, confira os atendimentos concluídos que ainda estão sem pagamento.',
 'Ao registrar uma despesa, escolha a categoria para acompanhar os gastos do mês.'
]
const fbChave='wv.demo.feedback.v1'
const fbModelo={versao:1,feedbacks:['Escreva uma orientação por item.']}
let fbManual=null,fbProposta=null
function fbValidar(d){
 if(!d||d.versao!==1||Object.keys(d).some(k=>!['versao','feedbacks'].includes(k))||
    !Array.isArray(d.feedbacks)||!d.feedbacks.length||d.feedbacks.length>10||
    !d.feedbacks.every(v=>typeof v==='string'&&v.trim()&&!v.includes('\0')&&v.length<=600))throw Error()
 return {versao:1,feedbacks:d.feedbacks.map(v=>v.trim())}
}
if(!wvLocal)try{fbManual=fbValidar(JSON.parse(localStorage.getItem(fbChave)))}catch{}
function fbArquivo(dados,nome){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(dados,null,2)],{type:'application/json'}))
 link.download=nome+'.json'
 document.body.append(link)
 link.click()
 link.remove()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function fbDados(indice,identificar){
 if(!fbPermitido())throw Error()
 const geral=indice===''
 const ids=geral?people.map((_,i)=>i):[Number(indice)]
 if(!ids.every(i=>Number.isInteger(i)&&people[i]))throw Error()
 const codigo=i=>'C'+String(i+1).padStart(3,'0')
 const registros=bookings.filter(b=>geral||b.clientId===ids[0])
 const usados=new Set(registros.map(b=>b.service))
 const dados={
  versao:1,exportadoEm:new Date().toISOString(),fuso:'America/Sao_Paulo',moeda:'BRL',
  origem:'Demonstração WV',escopo:geral?'Barbearia':'Cliente',incluiIdentificacao:identificar,
  clientes:ids.map(i=>({codigo:codigo(i),...(identificar?{nome:people[i],contato:eqContacts.get(i)||null}:{})})),
  servicos:services.flatMap((s,i)=>geral||usados.has(i)?[{codigo:i,nome:identificar?s.name:'Serviço '+(i+1),minutos:s.min,preco:s.price}]:[]),
  reservas:registros.map(b=>({
   id:b.id,cliente:codigo(b.clientId),data:metDateValue(b.day),hora:b.time,servico:b.service,
   minutos:b.min??services[b.service].min,preparo:b.prep??settings.prep,valor:b.price,
   estado:b.status,pago:!!b.paid,recebidoEm:b.paid?metDateValue(b.receivedDay??b.day):null,
   lembrete:b.reminder??null,preferencia:b.preference??null,
   profissional:identificar?b.professional??'Lucas':'P001'
  })),
  formatoDeResposta:fbModelo
 }
 if(geral){
  const {start,end,step,prep,lead,cancel,open,goal,week}=settings
  Object.assign(dados,{perfil:role,tema:theme,funcionamento:{start,end,step,prep,lead,cancel,open,goal,week},
   escalas:shiftHistory,pausas:blocks.map(b=>({data:metDateValue(b.day),inicio:b.start,fim:b.end})),
   despesas:metExpenses.map(e=>({data:metDateValue(e.day),categoria:e.category,valor:e.amount,...(identificar?{descricao:e.item}:{})})),
   preferenciasAvisos:Object.fromEntries(avisosDemo),
   ...(identificar?{feedbackAtual:fbManual?.feedbacks??fbFixos}:{})})
 }
 return dados
}
async function fbExportar(){
 if(!fbPermitido()||fbOcupado)return
 const botao=$('fbExportar'),saida=$('fbSaida'),pessoal=$('fbPessoal').checked
 const indice=$('fbEscopo').value
 const individual=indice!==''
 const controles=[botao,$('fbEscopo'),$('fbPessoal')]
 fbOcupado=true
 controles.forEach(el=>el.disabled=true)
 saida.textContent='Preparando o arquivo…'
 try{
  let dados
  if(nuvem){
   const pedido={individual,identificado:pessoal}
   if(individual){
    pedido.cliente=[...localIndices].find(([,i])=>i===Number(indice))?.[0]
    if(!pedido.cliente)throw Error()
   }
   const {status,resultado}=await consultarEquipe('feedback','exportar',pedido)
   if(!botao.isConnected)return
   dados=resultado?.historico
   if(status!==200||dados?.incluiIdentificacao!==pessoal||!Array.isArray(dados.reservas)||
      dados.escopo!==(individual?'Cliente':'Barbearia')||
      (individual&&(dados.clientes.length!==1||'despesas' in dados)))throw Error()
   dados.formatoDeResposta=fbModelo
  }else dados=fbDados(indice,pessoal)
  fbArquivo(dados,'WV-'+(pessoal?'privado':'agente')+'-'+shopDay)
  const total=dados.reservas.length
  saida.textContent=total+(total===1?' reserva':' reservas')+' no arquivo. '+(pessoal?'Guarde esta cópia em local seguro.':'Confira o conteúdo antes de compartilhar.')
 }catch{saida.textContent='Não foi possível gerar o arquivo. Confira a conexão e seu acesso.'}
 finally{fbOcupado=false;controles.forEach(el=>el.disabled=false)}
}
function fbLista(itens){return '<ol>'+itens.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ol>'}
function fbLimpar(){
 fbProposta=null
 $('fbErro').textContent=''
 $('fbPrevia').replaceChildren()
}
function fbRevisar(){
 if(!fbPermitido())return
 fbLimpar()
 try{
  const texto=$('fbTexto').value
  if(texto.length>32768)throw Error()
  fbProposta=fbValidar(JSON.parse(texto))
  $('fbPrevia').innerHTML='<h3>Confira antes de substituir</h3>'+fbLista(fbProposta.feedbacks)+'<button id="fbAplicar" class="primary" onclick="fbSalvar(false)">Aplicar feedback</button>'
  $('fbAplicar').focus()
 }catch{$('fbErro').textContent='Confira o JSON. Use a versão 1 e de 1 a 10 orientações de até 600 caracteres cada.'}
}
async function fbLer(input){
 const arquivo=input.files[0]
 if(!arquivo||!fbPermitido())return
 fbLimpar()
 input.value=''
 const caixa=$('fbTexto')
 caixa.value=''
 if(arquivo.size>32768){$('fbErro').textContent='Escolha o retorno do agente de até 32 KB.';return}
 try{
  const texto=await arquivo.text()
  if(!input.isConnected||caixa.value)return
  caixa.value=texto
  fbRevisar()
 }catch{if(input.isConnected)$('fbErro').textContent='Não foi possível ler o arquivo.'}
}
function fbSalvar(restaurar){
 if(!fbPermitido()||(!restaurar&&!fbProposta))return
 if(nuvem)return fbGravar(restaurar)
 fbManual=restaurar?null:fbProposta
 let mensagem=restaurar?'Orientações fixas restauradas.':'Feedback atualizado neste navegador.'
 try{
  if(restaurar)localStorage.removeItem(fbChave)
  else localStorage.setItem(fbChave,JSON.stringify(fbManual))
 }catch{mensagem='O navegador bloqueou o armazenamento. A mudança vale só nesta aba.'}
 fbProposta=null
 closeModal()
 render()
 toast(mensagem)
}
function fbRestaurarFixos(){
 modal('Voltar às orientações fixas?','<p>Isso remove o feedback importado '+(nuvem?'da barbearia em todos os aparelhos':'deste navegador')+'.</p><button id="fbConfirmar" class="primary" onclick="fbSalvar(true)">Restaurar</button>')
}
function feedback(){
 if(!fbPermitido())return ''
 if(!nuvem)return fbConteudo()
 queueMicrotask(()=>fbCarregar())
 return '<div id="fbPainel"></div>'
}
function fbConteudo(){
 fbProposta=null
 return `<div class="fbGrid">
 <section class="panel" id="fbAtual"><div class="between"><h2>Orientações</h2><span class="muted">${fbManual?'Importadas':'Fixas'}</span></div>
 ${fbLista(fbManual?.feedbacks??fbFixos)}
 ${fbManual?`<button id="fbRestaurar" class="btn" onclick="fbRestaurarFixos()">Restaurar orientações fixas</button>`:''}
 </section>
 <section class="panel"><h2>Exportar dados</h2>
 <p>${nuvem?'Exporte as reservas de toda a equipe ou de um cliente. O arquivo geral inclui despesas.':'Escolha o histórico disponível nesta demonstração.'} O arquivo fica no seu aparelho.</p>
 <label>Histórico<select id="fbEscopo" onchange="$('fbSaida').textContent=''"><option value="">Toda a barbearia</option>${people.map((nome,i)=>'<option value="'+i+'">'+esc(nome)+'</option>').join('')}</select></label>
 <label class="fbCheck"><input type="checkbox" id="fbPessoal" onchange="$('fbSaida').textContent=''">Incluir nomes, contatos e descrições</label>
 <small>Para usar com o agente, deixe essa opção desmarcada. Datas e valores ainda podem identificar pessoas.</small>
 <button id="fbExportar" class="primary" onclick="fbExportar()">${icon('Download')}Exportar JSON</button>
 <output id="fbSaida" role="status"></output></section>
 <section class="panel fbRetorno"><h2>Atualizar feedback</h2>
 <p>Importe o arquivo do agente ou cole o JSON. Só as orientações serão alteradas.</p>
 <div class="fbLinks"><button class="btn" onclick="$('fbArquivo').click()">${icon('Upload')}Escolher arquivo</button>
 <input hidden type="file" accept=".json,application/json" id="fbArquivo" onchange="fbLer(this)">
 <button class="link" onclick="fbArquivo(fbModelo,'Modelo-feedback')">Baixar modelo</button></div>
 <textarea id="fbTexto" aria-label="Resposta do agente em JSON" rows="4" maxlength="32768" spellcheck="false" oninput="fbLimpar()" placeholder='${esc(JSON.stringify(fbModelo))}'></textarea>
 <button class="btn" onclick="fbRevisar()">Revisar resposta</button>
 <output id="fbErro" role="alert"></output><div id="fbPrevia"></div>
 <small>${nuvem?'As orientações ficam salvas na barbearia.':'O feedback fica neste navegador.'} Não há envio automático para serviços de IA.</small>
 </section></div>`
}
