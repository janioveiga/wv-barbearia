const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm')
const s=fs.readFileSync(__dirname+'/index.html','utf8')
class Elemento{
 children=[]
 append(el){this.children.push(el)}
 get firstChild(){return this.children[0]}
 replaceChildren(){this.children=[]}
 setAttribute(k,v){this[k]=v}
 click(){this.onclick()}
 focus(){}
 classList={toggle:()=>{},contains:()=>false}
}
const ids=Object.fromEntries([...s.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new Elemento()]))
for(const [,h] of s.matchAll(/href="([^"]+)"/g)){
 if(h.startsWith('#'))assert(ids[h.slice(1)])
 if(h.startsWith('https:')){
 const u=new URL(h)
 assert.equal(u.host,'wa.me')
 assert.equal(u.pathname,'/5538999336404')
 assert(u.searchParams.get('text').includes('14 dias'))
 }
}
vm.runInNewContext(s.split('<script>')[1].split('</script>')[0],{document:{getElementById:id=>ids[id],createElement:()=>new Elemento(),addEventListener(){}}})
assert.equal(ids.tabs.children.length,8)
for(const b of ids.tabs.children){
 b.click()
 assert.match(ids.abrir.href,/^painel.html#(agenda|reserva|clientes|barbeiro|metricas|ajustes|feedback)$/)
 assert.equal(ids.tabs.children.filter(x=>x['aria-pressed']).length,1)
}
for(const i of [0,0,0,1,0,2,0])ids.opcoes.children[i].click()
assert.match(ids.conversa.innerHTML,/Rafael/)
console.log('OK • 8 áreas, links internos, WhatsApp comercial e diálogo simulado')
