// Valores inteiros em centavos. As porcentagens são apresentadas com uma casa decimal.
const metPercent=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%'
const metTone=n=>n>0?'metGood':n<0?'metBad':''
const metDot=color=>`<i aria-hidden="true" class="metDot" style="background:${color}"></i>`
function metPizza(title,parts){
 const sum=parts.reduce((t,p)=>t+p[1],0)
 if(!sum)return ''
 // Distribui os décimos restantes entre as maiores frações para fechar 100%.
 const shares=parts.map(([,v])=>Math.floor(v*1000/sum))
 const missing=1000-shares.reduce((a,b)=>a+b,0)
 parts.map(([,v],i)=>({i,rest:v*1000%sum})).sort((a,b)=>b.rest-a.rest)
  .slice(0,missing).forEach(({i})=>shares[i]++)
 let angle=0
 const slices=parts.map(([label,value,color])=>{
  if(!value)return ''
  const from=angle
  angle+=2*Math.PI*value/sum
  const point=a=>[100+98*Math.sin(a),100-98*Math.cos(a)].join(' ')
  const path=value===sum?'<circle cx="100" cy="100" r="98"/>':
   `<path d="M100 100 L${point(from)} A98 98 0 ${value>sum/2?1:0} 1 ${point(angle)} Z"/>`
  return `<g fill="${color}" stroke="var(--bg)" stroke-width="2"><title>${esc(label)} · ${money(value/100)}</title>${path}</g>`
 }).join('')
 return `<div class="metPizza">
 <svg role="img" aria-label="${esc(title)}" viewBox="0 0 200 200">${slices}</svg>
 <ul>${parts.map(([label,value,color],i)=>`<li>
 <span>${metDot(color)}${esc(label)}</span><small>${metPercent(shares[i]/10)}</small>
 <strong>${money(value/100)}</strong></li>`).join('')}</ul></div>`
}
function metVisitSummary(count,income){
 return `<div class="metVisit"><div class="between"><span>Atendimentos concluídos</span><b>${count}</b></div>
 <div class="between"><span>Ticket médio</span><b>${count?money(income/count):'—'}</b></div></div>`
}
function metBalance(income,cost,count){
 const revenue=Math.round(income*100), spent=Math.round(cost*100), net=revenue-spent
 const loss=net<0
 const parts=loss?[['Coberto pelo faturamento',revenue,'var(--metBlue)'],['Prejuízo',-net,'var(--metRed)']]:
 [['Lucro',net,'var(--metGreen)'],['Despesas',spent,'var(--metRed)']]
 return `<section class="panel metBalance">
 <div class="eyebrow">${loss?'Prejuízo':net?'Lucro':'Resultado'} do período</div>
 <h2 class="${metTone(net)}">${money(net/100)}</h2>
 <p class="muted">${loss?'As despesas superaram o faturamento.':revenue?'Margem de lucro de '+metPercent(100*net/revenue):'Nenhum valor registrado no período.'}</p>
 ${metPizza(loss?'Composição das despesas':'Divisão do faturamento',parts)}
 ${revenue||spent?`<div class="between metTotal"><span>${loss?'Despesas totais':'Faturamento total'}</span><b>${money(Math.max(revenue,spent)/100)}</b></div>`:''}
 ${metVisitSummary(count,income)}</section>`
}
function metBreakdown(expenses,cost){
 const colors=['#5381d8','#45a99a','#9683cb','#eba956','#cc7a91','#8b9da7','#a4b95d','#bf835c']
 const groups=metCategories.map((category,i)=>[category,expenses.filter(e=>e.category===category).reduce((n,e)=>n+Math.round(e.amount*100),0),colors[i]])
  .filter(([,v])=>v).sort((a,b)=>b[1]-a[1])
 return `<section class="panel metCosts"><div class="between"><h2>Despesas por categoria</h2><strong>${money(cost)}</strong></div>
 ${groups.length?metPizza('Distribuição das despesas',groups):'<p class="muted">Nenhuma despesa neste período.</p>'}
 ${groups.length?`<details id="metCategories"><summary>Ver lançamentos por categoria</summary>
 ${groups.map(([name,total])=>`<div class="between"><b>${esc(name)}</b><b>${money(total/100)}</b></div>
 ${expenses.filter(e=>e.category===name).map(e=>`<div class="between muted"><span>${esc(e.item)}</span><span>${money(e.amount)}</span></div>`).join('')}`).join('')}</details>`:''}
 ${metExpenseHistory(expenses)}
 <button class="primary" onclick="metExpense()">Registrar despesa</button></section>`
}
function metTrend(now,previous,start,end){
 const delta=Math.round((now-previous)*100)/100
 const description=start===end?metDateLabel(start):metDateLabel(start)+' a '+metDateLabel(end)
 const change=delta===0?'Sem variação':(delta>0?'+':'−')+(previous?metPercent(Math.abs(delta)*100/previous):money(Math.abs(delta)))
 return `<p class="muted metTrend"><b class="${metTone(delta)}">${change}</b> em relação a ${description} · ${money(previous)}</p>`
}
function metVisitors(n,repeat){
 const fresh=n?Math.round(1000*(n-repeat)/n):0
 const row=(label,count,color,share)=>`<div class="between"><span>${metDot(color)}${label}</span><b>${count}${n?' · '+metPercent(share/10):''}</b></div>`
 return `<div class="metVisitors">
 ${row('Clientes novos',n-repeat,'var(--metBlue)',fresh)}${row('Clientes recorrentes',repeat,'var(--metGray)',1000-fresh)}
 ${n?metBar(100*(n-repeat)/n,'var(--metBlue)'):'<p class="muted">Nenhum cliente atendido neste período.</p>'}</div>`
}
