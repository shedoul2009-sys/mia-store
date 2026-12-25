import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import os from 'node:os'
import vm from 'node:vm'
let base='http://127.0.0.1:8791/'
async function post(u,b={},code=200){
let r=await fetch(base+u,{method:'POST',headers:{'x-mia':'1'},body:JSON.stringify(b)})
assert.equal(r.status,code,u)
return u==='backup'?Buffer.from(await r.arrayBuffer()):r.json()
}
let [old]=await post('list')
assert.equal(old.status,'Впору')
assert.equal(old.p,1)
let img=fs.readFileSync('icon.png'),pic='data:image/png;base64,'+img.toString('base64')
const add=(size,category='Пижамы',status='')=>post('save',{title:'Вещь',size,category,status,season:'Домашнее',photo:pic,tag:pic})
await add('98–104');await add('110');await add('26','Обувь');await add('92','Пижамы','Архив');let a=await add('98')
assert.deepEqual(a.map(x=>x.status),['Мало','Архив','Примерить','На вырост','Впору','Впору'])
await post('growth',{day:'2026-02-01',cm:105})
let b=await post('list')
assert.deepEqual(b.map(x=>x.status),['Мало','Архив','Примерить','Впору','Мало','Мало'])
assert(b[0].smallAt<b[4].smallAt)
let c=await post('save',{...b[0],title:'Изменено'})
assert.equal(c[0].smallAt,a[0].smallAt)
await post('save',b[0],409)
let file=fs.mkdtempSync(os.tmpdir()+'/mia-')+'/copy.db'
fs.writeFileSync(file,await post('backup'))
let db=new DatabaseSync(file)
assert.equal(db.prepare('select count(*) n from users').get().n,0)
assert.equal(db.prepare('pragma integrity_check').get().integrity_check,'ok')
let el={},context={document:{querySelector:q=>el[q]??={}},setInterval(){},scrollTo(){},itemsData:c}
vm.runInNewContext(fs.readFileSync('index.html','utf8').split('<script>')[1].split('</script>')[0].replace(/start\(\)\s*$/,'items=itemsData;show(0);show(1,"Мало");detail(1)'),context)
assert(el['.grid'].innerHTML.indexOf('Изменено')>el['.grid'].innerHTML.indexOf('Вещь'))
console.log('OK')
