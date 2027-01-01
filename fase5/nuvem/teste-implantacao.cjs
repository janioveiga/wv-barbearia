const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),{execFileSync}=require('node:child_process')
;(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium'})
 try{
 for(const width of [360,820,1366]){
  const p=await b.newPage({offline:true,viewport:{width,height:840}})
  p.setDefaultTimeout(3500)
  await p.setContent(fs.readFileSync(__dirname+'/implantacao.html','utf8'))
  await p.fill('#loja','Oficina do Corte')
  await p.fill('#dono','Alex')
  await p.fill('#cor','#ffffff');await p.fill('#faixa','#135478')
  const campos=p.locator('article input')
  for(const [i,v] of ['Corte','40','39,90'].entries())await campos.nth(i).fill(v)
  const baixar=async()=>{
   const promessa=p.waitForEvent('download')
   await p.click('[type=submit]')
   return JSON.parse(fs.readFileSync(await (await promessa).path()))
  }
  assert.equal((await baixar()).conta,'')
  await p.fill('#conta','00000000-0000-4000-8000-000000000001')
  const ficha=await baixar()
  assert.equal(ficha.cor,'#ffffff');assert.equal(ficha.faixa,'#135478');assert.equal(await p.locator('#botao').evaluate(e=>e.style.color),'black')
  assert.equal(ficha.servicos[0].valor,'39,90')
  assert(execFileSync('python3',[__dirname+'/unidade.py'],{input:JSON.stringify(ficha),encoding:'utf8'}).includes('VEGA_BASE_EXISTENTE'))
  await p.click('#adicionar')
  for(const [i,v] of ['corte','30','12'].entries())await campos.nth(i+3).fill(v)
  await p.click('[type=submit]')
  assert.match(await p.innerText('output'),/diferentes/)
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  await p.close();console.log(width,'OK')
 }
 }finally{await b.close()}
})()
