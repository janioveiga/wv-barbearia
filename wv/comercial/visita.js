;(()=>{
 const capa=$('capaWV'), guia=$('visitaWV'), passo=$('passoWV')
 const exemplo=bookings.find(b=>b.day===0&&b.time==='14:00')
 let livre=false,houvePendencia=false
 function hoje(){role='Dono';metPeriod='Hoje';go(3)}
 function orientar(){
  const concluido=exemplo.status==='Concluído'
  if(concluido&&!exemplo.paid)houvePendencia=true
  const emMetricas=role==='Dono'&&page===3&&metPeriod==='Hoje'
  let titulo,frase,acao
  if(livre||!concluido&&!active(exemplo)){
   titulo='Exploração livre';frase='Use apenas dados fictícios. Troque de perfil para conhecer a reserva pelo cliente.'
   acao=['Ver o exemplo',()=>{if(exemplo.status==='Agendado'){livre=false;role='Dono';go(0)}else location.reload()}]
  }else if(!concluido){
   titulo='01 / O atendimento';frase='Rafael terminou o corte de '+money(exemplo.price)+'. Toque em Concluir e escolha “Ainda não recebi”.'
   acao=['Concluir',()=>finish(exemplo.id)]
  }else if(!emMetricas){
   titulo=exemplo.paid?'03 / Pagamento registrado':'02 / Pagamento pendente'
   frase=exemplo.paid?'Confira quanto entrou no caixa.':'O serviço conta no faturamento. Confira o que falta receber.'
   acao=['Ver números de hoje',hoje]
  }else if(!exemplo.paid){
   titulo='02 / A receber';frase='Confira a diferença entre faturamento e valor recebido. Agora Rafael pagou. Abra a ficha e toque em “Registrar recebimento”.'
   acao=['Abrir ficha das 14h',()=>detail(exemplo.id)]
  }else{
   titulo='03 / Pagamento registrado';frase=houvePendencia?'O valor recebido aumentou sem contar o corte duas vezes. Como você confere isso hoje na sua barbearia?':'O corte já foi pago. Compare o faturamento e o valor recebido. Para simular uma pendência, reinicie.'
   acao=['Explorar o sistema',()=>{livre=true;go(0)}]
  }
  const rotulo=document.createElement('b')
  rotulo.textContent=titulo
  guia.firstElementChild.replaceChildren(rotulo,frase)
  passo.textContent=acao[0]
  passo.onclick=acao[1]
 }
 const desenhar=render
 render=function(){desenhar();orientar()}
 function abrir(modo){livre=modo;capa.hidden=true;guia.hidden=false;startWV();scrollTo(0,0);passo.focus({preventScroll:true})}
 $('comecarWV').onclick=()=>abrir(false)
 $('livreWV').onclick=()=>abrir(true)
 $('reiniciarWV').onclick=()=>location.reload()
})()
