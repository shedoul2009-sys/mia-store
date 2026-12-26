'use strict'
const fs=require('node:fs'),http=require('node:http'),{DatabaseSync}=require('node:sqlite')
const {apply,blank}=require('./model')
const dir=process.env.DATA_DIR||'/data'
process.umask(0o077)
fs.mkdirSync(dir,{recursive:true})
const auth=require('./auth')(dir),db=new DatabaseSync(dir+'/market.db')
db.exec('CREATE TABLE IF NOT EXISTS state(id INTEGER PRIMARY KEY, rev INTEGER, data TEXT); CREATE TABLE IF NOT EXISTS seen(id TEXT PRIMARY KEY)')
const row=db.prepare('SELECT * FROM state WHERE id=1').get()
let state=row?JSON.parse(row.data):blank(),rev=row?.rev||0
const mark=db.prepare('INSERT OR IGNORE INTO seen VALUES (?)'),save=db.prepare('INSERT OR REPLACE INTO state VALUES(1,?,?)')
const waiting=new Set()
function write(ops){
 if(!Array.isArray(ops)||ops.length>150)throw 400
 const next=structuredClone(state)
 db.exec('BEGIN IMMEDIATE')
 try{
  for(const op of ops){
   if(typeof op?.id!=='string'||op.id.length>80)throw 400
   if(mark.run(op.id).changes)apply(next,op)
  }
  save.run(rev+1,JSON.stringify(next));db.exec('COMMIT')
 }catch(e){db.exec('ROLLBACK');throw e}
 state=next;rev++
 for(const send of waiting)send()
}
const alice=require('./alice')(db,()=>state,write)
const assets=new Map(Object.entries({'index.html':'text/html','app.js':'text/javascript','theme.js':'text/javascript','model.js':'text/javascript','catalog.js':'text/javascript','sw.js':'text/javascript','style.css':'text/css','manifest.webmanifest':'application/manifest+json','icon.png':'image/png'}))
http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
 res.setHeader('X-Content-Type-Options','nosniff')
 function reply(data,status=200){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
 try{
  const path=req.url.split('?')[0],file=path==='/'?'index.html':path.slice(1)
  if(req.method==='GET'&&assets.has(file)){
   res.setHeader('Content-Type',assets.get(file)+'; charset=utf-8');return res.end(fs.readFileSync(__dirname+'/'+file))
  }
  const hook=/^\/alice\/[a-f0-9]{64}$/.test(path)
  if(req.method!=='POST'||(!hook&&(req.headers['x-market']!=='1'||(req.headers['sec-fetch-site']&&!['none','same-origin'].includes(req.headers['sec-fetch-site'])))))throw 403
  let body=''
  req.setEncoding('utf8')
  for await(const part of req){body+=part;if(body.length>200000)throw 413}
  const b=JSON.parse(body)
  if(hook)return reply(alice.hook(path,b))
  if(path==='/alice-config'){
   if(!auth.authenticated(req))throw 401
   return reply(alice.config(b))
  }
  if(path!=='/sync')return reply(auth.handle(path,req,res,b))
  if(!auth.authenticated(req))throw 401
  if(b.ops?.length)write(b.ops)
  if(b.rev!==rev||b.ops?.length||!b.wait)return reply({rev,state})
  const clear=()=>{clearTimeout(timer);waiting.delete(send)}
  const send=()=>{clear();if(!auth.authenticated(req))return reply({},401);reply(b.rev===rev?{rev}:{rev,state})}
  const timer=setTimeout(send,17000)
  waiting.add(send);res.on('close',clear)
 }catch(e){reply({},typeof e==='number'?e:e instanceof SyntaxError||e instanceof TypeError?400:500)}
}).listen(Number(process.env.PORT||8793),'0.0.0.0')
