// Adaptador do painel isolado. Não armazena credenciais.
let orcamentoWhatsApp=false,vinculoWhatsApp=false,acessoAtivo=false,avisosAtivos=!nuvem,gestaoAtiva=false,convitesAtivos=false,portaEquipe,profissional='',pedido=0
const respostas=new Map()
function consultarEquipe(recurso,acao='ler',dados={}){
 if(offline)return Promise.resolve({status:503})
 if(!['ler','resumo'].includes(acao))revisaoPainel++
 return new Promise((resolve,reject)=>{
  const id=++pedido
  const timer=setTimeout(()=>{respostas.delete(id);reject(Error('Tempo esgotado'))},15000)
  respostas.set(id,r=>{clearTimeout(timer);respostas.delete(id);resolve(r)})
  portaEquipe.postMessage({id,recurso,acao,dados})
 })
}
async function bancoFetch(url,opcoes,catalog=services){
 if(!nuvem)return fetch(url,opcoes)
 const [rota,query]=url.slice(5).split("?"),metodo=opcoes.method
 const dados=JSON.parse(opcoes.body||'{}')
 if(['clientes','agenda','estado'].includes(rota)&&metodo==='GET'&&query)dados.after=new URLSearchParams(query).get('after')
 const destinos={
  estado:['estado','ler'],loja:['estado','loja'],despesas:['estado','despesas'],meta:['estado','meta'],
  turno:['turno','salvar'],agenda:['agenda',metodo==='POST'?'criar':'alterar'],
  clientes:['clientes','criar'],pausas:['pausas',metodo==='POST'?'bloquear':'desbloquear']
 }
 const [recurso,acao]=destinos[rota]
 if(rota==='agenda'&&metodo!=='GET')dados.service=services[dados.service].id
 const {resultado,status}=await consultarEquipe(recurso,metodo==='GET'?'ler':acao,dados)
 if(status===200&&rota==='agenda'){
  for(const b of resultado.bookings){
   b.service=catalog.findIndex(s=>s.id===b.service)
   if(b.service<0)throw Error('Atualize o catálogo.')
  }
 }
 return {ok:status===200,status,json:async()=>resultado}
}
// Cada leitura em segundo plano monta um conjunto completo antes de trocar a tela.
// Uma gravação iniciada durante a consulta invalida a resposta mais antiga.
let revisaoPainel=0,consultandoPainel=false,adiado=false,temporizadorLeitura
function emEdicao(){
 return $('cfgOrcamento')?.dataset.editando==='sim'||$('cfgVinculo')?.dataset.editando==='sim'||fbOcupado||!!$('fbTexto')?.value||!!$('fbEscopo')?.value||!!$('fbPessoal')?.checked||$('sheet').open||$('cfgAvisos')?.dataset.editando==='sim'||document.activeElement?.matches('input,select,textarea')||
   $('gerir-equipe')?.getAttribute('aria-expanded')==='true'
}
function renderPreservandoBusca(){
 const termo=document.querySelector('.directoryTools input')?.value
 render()
 const busca=document.querySelector('.directoryTools input')
 if(termo&&busca){
  busca.value=termo
  $('eqList').innerHTML=eqRows(termo)
 }
}
function agendarLeitura(){
 clearTimeout(temporizadorLeitura)
 temporizadorLeitura=setTimeout(atualizarPainel,250)
}
async function atualizarPainel(){
 if(offline||document.hidden||!$('root').dataset.view)return
 if(consultandoPainel||localBusy||emEdicao()){
  adiado=true
  return
 }
 if(shopDay!==new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())){
  location.reload()
  return
 }
 const revisao=revisaoPainel
 adiado=false
 consultandoPainel=true
 try{
  const {status,resultado}=await consultarEquipe('servicos')
  if(status!==200||!Array.isArray(resultado.services))throw Error()
  const catalogo=resultado.services
  if(localBusy||offline||revisao!==revisaoPainel)return
  const [estado,clientes,agenda]=await Promise.all([
   localRequest('GET','estado',null,true),
   localClients(role,null,true,true),
   localAgenda(role,'GET',null,null,'agenda',catalogo)
  ])
  if(!estado||!clientes||!agenda)throw Error()
  if(document.hidden||offline||revisao!==revisaoPainel)return
  if(localBusy||emEdicao()){adiado=true;return}
  const antes=JSON.stringify([services,people,[...eqContacts],[...fichasVinculadas],bookings,settings,blocks,metExpenses])
  services.splice(0,services.length,...catalogo)
  applyClients(clientes)
  applyAgenda(agenda.agenda,role)
  Object.assign(settings,agenda.schedule,{open:estado.open})
  if(estado.goal>0)settings.goal=estado.goal
  blocks.splice(0,blocks.length,...agenda.intervals)
  metExpenses.length=0
  for(const d of estado.expenses)metExpenses.push(d)
  const coletivo=$('dados-equipe')||$('ver-agendas')?.getAttribute('aria-pressed')==='true'
  if(coletivo||antes!==JSON.stringify([services,people,[...eqContacts],[...fichasVinculadas],bookings,settings,blocks,metExpenses]))renderPreservandoBusca()
 }catch{
  if(!offline&&!document.hidden&&!emEdicao()&&revisao===revisaoPainel)
   toast('Não foi possível atualizar os dados. Confira a conexão antes de continuar.')
 }finally{
  consultandoPainel=false
  if(adiado&&!emEdicao()&&!localBusy)agendarLeitura()
 }
}
function atualizarRelogio(){
 const agora=new Date()
 if(shopDay!==new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(agora)){
  if(!emEdicao()&&!localBusy&&!offline)location.reload()
  return
 }
 NOW=clock(agora.toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}))
 const proximo=document.querySelector('.nextVisit [data-inicio]')
 if(proximo&&NOW>=Number(proximo.dataset.inicio)){
  proximo.disabled=false
  proximo.removeAttribute('title')
 }
}
function iniciarEquipe(){
 if(parent===window)return
 const canal=new MessageChannel()
 portaEquipe=canal.port1
 portaEquipe.onmessage=e=>{
  portaEquipe.onmessage=({data})=>respostas.get(data.id)?.(data)
  historyEnabled=e.data.historico===true
  role=e.data.dono?'Dono':'Barbeiro'
  fbAtivo=e.data.feedback===true&&e.data.dono===true
  acessoAtivo=e.data.acesso===true
  avisosAtivos=e.data.avisos===true
  orcamentoWhatsApp=e.data.orcamentoWhatsApp===true&&e.data.dono===true&&avisosAtivos
  vinculoWhatsApp=e.data.vinculoWhatsApp===true
  gestaoAtiva=e.data.dono===true&&e.data.equipe===true
  convitesAtivos=e.data.dono===true&&e.data.convites===true
  profissional=e.data.nome
  if(e.data.tema==='light'){theme='light';applyTheme()}
  atualizarRelogio()
  setInterval(atualizarRelogio,15000)
  // O primeiro toque no painel também gera foco.
  let saiu=false
  addEventListener('blur',()=>saiu=true)
  addEventListener('focus',()=>{atualizarRelogio();if(saiu)agendarLeitura()})
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)agendarLeitura()})
  $('sheet').addEventListener('close',()=>{if(adiado)agendarLeitura()})
  document.addEventListener('focusout',()=>{if(adiado)agendarLeitura()})
  setInterval(agendarLeitura,90000)
  function sinalizarRede(){
   revisaoPainel++
   offline=!navigator.onLine
   if(!$('root').dataset.view)return
   if($('fbPainel')&&emEdicao())toast(offline?'Sem conexão. Seu texto continua aqui.':'Conexão restabelecida.')
   else renderPreservandoBusca()
   if(!offline)agendarLeitura()
  }
  addEventListener('offline',sinalizarRede)
  addEventListener('online',sinalizarRede)
  offline=!navigator.onLine
  startWV()
 }
 parent.postMessage(location.hash,new URL(location.href).origin,[canal.port2])
}
function sairEquipe(){portaEquipe.postMessage({recurso:'sair'})}
async function carregarCatalogo(){
 try{
  const {resultado,status}=await consultarEquipe('servicos')
  if(status!==200||!Array.isArray(resultado.services))return false
  services.splice(0,services.length,...resultado.services)
  return true
 }catch{return false}
}
async function salvarServico(f,i,data){
 if(localBusy)return
 const atual=services[i]
 f.dataset.id??=crypto.randomUUID()
 const id=atual?.id||f.dataset.id
 const button=f.querySelector('button')
 button.disabled=localBusy=true
 try{
  const {status,resultado}=await consultarEquipe('servicos',atual?'editar':'criar',{id,...data})
  if(status!==200||!resultado.services.some(s=>s.id===id))throw Error()
  // Manter os índices das reservas já exibidas ao atualizar o catálogo.
  for(const s of resultado.services){
   const antigo=services.find(x=>x.id===s.id)
   if(antigo)Object.assign(antigo,s)
   else services.push(s)
  }
  if(f.isConnected&&$('sheet').open)cfgCommit('Serviço salvo.')
  else render()
 }catch{
  f.querySelector('output').textContent='Não foi possível confirmar o serviço. Confira o nome, a duração e a conexão.'
 }finally{button.disabled=localBusy=false}
}
