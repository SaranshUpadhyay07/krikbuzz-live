import assert from 'node:assert/strict'
import request from 'supertest'
import {createRequire} from 'node:module'
import 'tsx/cjs'
process.env.TEST_DB='1'
process.env.DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:55433/postgres?connection_limit=1'
process.env.JWT_SECRET='x'.repeat(48)
await import('./local.mjs')
const require=createRequire(import.meta.url)
const {app,db,tick}=require('./src/app.ts')
const {deliver,start}=require('./src/game.ts')
try{
  let s={...start,legal:5}
  for(const outcome of ['wd','nb']) s=deliver(s,outcome).state
  assert.equal(s.legal,5)
  assert.equal(s.total,2)
  assert.equal(deliver(s,4).overs,'1.0')
  assert.equal(deliver(s,'W').state.wickets,0)
  assert.equal(deliver({...start,legal:120,total:99},1).state.target,100)
  assert.equal(deliver({...start,innings:2,target:2,total:2},1).state.game,2)
  const api=request(app)
  await api.get('/api/health').expect(200,{status:'ok'})
  const body={email:'test@example.com',password:'test-pass',name:'Sam',admin:true}
  const signup=await api.post('/api/auth/signup').send(body).expect(200)
  assert.equal(signup.body.user.role,'fan')
  await api.post('/api/auth/signup').send(body).expect(409)
  const login=await api.post('/api/auth/login').send(body).expect(200)
  const path='/api/matches/demo/'
  const simulate=()=>api.post(path+'simulate').set('Authorization','Bearer '+login.body.token)
  await simulate().expect(403)
  await db.user.update({where:{email:body.email},data:{admin:true}})
  await simulate().expect(200)
  await tick()
  await tick()
  const replay=await api.get(path+'balls?since=1').expect(200)
  assert.deepEqual(replay.body.balls.map(b=>b.seq),[2,3])
  console.log('Scoring, auth, permissions and replay passed')
  process.exit(0)
}catch(e){console.error(e);process.exit(1)}
