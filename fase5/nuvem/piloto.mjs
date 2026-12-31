// Ativação explícita do piloto no computador de testes. Não aplica SQL nem inicia o WhatsApp.
import {iniciar} from './servidor.mjs'
export function piloto(env,porta=3000){
 return iniciar({...env,WV_MFA:'sim'},porta,{acesso:true,cadastro:true,equipe:true,feedback:true,avisos:env.WV_PREFERENCIAS_WHATSAPP==='sim'})
}
if(import.meta.main){
 try{
  const app=piloto(process.env)
  app.on('error',()=>{console.error('Confira se a porta 3000 está disponível.');process.exitCode=1})
  app.once('listening',()=>console.log('Piloto WV · Equipe em http://127.0.0.1:3000/ e clientes em http://127.0.0.1:3000/cliente · Use apenas dados fictícios.'))
 }catch{
  console.error('Confira SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY do ambiente de testes.')
  process.exitCode=1
 }
}
