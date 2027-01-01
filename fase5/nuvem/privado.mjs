// Ponto de entrada opcional. HTTPS termina no proxy local, que controla quem pode acessar.
import {iniciar} from './servidor.mjs'
try{
 const app=iniciar(process.env,3000,{somenteEquipe:true,proxyPrivado:true})
 app.once('error',()=>{console.error('Confira a disponibilidade da porta local 3000.');process.exitCode=1})
 app.once('listening',()=>console.log('WV · Painel da equipe aguardando o servidor HTTPS local.'))
}catch{
 console.error('Confira a origem HTTPS e a configuração pública da WV.')
 process.exitCode=1
}
