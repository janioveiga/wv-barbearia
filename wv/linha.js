// O traçado sempre conserva todos os pontos. Ao mover o seletor, só saem
// de cena os rótulos que disputariam espaço com o valor selecionado.
function metLineSelect(input) {
  const plot = input.parentElement
  const points = [...plot.querySelectorAll('.wvPoint')]
  const selected = points[input.valueAsNumber]
  points.forEach(point => {
    point.classList.toggle('chosen', point === selected)
    point.classList.remove('near')
  })
  input.setAttribute('aria-valuetext', selected.dataset.description)
  const gap = parseFloat(plot.style.getPropertyValue('--label'))
  const x = selected.offsetLeft
  for (const point of points) {
    if (point !== selected && Math.abs(point.offsetLeft - x) < gap - 1)
      point.classList.add('near')
  }
}

// Eleva o valor acima dos segmentos vizinhos. A guia liga o rótulo ao ponto.
function metLineLayout(){
 const plot=document.querySelector('.wvPlot')
 if(!plot)return
 const points=[...plot.querySelectorAll('.wvPoint')]
 const coords=points.map(p=>[p.offsetLeft,p.offsetTop])
 const radius=parseFloat(plot.style.getPropertyValue('--label'))/2
 coords.forEach(([x,y],i)=>{
   let lift=0
   for(const way of [-1,1]){
     let prevX=x,prevY=y
     for(let j=i+way;coords[j];j+=way){
       const [nx,ny]=coords[j]
       const edge=Math.min(1,(radius-Math.abs(prevX-x))/Math.max(1,Math.abs(nx-prevX)))
       lift=Math.max(lift,y-(prevY+edge*(ny-prevY)))
       if(edge<1)break
       prevX=nx
       prevY=ny
     }
   }
   points[i].style.setProperty('--lift',Math.ceil(lift)+'px')
 })
 const input=plot.querySelector('input')
 if(input)metLineSelect(input)
}

function metGraph(values, labels) {
  if (!values.length) return ''
  const last = values.length - 1
  const max = Math.max(1, ...values)
  const amounts = values.map(money)
  const hourly = labels[0].includes(':')
  const unit = hourly ? 'por faixa de horário' : 'por dia'
  const points = values.map((value,i) => [last ? i*100/last : 50,100 - 100*value/max])
  const width = Math.max(58, 8 * Math.max(...amounts.map(v=>v.length)) + 8)
  // Rótulos espaçados em telas estreitas, todos visíveis quando couberem.
  const groups = []
  for (let n = 1; n <= last; n++) {
    const step = Math.floor(last / n)
    if (groups.at(-1)?.step === step) groups.pop()
    const indices = Array.from({length:n+1}, (_,i)=>Math.round(i*last/n))
    groups.push({step, indices, min:Math.ceil(width * (1 + last / step))})
  }
  const adaptive = groups.map(({min,indices}) => `@container faturamento (min-width:${min}px){
    .wvPlot .wvPoint{--show:none}
    .wvPlot :is(${indices.map(i=>'.pt'+i).join(',')}){--show:block}
  }`).join('')
  return `<style>
    .wvTrend{container:faturamento / inline-size;padding:32px 0 35px}
    .wvPlot{height:130px;position:relative;margin-inline:calc(var(--label)/2);font-size:12px}
    .wvPlot svg{display:block;width:100%;height:100%}
    .wvPlot .wvPoint{position:absolute;width:0;height:0;--show:none;pointer-events:none}
    ${adaptive}
    .wvPlot .wvPoint.near{--show:none}
    .wvPlot .wvPoint.chosen{--show:block;z-index:1}
    .wvPoint:before{content:"";position:absolute;inset:-3.5px auto auto -3.5px;width:7px;height:7px;border-radius:50%;background:var(--ink);border:1px solid var(--bg);box-sizing:border-box}
    .wvPoint b,.wvPoint span{display:var(--show);position:absolute;white-space:nowrap;transform:translateX(-50%);line-height:18px}
    .wvPoint b::after{content:"";position:absolute;left:50%;top:100%;height:var(--lift,0px);border-left:1px dotted var(--border)}
    .wvPoint b{bottom:calc(7px + var(--lift,0px));padding:1px 4px;background:var(--bg);border-radius:4px}
    .wvPoint span{top:calc(var(--below) + 10px);color:var(--muted)}
    .wvPoint.chosen b{background:var(--ink);color:var(--bg)}
    .wvPoint.chosen span{font-weight:700;color:var(--ink)}
    .wvPoint.chosen:before{box-shadow:0 0 0 2px var(--ink)}
    .wvPoint.chosen:after{content:"";position:absolute;top:7px;height:max(0px,var(--below) - 5px);border-left:1px dashed var(--border)}
    .wvPlot .wvCursor{position:absolute;inset:-30px auto auto -8px;width:calc(100% + 16px);max-width:none;height:calc(100% + 62px);margin:0;padding:0;border:0;cursor:ew-resize;opacity:0;z-index:2;touch-action:pan-y}
    .wvPlot:has(:focus-visible){outline:2px solid var(--ink);outline-offset:6px}
    .wvValues .between{padding:6px 0}
  </style>
  <div class="wvTrend"><div class="wvPlot" style="--label:${width}px">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${[0,50,100].map(y=>`<path d="M0 ${y}h100" stroke="var(--line)" vector-effect="non-scaling-stroke" stroke-dasharray="4 5"/>`).join('')}
      <polyline fill="none" points="${points.map(p=>p.join(',')).join(' ')}" stroke="var(--ink)" stroke-linejoin="round" stroke-width="2" vector-effect="non-scaling-stroke"/>
    </svg>
    ${points.map(([x,y],i)=>`<div aria-hidden="true" class="wvPoint pt${i}${i===last?' chosen':''}" style="left:${x}%;top:${y}%;--below:${(100-y)*1.3}px" data-description="${esc(labels[i])} · ${amounts[i]}">
      <b>${amounts[i]}</b><span>${esc(labels[i])}</span></div>`).join('')}
    ${last?`<input class="wvCursor" type="range" min="0" max="${last}" value="${last}" aria-label="Faturamento ${unit}" aria-valuetext="${esc(labels[last])} · ${amounts[last]}" oninput="metLineSelect(this)">`:''}
  </div></div>
  <details class="wvValues"><summary>Ver valores ${unit}</summary>${labels.map((l,i)=>`<div class="between"><span>${esc(l)}</span><b>${amounts[i]}</b></div>`).join('')}</details>`
}

// Recalcular os vizinhos visíveis após girar o celular.
window.addEventListener('resize',metLineLayout)
