import {iniciar} from './servidor.mjs'
import {readFile} from 'node:fs/promises'
const config=JSON.parse(await readFile(new URL('./publico.json',import.meta.url),'utf8'))
const app=iniciar(config,3000,{somenteEquipe:true})
app.on('error',()=>{console.error('Não foi possível iniciar. Confira se a porta 3000 já está ocupada.');process.exitCode=1})
app.once('listening',()=>console.log('WV Barbearia · Abra http://localhost:3000/ no navegador. Mantenha esta janela aberta.'))
