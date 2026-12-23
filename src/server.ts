import {app,tick} from './app'
app.listen(3000,'127.0.0.1',()=>console.log('http://127.0.0.1:3000/api/health'))
async function simulate(){
  try{await tick()}catch(error){console.error(error)}
  setTimeout(simulate,2500)
}
simulate()
