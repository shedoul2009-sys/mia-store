const {DatabaseSync,backup}=require('node:sqlite'),fs=require('fs'),crypto=require('crypto'),http=require('http')
const root=process.env.DATA||'/data'
fs.mkdirSync(root,{recursive:true})
const db=new DatabaseSync(root+'/mia.db')
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS growth(day TEXT PRIMARY KEY, cm REAL); CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, rev INTEGER, body TEXT, photo TEXT, tag TEXT); CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, salt TEXT, hash TEXT)')
const sql=q=>db.prepare(q), users=()=>sql('select count(*) n from users').get().n
const rand=()=>crypto.randomBytes(24).toString('hex'),hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex')
const key=process.env.SETUP||rand()
if(!users()&&!process.env.SETUP) console.log('Setup code:',key)
const sessions=new Map()
let tries=0
setInterval(()=>{tries=0;for(let [k,v] of sessions)if(v<Date.now())sessions.delete(k)},60000)
const assets={'/':'index.html','/icon.png':'icon.png','/manifest.webmanifest':'manifest.webmanifest'}
const list=()=>sql("select id,rev,body,length(photo)>0 p,length(tag)>0 t from items order by rowid desc").all().map(({body,...x})=>({...JSON.parse(body),...x}))
function check(ok,status=400){if(!ok)throw status}
function img(x){check(typeof x==='string'&&x.length<4500000&&(!x||/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(x)));return x}
http.createServer(async(req,res)=>{
res.setHeader('Cache-Control','private,no-store')
res.setHeader('X-Content-Type-Options','nosniff')
res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'")
function send(x,type='application/json'){res.setHeader('Content-Type',type);res.end(type==='application/json'?JSON.stringify(x):x)}
try{
let url=req.url.split('?')[0]
if(Object.hasOwn(assets,url))return send(fs.readFileSync(__dirname+'/'+assets[url]),url==='/'?'text/html; charset=utf-8':url==='/icon.png'?'image/png':'application/manifest+json')
let sid=req.headers.cookie?.match(/(?:^|; *)mia=([a-f0-9]+)/)?.[1]
let auth= sessions.get(sid)>Date.now()
if(url==='/state')return send({setup:!users(),auth})
if(auth&&/^\/(photo|tag)\/[a-f0-9-]+$/.test(url)){
let [,col,id]=url.split('/'),x=sql('select '+col+' x from items where id=?').get(id)?.x
check(x,404);return send(Buffer.from(x.split(',')[1],'base64'),x.slice(5,x.indexOf(';')))
}
check(req.method==='POST'&&req.headers['x-mia']==='1',403)
check(auth||url==='/login',401)
let chunks=[],size=0
for await(let c of req){check((size+=c.length)<9500000,413);chunks.push(c)}
const b=JSON.parse(Buffer.concat(chunks).toString())
if(url==='/login'){
check(++tries<=15,429)
if(!users()){
check(b.code===key,403)
check([b.pass,b.second].every(p=>typeof p==='string'&&p.length>=10)&&b.pass!==b.second)
db.exec('BEGIN')
try{for(let [n,p] of [['1',b.pass],['2',b.second]]){let s=rand();sql('insert into users values(?,?,?)').run(n,s,hash(p,s))}db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
}
let u=sql('select * from users where name=?').get(b.name)
check(u&&hash(b.pass,u.salt)===u.hash,403)
sid=rand();sessions.set(sid,Date.now()+2592000000)
res.setHeader('Set-Cookie','mia='+sid+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000'+(req.headers['x-forwarded-proto']==='https'?'; Secure':''))
return send(true)
}
if(url==='/logout'){sessions.delete(sid);return send(true)}
if(url==='/growth'){
if(b.day){check(/^\d{4}-\d{2}-\d{2}$/.test(b.day)&&b.cm>=30&&b.cm<=220);sql('insert or replace into growth values(?,?)').run(b.day,Number(b.cm))}
return send(sql('select * from growth order by day desc').all())
}
if(url==='/save'){
const id=b.id||crypto.randomUUID(),old=sql('select * from items where id=?').get(id)
check(b.id?old&&old.rev===b.rev:!old,409)
const body={}
for(const k of 'title brand size season category status price link note date'.split(' ')){
body[k]=String(b[k]??'').trim();check(body[k].length<=3000)
}
check(body.title&&(!body.link||/^https?:\/\//i.test(body.link)))
sql('insert or replace into items values(?,?,?,?,?)').run(id,(old?.rev||0)+1,JSON.stringify(body),img(b.photo??old?.photo??''),img(b.tag??old?.tag??''))
}else if(url==='/backup'){
let file=root+'/'+rand()+'.db'
try{await backup(db,file);res.setHeader('Content-Disposition','attachment; filename=mia.db');return send(fs.readFileSync(file),'application/octet-stream')}finally{fs.rmSync(file,{force:true})}
}else check(url==='/list',404)
send(list())
}catch(e){res.statusCode=typeof e==='number'?e:500;send(false)}
}).listen(8791)

// Optional WebDAV backup, configured only by the server owner.
let running=false
async function autoBackup(){
const config=root+'/yandex.secret',snap=root+'/nightly.tmp'
if(running||!users()||!fs.existsSync(config))return
running=true
try{
const now=new Date(),date=now.toISOString().slice(0,10)
if(fs.existsSync(root+'/last-ok')&&fs.readFileSync(root+'/last-ok','utf8')===date)return
const {login,password}=JSON.parse(fs.readFileSync(config,'utf8'))
if(!login||!password)throw Error()
await backup(db,snap)
const body=await fs.openAsBlob(snap)
const result=await fetch('https://webdav.yandex.ru/mia-closet-'+now.getUTCDay()+'.db',{method:'PUT',body,redirect:'error',signal:AbortSignal.timeout(600000),headers:{Authorization:'Basic '+Buffer.from(login+':'+password).toString('base64')}})
if(!result.ok)throw Error()
fs.writeFileSync(root+'/last-ok',date);console.log('Backup OK',date)
}catch{console.error('Yandex backup failed. Check WebDAV credentials, network and quota.')}
finally{fs.rmSync(snap,{force:true});running=false}
}
setInterval(autoBackup,3600000)
setTimeout(autoBackup,20000)
