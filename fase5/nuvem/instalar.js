const instalar=document.getElementById('instalar')
const ajuda=document.getElementById('ajuda-instalar')
let convite
function instalado(){
 return matchMedia('(display-mode: standalone)').matches||navigator.standalone
}
if(instalar&&window.isSecureContext&&!instalado()){
 instalar.hidden=false
 addEventListener('beforeinstallprompt',ev=>{
  ev.preventDefault()
  convite=ev
  ajuda.hidden=true
 })
 instalar.onclick=async()=>{
  if(convite){
   const evento=convite
   convite=null
   try{await evento.prompt();return}catch{}
  }
  ajuda.hidden=!ajuda.hidden
  instalar.setAttribute('aria-expanded',String(!ajuda.hidden))
 }
 addEventListener('appinstalled',()=>{instalar.hidden=ajuda.hidden=true})
}
