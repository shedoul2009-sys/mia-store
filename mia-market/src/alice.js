'use strict'
const crypto=require('node:crypto'),base=require('./catalog'),{key}=require('./model')
const forms={
 'молока':'Молоко','молочко':'Молоко','хлеба':'Хлеб','сыра':'Сыр','кефира':'Кефир','масло':'Масло сливочное','сливочное масло':'Масло сливочное','яиц':'Яйца','яйцо':'Яйца','картошку':'Картофель','картошки':'Картофель','картошка':'Картофель','картофеля':'Картофель','курицу':'Курица','курицы':'Курица','яблок':'Яблоки','яблоко':'Яблоки','бананов':'Бананы','банан':'Бананы','помидоров':'Помидоры','помидор':'Помидоры','томаты':'Помидоры','огурцов':'Огурцы','огурец':'Огурцы','воды':'Вода','воду':'Вода','сметану':'Сметана','морковку':'Морковь','лука':'Лук','сахара':'Сахар','риса':'Рис','гречки':'Гречка','гречку':'Гречка','макарон':'Макароны','кофе':'Кофе','чай':'Чай','чая':'Чай','творога':'Творог','йогурта':'Йогурт','яблока':'Яблоки','банана':'Бананы'
}
const numbers={'один':'1','одну':'1','одна':'1','два':'2','две':'2','три':'3','четыре':'4','пять':'5','шесть':'6','семь':'7','восемь':'8','девять':'9','десять':'10','полтора':'1,5','полторы':'1,5','двести':'200','пятьсот':'500','сто':'100','триста':'300','двадцать':'20'}
const units={}
for(const row of ['л литр литра литров','мл миллилитр миллилитра миллилитров','кг кило килограмм килограмма килограммов','г грамм грамма граммов','шт штука штуки штук штуку','уп упаковка упаковку упаковки упаковок','пач. пачку пачки пачка пачек','бут. бутылку бутылка бутылки бутылок']){
 const names=row.split(' ');for(const n of names)units[n]=names[0]
}
function parseVoice(text,state){
 const index=new Map()
 for(const [a,n] of Object.entries(forms))if(base[key(n)])index.set(a,state.catalog[key(n)]||base[key(n)])
 for(const [k,p] of Object.entries({...base,...state.catalog}))index.set(k.slice(1),p)
 const rows=new Map()
 for(const part of text.replace(/(\d),(\d)/g,'$1.$2').split(/\s+и\s+|[,;]/)){
  const w=part.trim().split(/\s+/).filter(Boolean)
  if(!w.length)continue
  let i=0
  function quantity(){
   const word=w[i]
   if(word==='десяток'){i++;return '10 шт'}
   if(word==='полкило'){i++;return '0,5 кг'}
   const n=Object.hasOwn(numbers,word)?numbers[word]:/^\d{1,5}([.]\d{1,3})?$/.test(word)?word.replace('.',','):''
   if(n)i++
   const u=Object.hasOwn(units,w[i])?units[w[i++]]:''
   return n||u?(n||'1')+' '+(u||'шт'):''
  }
  while(i<w.length){
   let q=quantity(),p
   if(i>=w.length)return []
   for(let end=Math.min(i+10,w.length);end>i;end--){
    p=index.get(w.slice(i,end).join(' '))
    if(p){i=end;break}
   }
   if(!p){
    const n=w.slice(i).join(' ')
    if(!/^[а-яa-z0-9][а-яa-z0-9 -]{0,59}$/i.test(n))return []
    p={n:n[0].toUpperCase()+n.slice(1),e:'🛒',c:'Прочее'}
    i=w.length
   }
   if(!q&&i<w.length){const before=i;q=quantity();if(i<w.length){i=before;q=''}}
   rows.set(key(p.n),{...p,q,pri:false})
  }
 }
 return [...rows.values()]
}
module.exports=function(db,getState,write){
 db.exec('CREATE TABLE IF NOT EXISTS alice_config(id INTEGER PRIMARY KEY, token TEXT, skill TEXT)')
 const read=()=>db.prepare('SELECT token,skill FROM alice_config WHERE id=1').get()
 function config(b){
  if(b.action==='disable')db.exec('DELETE FROM alice_config')
  else if(b.action==='enable'){
   const skill=String(b.skill||'').trim().toLowerCase()
   if(skill&&!/^[a-z0-9-]{16,80}$/.test(skill))throw 400
   db.prepare('INSERT OR REPLACE INTO alice_config VALUES(1,?,?)').run(crypto.randomBytes(32).toString('hex'),skill)
  }
  const c=read()
  return c?{path:'/alice/'+c.token,skill:c.skill}:{}
 }
 let times=[]
 function hook(path,b){
  const c=read()
  if(!c||path!=='/alice/'+c.token)throw 404
  const say=(text,end_session=true)=>({version:'1.0',response:{text,end_session}})
  const r=b?.request,session=b?.session
  if(r?.original_utterance==='ping')return say('pong')
  if(!session||!r||typeof r.command!=='string'||typeof session.skill_id!=='string'||!session.skill_id||typeof session.session_id!=='string'||!session.session_id||!Number.isInteger(session.message_id))throw 400
  if(c.skill&&c.skill!==session.skill_id.toLowerCase())throw 403
  const command=key(r.command).slice(1).replace(/[.!?]+$/,'').trim()
  if(!command||/^(помощь|что ты умеешь|привет|старт)$/.test(command))return say('Что купить? Скажите, например, добавь молоко и хлеб.',false)
  if(/^(стоп|выход|хватит|отмена|спасибо|нет)$/.test(command))return say('До встречи!')
  const match=command.match(/^(?:добавь|добавить|запиши|записать|купи|купить)(?: в список(?: покупок)?)?\s+(.+)$/)
  if(!match||command.length>400||/(^|\s)(удали|очисти|убери|покажи|прочитай|не добавляй)(\s|$)/.test(command))return say('Я умею только добавлять. Скажите: добавь хлеб и сыр.',false)
  const state=getState(),rows=parseVoice(match[1],state)
  if(!rows.length||rows.length>15)return say('Не разобрала. Назовите до пятнадцати товаров, разделяя их словом и.',false)
  const id=crypto.createHash('sha256').update(JSON.stringify([session.skill_id,session.session_id,session.message_id])).digest('hex')
  if(db.prepare('SELECT id FROM seen WHERE id=?').get(id))return say('Эта команда уже обработана.')
  const now=Date.now();times=times.filter(t=>now-t<60000)
  if(times.length>=20)return say('Слишком много запросов. Попробуйте через минуту.')
  times.push(now)
  const fresh=rows.filter(p=>state.items[key(p.n)]?.done!==false)
  write(rows.map((p,i)=>({...p,type:'add',id:i?id+'-'+i:id})))
  if(!fresh.length)return say('Это уже в списке.')
  const list=fresh.map(p=>p.n+(p.q?' '+p.q:'')).join(', ')
  return say((list.length<800?'Добавила: '+list:'Добавлено позиций: '+fresh.length)+(fresh.length<rows.length?'. Остальное уже в списке.':'.'))
 }
 return {config,hook}
}
