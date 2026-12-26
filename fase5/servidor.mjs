import {createServer} from 'node:http'
import {randomUUID} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {once} from 'node:events'
import {banco} from './banco.mjs'

const categorias=['Aluguel','Água e energia','Internet','Produtos','Equipamentos','Manutenção','Impostos','Outras despesas']
const campos=(obj,nomes)=>obj && Object.keys(obj).sort().join(',')===nomes
const dataBrasil=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date())
const dinheiro=valor=>typeof valor==='number'&&Number.isFinite(valor)&&valor>0&&valor<1e7&&Math.round(valor*100)/100===valor
const idValido=id=>typeof id==='string'&&/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/.test(id)
function eqContactKey(raw){
 const text=raw.trim().toLowerCase()
 if(text.includes('@')){
   const [local,domain,...rest]=text.split('@')
   return !rest.length&&local.length<=64&&/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*$/.test(local)&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)?text:''
 }
 if(!/^\+?[\d ()-]+$/.test(text))return ''
 const digits=text.replace(/\D/g,'')
 const national=digits.length>=12&&digits.startsWith('55')?digits.slice(2):digits
 if(text.startsWith('+')&&digits===national)return ''
 return /^[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/.test(national)?'+55'+national:''
}
const dataValida=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date
// A data já representa o dia civil da loja. Evita deslocá-la pelo fuso do servidor.
const expediente=(turno,date)=>turno.week?turno.week[new Date(date).getUTCDay()]:turno
function horarioReservavel({date,time,service},turno){
  const dias=(Date.parse(date)-Date.parse(dataBrasil()))/86400000
  const inicio=Number(time.slice(0,2))*60+Number(time.slice(3))
  // Mesmo catálogo e relógio de demonstração da tela. A loja fechada aceita reservas.
  const fim=inicio+[40,30,30,60][service]+turno.prep
  const dia=expediente(turno,date)
  return !!dia&&dias>=0&&dias<=60&&inicio>=dia.start&&fim<=dia.end&&
    (inicio-dia.start)%turno.step===0&&dias*1440+inicio>=830+turno.lead
}
function validar(acao,dados){
  if(acao==='turno'){
    const {week,...padrao}=dados||{}
    if(!campos(padrao,'cancel,end,lead,prep,start,step')||!Object.values(padrao).every(Number.isInteger))return null
    const {start,end,step,prep,lead,cancel}=padrao
    if(week!==undefined){
      const valido=d=>d===null||(campos(d,'end,start')&&Number.isInteger(d.start)&&Number.isInteger(d.end)&&
        d.start>=0&&d.end<1440&&d.end-d.start>=60+prep)
      if(!Array.isArray(week)||week.length!==7||!week.some(Boolean)||!week.every(valido))return null
    }
    return start>=0&&end<1440&&end-start>=60+prep&&step>=1&&step<=120&&prep>=0&&prep<=120&&
      lead>=0&&lead<=10080&&cancel>=0&&cancel<=168?dados:null
  }
  if(acao==='desbloquear')return campos(dados,'id')&&idValido(dados.id)?dados:null
  if(acao==='bloquear'){
    if(!campos(dados,'date,end,id,start'))return null
    const {id,date,start,end}=dados
    if(!idValido(id)||!dataValida(date)||!Number.isInteger(start)||!Number.isInteger(end))return null
    const dias=(Date.parse(date)-Date.parse(dataBrasil()))/86400000
    return dias>=0&&dias<=60&&start>=0&&start<end&&end<1440&&(dias!==0||start>=830)?dados:null
  }
  if(acao==='criar'||acao==='alterar'){
    const novo=acao==='criar'
    if(!campos(dados,'client,date,id,paid,service,status,time'+(novo?'':',version')))return null
    const {id,client,date,time,status,paid,service,version}=dados
    if(!idValido(id)||!idValido(client)||(!novo&&!idValido(version)))return null
    if(![0,1,2,3].includes(service)||!dataValida(date)||typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return null
    if(!['agendado','iniciado','concluido','falta','cancelado'].includes(status)||typeof paid!=='boolean'||(paid&&status!=='concluido'))return null
    if(date>dataBrasil()&&(paid||!['agendado','cancelado'].includes(status)))return null
    if(novo&&status!=='agendado')return null
    return dados
  }
  if(acao==='cadastrar'){
    if(!campos(dados,'contact,id,name'))return null
    const {id,name,contact}=dados
    if(!idValido(id)||typeof name!=='string'||!name.trim()||name.length>50||
       typeof contact!=='string'||contact.length>254||/[\x00-\x1f\x7f]/.test(name+contact))return null
    const chave=eqContactKey(contact)
    return chave?{id,name:name.trim().replace(/\s+/g,' '),contact:chave}:null
  }
  if(acao==='meta')return campos(dados,'goal')&&dinheiro(dados.goal)?{centavos:Math.round(dados.goal*100)}:null
  if(acao==='loja')return campos(dados,'open') && typeof dados.open==='boolean'?dados:null
  if(!campos(dados,'amount,category,date,id,item'))return null
  const {id,item,category,amount,date}=dados
  if(!idValido(id))return null
  if(typeof item!=='string'||!item.trim()||item.length>55||/[\x00-\x1f]/.test(item)||!categorias.includes(category))return null
  if(!dinheiro(amount))return null
  if(!dataValida(date))return null
  const idade=(Date.parse(dataBrasil())-Date.parse(date))/86400000
  if(idade<0||idade>65)return null
  return {id,item:item.trim(),category,centavos:Math.round(amount*100),date}
}

export async function servir(db,porta=4177){
  const chave='wv_local='+randomUUID()
  const pagina=(await readFile(new URL('../wv/index.html',import.meta.url),'utf8')).replace('<script>','<script>window.WV_LOCAL=true;')
  const servidor=createServer({requestTimeout:10000,headersTimeout:5000},async(req,res)=>{
    const resposta=(status,obj)=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(obj))
    }
    const negar=()=>resposta(403,{erro:'Acesso indisponível para este perfil.'})
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:")
    try{
      const h=req.headers
      if(h.host!==endereco||h.origin&&h.origin!==origem)return negar()
      if(req.method==='GET'&&['/','/index.html'].includes(req.url)){
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Set-Cookie':chave+'; Path=/api/; HttpOnly; SameSite=Strict'})
        return res.end(pagina)
      }
      const perfil=h['x-wv-perfil']
      if(!h.cookie?.split('; ').includes(chave))return negar()
      if(req.method==='GET'&&req.url==='/api/historico'){
        if(!['Dono','Barbeiro'].includes(perfil))return negar()
        return resposta(200,await db.historico(perfil))
      }
      if(perfil==='Cliente'&&req.url==='/api/agenda'&&req.method==='GET')
        return resposta(200,await db.ocupados())
      if(perfil==='Cliente'&&req.url==='/api/pausas'&&req.method==='GET')
        return resposta(200,await db.pausas(perfil))
      if(perfil==='Cliente'&&req.url==='/api/turno'&&req.method==='GET')
        return resposta(200,await db.turno(perfil))
      if(req.method==='GET'&&req.url.startsWith('/api/clientes?')){
        if(!['Dono','Barbeiro'].includes(perfil))return negar()
        const after=/^\/api\/clientes\?after=([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(req.url)?.[1]
        if(!after)return resposta(400,{erro:'Página inválida.'})
        return resposta(200,await db.clientes(perfil,undefined,{after}))
      }
      if(perfil!=='Dono'&&!(perfil==='Barbeiro'&&['/api/clientes','/api/agenda','/api/pausas','/api/turno'].includes(req.url)))return negar()
      const acao=({
        'GET /api/turno':'ler','PUT /api/turno':'turno',
        'GET /api/estado':'ler','PUT /api/loja':'loja','PUT /api/meta':'meta',
        'POST /api/despesas':'despesas','GET /api/clientes':'clientes','POST /api/clientes':'cadastrar',
        'GET /api/pausas':'ler','POST /api/pausas':'bloquear','DELETE /api/pausas':'desbloquear',
        'GET /api/agenda':'ler','POST /api/agenda':'criar','PUT /api/agenda':'alterar'
      })[req.method+' '+req.url]
      if(!acao)return resposta(404,{erro:'Operação indisponível.'})
      let entrada={}
      if(req.method!=='GET'){
        if(h.origin!==origem)return negar()
        if(h['content-type']?.split(';')[0]!=='application/json')return resposta(415,{erro:'Envie JSON.'})
        const partes=[]
        let tamanho=0
        for await(const parte of req){
          tamanho+=parte.length
          if(tamanho>2048)return resposta(413,{erro:'Pedido grande demais.'})
          partes.push(parte)
        }
        try{entrada=validar(acao,JSON.parse(Buffer.concat(partes).toString()))}
        catch{entrada=null}
        if(!entrada)return resposta(400,{erro:'Confira os dados informados.'})
      }
      if(req.url==='/api/turno')return resposta(200,await db.turno(perfil,acao==='turno'?entrada:undefined))
      if(req.url==='/api/pausas'){
        if(acao==='bloquear'){
          const dia=expediente(await db.turno(perfil),entrada.date)
          if(!dia||entrada.start<dia.start||entrada.end>dia.end)return resposta(400,{erro:'Escolha uma pausa dentro do turno.'})
        }
        return resposta(200,await db.pausas(perfil,acao,entrada))
      }
      if(req.url==='/api/agenda'){
        if(acao==='criar'){
          if(!horarioReservavel(entrada,await db.turno(perfil)))
            return resposta(400,{erro:'Confira a data, o horário e a antecedência.'})
          const {clients}=await db.clientes(perfil,undefined,{id:entrada.client})
          if(!clients.some(c=>c.id===entrada.client))return negar()
        }
        if(acao==='alterar'){
          const {bookings}=await db.agenda(perfil,'ler')
          const anterior=bookings.find(b=>b.id===entrada.id)
          if(!anterior||anterior.version!==entrada.version)
            return resposta(409,{erro:'A agenda mudou. Atualize para conferir a reserva.'})
          if(anterior.client!==entrada.client||anterior.service!==entrada.service)
            return resposta(400,{erro:'A pessoa e o serviço precisam ser os mesmos.'})
          const remarcou=anterior.date!==entrada.date||anterior.time!==entrada.time
          if(remarcou&&(!['agendado','iniciado'].includes(anterior.status)||entrada.status!=='agendado'||!horarioReservavel(entrada,await db.turno(perfil))))
            return resposta(400,{erro:'Confira a data, o horário e a situação da reserva.'})
        }
        return resposta(200,await db.agenda(perfil,acao,entrada))
      }
      if(acao==='clientes'||acao==='cadastrar'){
        const cadastro=acao==='cadastrar'?entrada:undefined
        const lista=await db.clientes(perfil,cadastro)
        if(cadastro&&!lista.clients.some(c=>c.id===cadastro.id&&c.name===cadastro.name&&c.contact===cadastro.contact))
          return resposta(409,{erro:'Não foi possível cadastrar. Confira o contato e tente de novo.'})
        return resposta(200,lista)
      }
      const estado=await db.consultar(acao,entrada)
      if(acao==='despesas'){
        const despesa=estado.expenses.find(d=>d.id===entrada.id)
        if(!despesa||despesa.item!==entrada.item||despesa.category!==entrada.category||
           despesa.amount!==entrada.centavos/100||despesa.date!==entrada.date)
          return resposta(409,{erro:'O lançamento já foi registrado com outros dados.'})
      }
      resposta(200,estado)
    }catch(erro){
      if(erro.status===403)return negar()
      if(erro.status===400)return resposta(400,{erro:'Confira os dados informados.'})
      if(erro.status===409)return resposta(409,{erro:'O horário ou a reserva mudou. Confira a agenda.'})
      resposta(503,{erro:'Não foi possível confirmar os dados no banco local.'})
    }
  })
  servidor.listen(porta,'127.0.0.1')
  await once(servidor,'listening')
  const endereco='127.0.0.1:'+servidor.address().port
  const origem='http://'+endereco
  return {origem,fechar:()=>new Promise(resolve=>servidor.close(resolve))}
}

if(import.meta.main){
  const db=banco()
  try{
    await db.iniciar()
    const app=await servir(db)
    console.log('Demonstração local com dados fictícios em '+app.origem)
    const parar=async()=>{await app.fechar(); await db.encerrar()}
    process.once('SIGINT',parar)
    process.once('SIGTERM',parar)
  }catch{console.error('Falha ao iniciar. Verifique o Docker, a imagem local postgres:17-alpine e a porta 4177.');process.exitCode=1}
}
