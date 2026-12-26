
const {DatabaseSync,backup}=require('node:sqlite'),fs=require('fs'),crypto=require('crypto'),http=require('http')
const root=process.env.DATA||'/data'
fs.mkdirSync(root,{recursive:true})
const db=new DatabaseSync(root+'/mia.db')
db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS growth(day TEXT PRIMARY KEY, cm REAL); CREATE TABLE IF NOT EXISTS items(id TEXT PRIMARY KEY, rev INTEGER, body TEXT, photo TEXT, tag TEXT); CREATE TABLE IF NOT EXISTS users(name TEXT PRIMARY KEY, salt TEXT, hash TEXT)')
const sql=q=>db.prepare(q),rand=()=>crypto.randomUUID()
const special=['Архив','Купить','Корзина']
function fit(x,cm){
 if(special.includes(x.status))return x.status
 if(x.manual)return x.manual
 if(!cm||['Обувь','Аксессуары'].includes(x.category))return 'Примерить'
 const match=String(x.size).trim().match(/^(\d{2,3})(?:\s*[-–—/]\s*(\d{2,3}))?\s*(?:см|cm)?$/i)
 if(!match)return 'Примерить'
 let low=+match[1],high=+(match[2]||low)
 if(low<50||high<low||high>200)return 'Примерить'
 if(cm>high)return 'Мало'
 return (match[2]?cm<low:cm<=high-6)?'На вырост':'Впору'
}
const height=()=>sql('select cm from growth order by day desc limit 1').get()?.cm
function classify(x,old,cm){
 x.status=fit(x,cm)
 x.importedSmall=Boolean(x.status==='Мало'&&old?.importedSmall)
 x.smallAt=x.status==='Мало'?(old?.smallAt||Date.now()):0
 return x
}
function recalc(){
 let cm=height()
 for(const r of sql('select id,body from items order by rowid').all()){
 let x=JSON.parse(r.body)
 if(!('smallAt' in x)&&['Обувь','Аксессуары'].includes(x.category)&&['Впору','Мало','На вырост'].includes(x.status))x.manual=x.status
 if(!('smallAt' in x)&&x.status==='Мало')x.importedSmall=true
 const body=JSON.stringify(classify(x,x,cm))
 if(body!==r.body)sql('update items set body=?,rev=rev+1 where id=?').run(body,r.id)
 }
}
function atomic(fn){db.exec('BEGIN IMMEDIATE');try{fn();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}
atomic(recalc)
async function snapshot(file){
 await backup(db,file)
 const copy=new DatabaseSync(file)
 try{copy.exec('PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON; DELETE FROM users; VACUUM')}finally{copy.close()}
}






const auth=require('./auth.js')(root)
const authPaths=new Set(['/auth-state','/setup','/login','/logout'])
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
check(!['cross-site','same-site'].includes(req.headers['sec-fetch-site']),403)


if(!authPaths.has(url))check(auth.authenticated(req),401)
if(/^\/(photo|tag)\/[a-f0-9-]+$/.test(url)){
let [,col,id]=url.split('/'),x=sql('select '+col+' x from items where id=?').get(id)?.x
check(x,404);return send(Buffer.from(x.split(',')[1],'base64'),x.slice(5,x.indexOf(';')))
}
check(req.method==='POST'&&req.headers['x-mia']==='1',403)

let chunks=[],size=0
for await(let c of req){check((size+=c.length)<9500000,413);chunks.push(c)}
const b=JSON.parse(Buffer.concat(chunks).toString())
if(authPaths.has(url))return send(auth.handle(url,req,res,b))















if(url==='/growth'){
if(b.day){check(/^\d{4}-\d{2}-\d{2}$/.test(b.day)&&b.cm>=30&&b.cm<=220);atomic(()=>{sql('insert or replace into growth values(?,?)').run(b.day,Number(b.cm));recalc()})}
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
const prev=old?JSON.parse(old.body):null
body.manual=['Впору','Мало','На вырост','Примерить'].includes(b.manual)&&!special.includes(body.status)?b.manual:''
classify(body,prev,height())
sql('insert into items values(?,?,?,?,?) on conflict(id) do update set rev=excluded.rev,body=excluded.body,photo=excluded.photo,tag=excluded.tag').run(id,(old?.rev||0)+1,JSON.stringify(body),img(b.photo??old?.photo??''),img(b.tag??old?.tag??''))
}else if(url==='/backup'){
let file=root+'/'+rand()+'.db'
try{await snapshot(file);res.setHeader('Content-Disposition','attachment; filename=mia.db');return send(fs.readFileSync(file),'application/octet-stream')}finally{fs.rmSync(file,{force:true})}
}else check(url==='/list',404)
send(list())
}catch(e){res.statusCode=typeof e==='number'?e:500;send(false)}
}).listen(8791)

// Optional WebDAV backup, configured only by the server owner.
let running=false
async function autoBackup(){
const config=root+'/yandex.secret',snap=root+'/nightly.tmp'
if(running||!fs.existsSync(config))return
running=true
try{
const now=new Date(),date=now.toISOString().slice(0,10)
if(fs.existsSync(root+'/last-ok')&&fs.readFileSync(root+'/last-ok','utf8')===date)return
const {login,password}=JSON.parse(fs.readFileSync(config,'utf8'))
if(!login||!password)throw Error()
await snapshot(snap)
const body=await fs.openAsBlob(snap)
const result=await fetch('https://webdav.yandex.ru/mia-closet-'+now.getUTCDay()+'.db',{method:'PUT',body,redirect:'error',signal:AbortSignal.timeout(600000),headers:{Authorization:'Basic '+Buffer.from(login+':'+password).toString('base64')}})
if(!result.ok)throw Error()
fs.writeFileSync(root+'/last-ok',date);console.log('Backup OK',date)
}catch{console.error('Yandex backup failed. Check WebDAV credentials, network and quota.')}
finally{fs.rmSync(snap,{force:true});running=false}
}
setInterval(autoBackup,3600000)
setTimeout(autoBackup,20000)