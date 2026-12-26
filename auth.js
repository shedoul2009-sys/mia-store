const fs=require('node:fs'), crypto=require('node:crypto'), {DatabaseSync}=require('node:sqlite')
module.exports=function(root){
 const file=root+'/market-auth.db',codeFile=root+'/auth-setup-code'
 const db=new DatabaseSync(file);fs.chmodSync(file,0o600)
 db.exec('CREATE TABLE IF NOT EXISTS password(id INTEGER PRIMARY KEY CHECK(id=1),salt TEXT NOT NULL,hash TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,expires INTEGER NOT NULL)')
 const q=sql=>db.prepare(sql),configured=()=>!!q('select id from password').get()
 if(!configured()&&!fs.existsSync(codeFile))fs.writeFileSync(codeFile,crypto.randomBytes(18).toString('hex'),{mode:0o600,flag:'wx'})
 if(configured())fs.rmSync(codeFile,{force:true})
 const hash=t=>crypto.createHash('sha256').update(t).digest('hex')
 const valid=(a,b)=>typeof a==='string'&&typeof b==='string'&&crypto.timingSafeEqual(Buffer.from(hash(a),'hex'),Buffer.from(hash(b),'hex'))
 const digest=(pass,salt)=>crypto.scryptSync(pass,salt,64).toString('hex')
 const day=86400000, cookie='market_session'
 let attempts=[]
 function limit(){
  const now=Date.now();attempts=attempts.filter(t=>now-t<300000)
  if(attempts.length>=8)throw 429
  attempts.push(now)
 }
 function transport(req){
  // Origin reflects the browser's external URL even when the reverse proxy uses HTTP.
  try{
   const u=new URL(req.headers.origin||((req.headers['x-forwarded-proto']==='https'?'https':'http')+'://'+req.headers.host))
   const h=u.hostname
   const local=h==='localhost'||h==='umbrel.local'||/^127\.|^10\.|^192\.168\.|^172\.(1[6-9]|2[0-9]|3[01])\./.test(h)||h==='[::1]'
   return {secure:u.protocol==='https:',local,allowed:u.protocol==='https:'||(u.protocol==='http:'&&local)}
  }catch{return {allowed:false}}
 }
 function token(req){return (req.headers.cookie||'').match(/(?:^|;\s*)market_session=([a-f0-9]{64})(?:;|$)/)?.[1]}
 function authenticated(req){
  const t=token(req);return !!(t&&q('select hash from sessions where hash=? and expires>?').get(hash(t),Date.now()))
 }
 function setCookie(res,t,secure,maxAge){
  res.setHeader('Set-Cookie',cookie+'='+t+'; Path=/; HttpOnly; SameSite=Strict'+(secure?'; Secure':'')+(maxAge===null?'':'; Max-Age='+maxAge))
 }
 function handle(url,req,res,b){
  const tr=transport(req)
  if(url==='/auth-state')return {configured:configured(),authenticated:authenticated(req)}
  if(url==='/logout'){
   const t=token(req);if(t)q('delete from sessions where hash=?').run(hash(t))
   setCookie(res,'',tr.secure,0);return {ok:true}
  }
  if(url!=='/login'&&url!=='/setup')throw 404
  if(!tr.allowed)throw 426
  limit()
  if(typeof b.pass!=='string'||b.pass.length>256)throw 400
  if(url==='/setup'){
   if(configured())throw 409
   if(!tr.local)throw 403
   if(b.pass.length<12||b.pass!==b.second)throw 400
   const expected=fs.readFileSync(codeFile,'utf8').trim()
   if(!valid(b.code,expected))throw 403
   const salt=crypto.randomBytes(24).toString('hex')
   q('insert into password values(1,?,?)').run(salt,digest(b.pass,salt))
   fs.rmSync(codeFile,{force:true})
  }else{
   const row=q('select salt,hash from password where id=1').get()
   if(!row||!valid(digest(b.pass,row.salt),row.hash))throw 403
  }
  attempts=[]
  const t=crypto.randomBytes(32).toString('hex'),ttl=b.remember===true?90*day:12*3600000
  q('delete from sessions where expires<=?').run(Date.now())
  const old=token(req);if(old)q('delete from sessions where hash=?').run(hash(old))
  q('insert into sessions values(?,?)').run(hash(t),Date.now()+ttl)
  setCookie(res,t,tr.secure,b.remember===true?ttl/1000:null)
  return {ok:true}
 }
 return {handle,authenticated}
}
