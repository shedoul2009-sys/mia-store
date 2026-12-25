import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import os from 'node:os'
let base='http://127.0.0.1:8791/',cookies={}
async function post(k,u,b={},code=200){
let r=await fetch(base+u,{method:'POST',headers:{cookie:cookies[k]||'','x-mia':'1'},body:JSON.stringify(b)})
assert.equal(r.status,code,u)
if(r.headers.has('set-cookie'))cookies[k]=r.headers.get('set-cookie').split(';')[0]
return u==='backup'?Buffer.from(await r.arrayBuffer()):r.json()
}
await post(1,'list',{},401)
await post(1,'login',{name:'1',code:'test',pass:'aaaaaaaaaaa',second:'bbbbbbbbbbb'})
await post(2,'login',{name:'2',pass:'bbbbbbbbbbb'})
let img=fs.readFileSync('icon.png'),pic='data:image/png;base64,'+img.toString('base64')
let [x]=await post(1,'save',{title:'Куртка',status:'Впору',photo:pic,tag:pic})
assert.deepEqual((await post(2,'list'))[0],x)
for(let c of ['photo','tag'])assert.deepEqual(Buffer.from(await (await fetch(base+c+'/'+x.id,{headers:{cookie:cookies[2]}})).arrayBuffer()),img)
x.status='Мало'
await post(2,'save',x);await post(1,'save',x,409)
await post(1,'growth',{day:'2026-12-25',cm:105})
let file=fs.mkdtempSync(os.tmpdir()+'/mia-')+'/copy.db'
fs.writeFileSync(file,await post(2,'backup'))
let db=new DatabaseSync(file)
console.log(db.prepare('pragma integrity_check').get(),db.prepare('select rev,body,length(photo),length(tag) from items').get(),db.prepare('select * from growth').get())
