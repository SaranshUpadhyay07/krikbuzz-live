import 'dotenv/config'
import express from 'express'
import { PrismaClient, Prisma } from '@prisma/client'
import jwt from 'jsonwebtoken'
import argon from 'argon2'
import {deliver,start} from './game'
export const db = new PrismaClient()
export const app = express()
const secret = process.env.JWT_SECRET || ''
if(secret.length<32) throw Error('Set JWT_SECRET')
app.use(express.json({limit:'8kb'}))
app.get('/api/health', (_,res)=>res.json({status:'ok'}))

for(const action of ['signup','login']){
  app.post('/api/auth/'+action, async(req,res)=>{
    const {email,password,name}=req.body??{}
    if(typeof email!=='string'|| !/^\S+@\S+\.\S+$/.test(email)||typeof password!=='string'||password.length<8||
       (action==='signup' && (typeof name!=='string'||!name.trim()))) return res.sendStatus(400)
    const key=email.toLowerCase()
    try{
      const user=action==='signup'
        ? await db.user.create({data:{email:key,name:name.trim(),hash:await argon.hash(password,{type:argon.argon2id})}})
        : await db.user.findUnique({where:{email:key}})
      if(!user || (action==='login' && !await argon.verify(user.hash,password))) return res.sendStatus(401)
      res.json({token:jwt.sign({sub:String(user.id)},secret,{expiresIn:'8h'}),
        user:{id:user.id,name:user.name,email:key,role:user.admin?'admin':'fan'}})
    }catch(e){
      if(e instanceof Prisma.PrismaClientKnownRequestError && e.code==='P2002') return res.sendStatus(409)
      throw e
    }
  })
}
const matchId='demo'
const latest=()=>db.ball.findFirst({where:{matchId},orderBy:{seq:'desc'}})
export function tick(){
  return db.$transaction(async tx=>{
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(9021)`
    const last=await tx.ball.findFirst({where:{matchId},orderBy:{seq:'desc'}})
    const data=deliver((last?.data as {state:typeof start}|undefined)?.state)
    return tx.ball.create({data:{matchId,data}})
  })
}
function message(row:{seq:number,data:Prisma.JsonValue}){
  return {type:'ball',matchId,seq:row.seq,...row.data as object}
}
app.get('/api/matches',async(_,res)=>{
  const row=await latest()
  res.json({matches:[{id:matchId,latest:row?message(row):null}]})
})
app.get('/api/matches/demo/balls',async(req,res)=>{
  const since=Number(req.query.since??0)
  if(!Number.isSafeInteger(since)||since<0||since>2147483647)return res.sendStatus(400)
  const rows=await db.ball.findMany({where:{matchId,seq:{gt:since}},orderBy:{seq:'asc'}})
  res.json({balls:rows.map(message)})
})
app.post('/api/matches/demo/simulate',async(req,res)=>{
  let id:number
  try{
    const token=req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]||''
    id=Number(jwt.verify(token,secret).sub)
  }catch{return res.sendStatus(401)}
  const user=await db.user.findUnique({where:{id}})
  if(!user?.admin)return res.sendStatus(403)
  res.json(message(await tick()))
})
