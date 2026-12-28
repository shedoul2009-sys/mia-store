'use strict'
const $=q=>document.querySelector(q),main=$('main'),gate=$('#gate'),query=$('#query'),area=$('#content'),modal=$('dialog'),sheet=$('#sheet'),tabs=[...document.querySelectorAll('nav button')]
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
let data=JSON.parse(localStorage.market||'null')||{state:blank(),rev:-1,queue:[]}
let s=data.state,cat={},tab=0,filter=0,expanded=false,timer,request,retry,paused=true,toastTimer,lock
let miscView='hub',activeList=null
const itemsFor=(id=activeList)=>id===null?s.items:s.lists?.[id]?.items||{}
const scoped=(op,id=activeList)=>id===null?op:{...op,listId:id}
const listAvailable=id=>id===null||!!s.lists?.[id]
const persist=()=>{try{localStorage.market=JSON.stringify(data)}catch{$('#status').textContent='Память заполнена. Не закрывайте страницу до отправки.'}}
function toast(t){
 $('#toast').textContent=t;$('#toast').hidden=false
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,1700)
}
async function post(path,body,signal){
 const r=await fetch('/'+path,{method:'POST',headers:{'X-Market':'1','Content-Type':'application/json'},body:JSON.stringify(body),signal})
 if(!r.ok)throw r.status
 return r.json()
}
function login(setup){
 paused=true;main.hidden=true;modal.close();gate.hidden=false
 $('#intro').textContent=setup?'Первый запуск дома. Введите код с Umbrel и придумайте пароль от 12 символов.':'Введите общий семейный пароль.'
 $('#code').hidden=$('#second').hidden=!setup
 $('#pass').autocomplete=setup?'new-password':'current-password'
 $('#enter').textContent=setup?'Создать пароль':'Войти'
 gate.onsubmit=async e=>{
  e.preventDefault()
  const pass=$('#pass').value,second=$('#second').value
  if(setup&&pass!==second){$('#error').textContent='Пароли не совпадают';return}
  try{
   await post(setup?'setup':'login',{code:$('#code').value.trim(),pass,second,remember:$('#remember').checked})
   data.until=Date.now()+($('#remember').checked?90*86400000:43200000)
   gate.reset();$('#error').textContent='';persist();start()
  }catch(err){$('#error').textContent=err===429?'Слишком много попыток. Подождите 5 минут.':err===426?'Откройте приложение по HTTPS.':'Проверьте пароль, код и подключение.'}
 }
}
function start(){paused=false;gate.hidden=true;main.hidden=false;draw();sync();wake()}
async function init(){
 if(data.until>Date.now()&&data.rev>=0)return start()
 try{
  const a=await post('auth-state',{})
  if(a.authenticated)start();else login(!a.configured)
 }catch{login(false);$('#error').textContent='Для входа нужен доступ к серверу.';setTimeout(()=>{if(paused)init()},5000)}
}
function later(ms){clearTimeout(retry);retry=setTimeout(sync,ms)}
async function sync(){
 if(paused)return
 clearTimeout(retry);request?.abort()
 const ctrl=request=new AbortController(),timeout=setTimeout(()=>ctrl.abort(),24000)
 const ops=[]
 let bytes=0
 for(const op of data.queue.slice(0,100)){
  bytes+=JSON.stringify(op).length
  if(bytes>120000&&ops.length)break
  ops.push(op)
 }
 try{
  const r=await post('sync',{ops,rev:data.rev,wait:!ops.length&&data.rev>=0&&!$('#status').textContent},ctrl.signal)
  if(ctrl!==request||paused)return
  if(r.state){
   data.queue.splice(0,ops.length);data.rev=r.rev;s=data.state=r.state
   data.queue.forEach(o=>apply(s,o));persist();draw()
  }
  $('#status').textContent=data.queue.length?'Синхронизация…':''
  later(60)
 }catch(err){
  if(ctrl!==request||paused)return
  if(err===401){data.until=0;persist();return init()}
  $('#status').textContent=err===400?'Ошибка данных. Очередь сохранена.':'Нет связи · '+(data.queue.length?'Ожидают отправки: '+data.queue.length:'список на устройстве')
  later(4000)
 }finally{clearTimeout(timeout)}
}
function commit(ops){
 if(!ops.length)return
 for(const op of ops){op.id=uid();apply(s,op);data.queue.push(op)}
 persist();draw();later(40)
}
async function wake(){
 if(document.hidden||main.hidden||(tab!==0&&!(tab===2&&activeList&&miscView==='list'))||localStorage.keep!=='yes'){await lock?.release();return}
 try{if(!lock||lock.released)lock=await navigator.wakeLock.request('screen')}catch{toast('Телефон не разрешил удерживать экран')}
}
document.onvisibilitychange=()=>{if(!document.hidden){sync();wake()}}
window.ononline=window.onoffline=()=>sync()
const aliases={'картошка':'картофель','томаты':'помидоры','яйцо':'яйца','банан':'бананы','огурец':'огурцы','помидор':'помидоры','яблоко':'яблоки','масло':'масло сливочное','греча':'гречка','гречневая крупа':'гречка'}
function parse(str){
 return str.replace(/^добавь\s+/i,'').split(/(?<!\d),|,(?!\d)|[;\n]|\s+и\s+/i).map(t=>t.trim()).filter(Boolean).map(t=>{
  const m=t.match(/^(.+?)\s+(\d+(?:[.,]\d+)?\s*(?:кг|г|гр|л|мл|шт|уп|пачки|пачка|бут|банки|штучки|литра|литров|литр)?\.?)$/i)
  let n=(m?m[1]:t).trim(),q=m?m[2]:''
  const first=t.match(/^(\d+(?:[.,]\d+)?\s*(?:кг|г|л|мл|шт|уп)\.?)\s+(.+)$/i)
  if(first){n=first[2];q=first[1]}
  const k=key(n),ak=key(aliases[k.slice(1)]||''),found=cat[k]||cat[ak]||base[k]||base[ak]
  return {...(found||{n:n[0].toUpperCase()+n.slice(1),e:'🛒',c:'Прочее',pri:false}),q}
 })
}
function add(rows,clear=false,destination=activeList){
 if(!listAvailable(destination))return toast('Этот список уже удалён')
 const items=itemsFor(destination)
 if(!rows.length||rows.length>150||rows.some(p=>p.n.length>80||p.q.length>32))return toast('Проверьте длину названия или количество')
 const seen=new Set(),ops=[]
 for(const p of rows){
  const k=key(p.n)
  if(seen.has(k)||items[k]?.done===false)continue
  seen.add(k);ops.push(scoped({...p,type:'add'},destination))
 }
 if(clear){query.value='';query.blur()}
 commit(ops);if(!ops.length)draw()
 toast(ops.length?(ops.length===1?'Добавлено · '+ops[0].n:'Добавлено товаров: '+ops.length):'Уже в списке')
}
function go(i){
 tab=i;miscView='hub';activeList=null;expanded=false;query.value='';filter=0;scrollTo(0,0);draw();wake()
}
function showMisc(view,id=null){
 tab=2;miscView=view;activeList=id;expanded=false;filter=0
 query.value='';query.blur();scrollTo(0,0);draw();wake()
}
$('#back').onclick=()=>miscView==='catalog'&&activeList?showMisc('list',activeList):showMisc('hub')
function listEditor(id=null){
 const existing=id===null?null:s.lists?.[id]
 if(id!==null&&!existing)return toast('Этот список уже удалён')
 sheetOpen(existing?'Настройки списка':'Новый список покупок',
  '<input required maxlength="80" id="listname" aria-label="Название списка" placeholder="Например, Новый год" value="'+esc(existing?.name||'')+'">'+
  '<button class="primary">'+(existing?'Сохранить':'Создать список')+'</button>'+
  (existing?'<button class="danger" type="button" id="delete-list">Удалить список</button>':''),()=>{
   const name=$('#listname').value.trim().replace(/\s+/g,' ')
   if(!name||name.length>80)return false
   if(id!==null&&!listAvailable(id)){toast('Этот список уже удалён');return}
   const newId=id||uid()
   commit([{type:existing?'list-rename':'list-create',listId:newId,name}])
   if(!existing)showMisc('list',newId)
  })
 if(existing)$('#delete-list').onclick=()=>{
  if(confirm('Удалить список «'+(s.lists?.[id]?.name||existing.name)+'» со всеми его товарами? Другие списки и шаблоны сохранятся.')){
   commit([{type:'list-delete',listId:id}]);modal.close();showMisc('hub')
  }
 }
}
function templatePicker(destination){
 if(!listAvailable(destination))return toast('Этот список уже удалён')
 const templates=Object.entries(s.sets)
 if(!templates.length){
  sheetOpen('Из шаблона','<p>Шаблонов пока нет. Создайте их в разделе «Разное» → «Шаблоны».</p><button class="primary">Готово</button>')
  return
 }
 sheetOpen('Добавить из шаблона','<label>Шаблон<select id="pick-set">'+templates.map(([k,t])=>'<option value="'+esc(k)+'">'+esc(t.name)+'</option>').join('')+'</select></label><small>Товары будут добавлены в открытый список. Уже добавленные позиции сохранят своё количество.</small><button class="primary">Добавить товары</button>',()=>{
  const t=s.sets[$('#pick-set').value]
  if(!t){toast('Шаблон уже удалён');return}
  add(t.rows,false,destination)
 })
}
tabs.forEach((b,i)=>b.onclick=()=>go(i))
$('#search').onsubmit=e=>{e.preventDefault();add(parse(query.value),true)}
query.oninput=()=>draw()
function sheetOpen(title,html,save){
 $('dialog h2').textContent=title;sheet.innerHTML=html
 sheet.onsubmit=e=>{e.preventDefault();if(save?.()!==false)modal.close()}
 modal.showModal()
}
$('#close').onclick=()=>modal.close()
$('#options').onclick=()=>{
 sheetOpen('Настройки','<div><span class="theme-label">Оформление</span><div class="theme-select" role="group" aria-label="Тема приложения">'+['Системная','Светлая','Тёмная'].map((name,i)=>'<button type="button" data-theme-mode="'+themeModes[i]+'" aria-pressed="'+(themeMode===themeModes[i])+'">'+name+'</button>').join('')+'</div></div><label>Не гасить экран в списке<input id="keep" type="checkbox"></label><small>В системном режиме оформление повторяет тему телефона. Для быстрого ввода перечислите товары через запятую, например «Молоко 2 л, хлеб, яйца 10 шт». Нажмите ••• на плитке каталога или удерживайте её, чтобы открыть настройки товара.</small><button type="button" class="alt" id="alice">Алиса · подключение</button><small id="network"></small><button type="button" class="alt" id="exit">Выйти на этом устройстве</button><button class="primary">Готово</button>')
 $('#alice').onclick=()=>aliceSettings()
 $('#network').textContent=(navigator.serviceWorker?.controller?'Офлайн-режим готов.':isSecureContext?'Для проверки офлайн-режима обновите страницу.':'Для офлайн-режима откройте по HTTPS.')+' Версия 1.3.0'
 sheet.querySelectorAll('[data-theme-mode]').forEach(button=>button.onclick=()=>{
  chooseTheme(button.dataset.themeMode)
  sheet.querySelectorAll('[data-theme-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeMode===themeMode)))
 })
 $('#keep').checked=localStorage.keep==='yes';$('#keep').disabled=!navigator.wakeLock
 if(!navigator.wakeLock)$('#keep').parentNode.prepend('Недоступно · ')
 $('#keep').onchange=e=>{localStorage.keep=e.target.checked?'yes':'no';wake()}
 $('#exit').onclick=async()=>{
  if(data.queue.length)return alert('Дождитесь отправки изменений.')
  try{paused=true;request?.abort();await post('logout',{});localStorage.removeItem('market');location.reload()}catch{paused=false;sync();alert('Для выхода нужен сервер.')}
 }
}
function editor(p={n:'',e:'🛒',q:'',c:'Прочее'},edit=false,destination=activeList){
 const star=!!s.stars[key(p.n)],catalogEntry=p.n&&!!cat[key(p.n)]
 const removed=edit&&!!s.hiddenCatalog?.[key(p.n)]
 sheetOpen(edit?'Изменить товар':'Добавить товар',
 '<div class="line"><input id="emoji" aria-label="Эмодзи" maxlength="24" value="'+esc(p.e)+'"><input id="name" required maxlength="80" placeholder="Название" '+(edit?'readonly':'')+' value="'+esc(p.n)+'"></div>'+
 '<input id="amount" maxlength="32" placeholder="Количество, например 1 л" value="'+esc(p.q)+'">'+
 '<label>Категория<select id="cat">'+Object.keys(groups).map(c=>'<option>'+c+'</option>').join('')+'</select></label>'+
 '<label>❗ Приоритетная покупка<input id="priority" type="checkbox"></label>'+
 (removed?'<small>Товар удалён из каталога.</small>':'<label>☆ Избранное<input id="star" type="checkbox"></label>')+
 '<button class="primary">'+(edit?'Сохранить':'Добавить')+'</button>'+(edit?'<button class="danger" type="button" id="remove">Убрать из списка</button>':'')+
 (catalogEntry?'<button class="danger" type="button" id="catalog-remove">Удалить из каталога</button>':''),()=>{
  if(!listAvailable(destination)){toast('Этот список уже удалён');return}
  const n=$('#name').value.trim()
  if(!n||n.length>80)return false
  const ops=[],item={n,e:$('#emoji').value.trim()||'🛒',q:$('#amount').value.trim(),c:$('#cat').value,pri:$('#priority').checked}
  if(edit||itemsFor(destination)[key(n)]?.done!==false)ops.push(scoped({...item,type:edit?'edit':'add',target:p.id},destination))
  else toast('Уже в списке')
  if($('#star')&&$('#star').checked!==!!s.stars[key(n)])ops.push({type:'star',n,value:$('#star').checked})
  query.value='';commit(ops);draw()
 })
 $('#cat').value=p.c;$('#priority').checked=!!p.pri;if($('#star'))$('#star').checked=star
 if(catalogEntry)$('#catalog-remove').onclick=()=>{
  if(confirm('Удалить «'+p.n+'» из каталога? Все списки покупок и шаблоны сохранятся.')){
   commit([{type:'catalog-remove',n:p.n}]);modal.close();toast('Удалено из каталога')
  }
 }
 if(edit)$('#remove').onclick=()=>{commit([scoped({type:'remove',n:p.n,target:p.id,was:p.done},destination)]);modal.close()}
 else{
  $('#name').oninput=e=>{
   const k=key(e.target.value),a=cat[k]||base[k]
   $('#cat').value=a?.c||'Прочее';$('#emoji').value=a?.e||'🛒'
   $('#star').checked=!!s.stars[k]
  }
  if(!p.n)$('#name').focus()
 }
}
function template(t){
 const list=(t?t.rows:Object.values(s.items).filter(x=>!x.done)).map(p=>p.n+(p.q?' '+p.q:'')).join('\n')
 sheetOpen(t?'Изменить шаблон':'Новый шаблон','<input required maxlength="80" id="setname" placeholder="Например, Завтрак" value="'+esc(t?.name||'')+'"><textarea rows="7" maxlength="12000" required id="rows" placeholder="По одному товару на строку">'+esc(list)+'</textarea><button class="primary">Сохранить</button>'+(t?'<button type="button" id="delete" class="danger">Удалить шаблон</button>':''),()=>{
  const name=$('#setname').value.trim(),rows=parse($('#rows').value)
  if(!name||!rows.length||rows.length>150||rows.some(p=>p.n.length>80||p.q.length>32)){alert('Проверьте название и товары. Максимум 150 строк.');return false}
  const rename=t&&key(name)!==key(t.name)
  if((!t||rename)&&s.sets[key(name)]){alert('Такой шаблон уже есть');return false}
  commit([...(rename?[{type:'set',name:t.name,rows:[]}]:[]),{type:'set',name,rows}])
 })
 if(t)$('#delete').onclick=()=>{if(confirm('Удалить шаблон?')){commit([{type:'set',name:t.name,rows:[]}]);modal.close()}}
}
$('#plus').onclick=()=>{
 if(tab===2&&miscView==='hub')return listEditor()
 if(tab===2&&miscView==='templates')return template()
 const rows=parse(query.value)
 if(rows.length>1)return add(rows,true)
 if(rows[0]?.n.length>80||rows[0]?.q.length>32)return toast('Сократите название или количество')
 editor(rows[0])
}
function draw(){
 if(activeList!==null&&!listAvailable(activeList)){
  activeList=null;miscView='hub';query.value='';filter=0;expanded=false
  wake()
 }
 const destination=activeList,items=itemsFor(destination)
 const hub=tab===2&&miscView==='hub',templates=tab===2&&miscView==='templates'
 const subcatalog=tab===2&&miscView==='catalog',catalogView=tab===1||subcatalog
 cat={...base,...s.catalog}
 for(const k of Object.keys(s.hiddenCatalog||{}))delete cat[k]
 const q=query.value.trim(),search=key(q).slice(1)
 $('#title').textContent=destination?(subcatalog?'Каталог':s.lists[destination].name):templates?'Шаблоны':tabs[tab].textContent
 $('#back').hidden=!(tab===2&&!hub)
 $('#back').textContent=subcatalog?'‹ К списку':'‹ Разное'
 $('#destination').hidden=!subcatalog
 $('#destination').textContent=subcatalog?'В список «'+s.lists[destination].name+'»':''
 $('#plus').setAttribute('aria-label',hub?'Новый список':templates?'Новый шаблон':'Добавить товар')
 tabs.forEach((b,i)=>b.classList.toggle('active',i===tab))
 $('#search').hidden=hub||templates;$('#quick').hidden=!q
 query.placeholder=catalogView?'Найти продукт…':'Что купить?'
 const acts=[]
 function action(fn,hold){acts.push({fn,hold});return ' data-act="'+(acts.length-1)+'"'}
 function productRow(p){
  const edit=()=>editor(p,true,destination)
  return '<div class="row"><button class="line '+(p.done?'bought':'')+'"'+action(()=>commit([scoped({type:'done',target:p.id,n:p.n,value:!p.done},destination)]),edit)+'><div class="circle">'+(p.done?'✓':'')+'</div>'+(p.pri?'<b>!</b>':'')+'<i>'+esc(p.e)+'</i><span>'+esc(p.n)+'<small>'+esc(p.c)+'</small></span></button><button aria-label="Изменить '+esc(p.n)+'" class="qty"'+action(edit)+'><span>'+esc(p.q||'···')+'</span></button></div>'
 }
 const panel=rows=>rows.length?'<div class="panel">'+rows.map(productRow).join('')+'</div>':''
 const empty=(title,desc,btn,fn)=>'<div class="empty">'+tabs[tab].querySelector('svg').outerHTML+'<div><strong>'+title+'</strong></div><p>'+desc+'</p>'+(btn?'<button'+action(fn)+'>'+btn+'</button>':'')+'</div>'
 let html=''
 if(hub){
  const layers='<svg viewBox="0 0 24 24"><path d="M2 8l10-6 10 6-10 6zM2 12l10 6 10-6M2 16l10 6 10-6"/></svg>'
  const doc='<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 9l2 2 3-4M14 10h3M8 16h9"/></svg>'
  const n=Object.keys(s.sets).length
  html='<div class="panel row"><button class="line"'+action(()=>showMisc('templates'))+'><div class="list-icon">'+layers+'</div><span>Шаблоны<small>Готовые наборы · '+n+'</small></span><i class="list-arrow">›</i></button></div>'+
   '<h2 class="section-label">Дополнительные списки</h2><button class="new-list"'+action(()=>listEditor())+'>＋ Новый список</button>'
  const lists=Object.entries(s.lists||{})
  if(!lists.length)html+='<p class="list-caption">Создайте отдельный список к празднику, поездке или другому событию.</p>'
  for(const [id,list] of lists){
   const rows=Object.values(list.items),bought=rows.filter(p=>p.done).length
   html+='<div class="panel row"><button class="line"'+action(()=>showMisc('list',id))+'><div class="list-icon">'+doc+'</div><span>'+esc(list.name)+'<small>'+(rows.length?'Осталось '+(rows.length-bought)+' · Куплено '+bought:'Пока нет товаров')+'</small></span></button><button class="list-menu"'+action(()=>listEditor(id))+' aria-label="Настройки списка '+esc(list.name)+'">•••</button></div>'
  }
 }else if(templates){
  html='<p class="list-caption">Нажмите на набор, чтобы добавить товары в основной список.</p>'
  for(const t of Object.values(s.sets))html+='<div class="panel row"><button class="line"'+action(()=>add(t.rows,false,null))+'><span>'+esc(t.name)+'<small>'+esc(t.rows.map(x=>x.n).join(', '))+'</small></span>＋</button><button'+action(()=>template(t))+' aria-label="Изменить шаблон">•••</button></div>'
  if(!Object.keys(s.sets).length)html+=empty('Сохраните набор продуктов','Нажмите на шаблон, чтобы добавить весь набор в основной список.','Создать шаблон',()=>template())
 }else if(catalogView||q){
  if(!q)html='<div class="filters">'+['Все','☆ Избранное','Мои'].map((name,i)=>'<button class="'+(filter===i?'active':'')+'"'+action(()=>{filter=i;draw()})+'>'+name+'</button>').join('')+'</div>'
  const rows=Object.values(cat).filter(p=>q?(key(p.n).includes(search)||key(p.n)===key(aliases[search]||'')):(!filter||(filter===1?s.stars[key(p.n)]:!base[key(p.n)])))
  const popular=['Молоко','Сыр','Яйца','Хлеб','Помидоры','Огурцы','Бананы','Яблоки','Картофель','Курица','Макароны','Кофе']
  const order=p=>q?(key(p.n).startsWith('@'+search)?0:1):popular.includes(p.n)?popular.indexOf(p.n):100
  rows.sort((a,b)=>order(a)-order(b))
  if(q&&!rows.length)html+='<button class="alt"'+action(()=>add(parse(q),true,destination))+' >＋ Создать: '+esc(q)+'</button>'
  else if(!rows.length)html+=empty(filter===1?'Пока нет избранного':'Свои продукты',filter===1?'Удерживайте плитку товара и отметьте звёздочку.':'Новые названия появятся здесь автоматически.')
  else html+='<div class="grid">'+rows.map(p=>{
   const k=key(p.n),a=items[k],inList=a&&!a.done
   const edit=()=>inList?editor(a,true,destination):editor(p,false,destination)
   return '<div class="tile-wrap"><button class="tile"'+action(()=>inList?edit():add([p],!!q,destination),edit)+'>'+(s.stars[k]?'<strong>★</strong>':'')+'<i>'+esc(p.e)+'</i>'+esc(p.n)+'<small>'+esc(p.c)+'</small><em>'+(inList?'✓':'+')+'</em></button><button type="button" class="tile-menu" aria-label="Настройки товара '+esc(p.n)+'"'+action(edit)+'>•••</button></div>'
  }).join('')+'</div>'
 }else{
  const rank=p=>Object.keys(groups).indexOf(p.c)
  const rows=Object.values(items),open=rows.filter(p=>!p.done).sort((a,b)=>rank(a)-rank(b)||b.pri-a.pri),done=rows.filter(p=>p.done)
  html=destination?'<div class="list-actions"><button'+action(()=>showMisc('catalog',destination))+'>Каталог</button><button'+action(()=>templatePicker(destination))+'>Из шаблона</button></div>':''
  html+=panel(open)||empty(done.length?'Всё куплено!':'Список пуст',done.length?'Купленные товары можно вернуть из раздела ниже.':'Введите товары через запятую или выберите их в каталоге.',destination?'Добавить товар':'Открыть каталог',()=>destination?editor(undefined,false,destination):go(1))
  if(done.length)html+='<button'+action(()=>{expanded=!expanded;draw()})+'>'+(expanded?'⌃':'⌄')+'　Куплено ('+done.length+')</button>'+(expanded?panel(done)+'<button class="danger"'+action(()=>{if(confirm('Очистить купленные товары?'))commit(done.map(p=>scoped({type:'remove',n:p.n,target:p.id,was:true},destination)))})+'>Очистить купленное</button>':'')
 }
 area.innerHTML=html
 for(const el of area.querySelectorAll('[data-act]')){
  const {fn,hold}=acts[el.dataset.act]
  let held=false,x,y
  el.onclick=()=>{if(!held)fn();held=false}
  if(hold){
   el.onpointerdown=e=>{x=e.clientX;y=e.clientY;held=false;clearTimeout(timer);if(e.button===0)timer=setTimeout(()=>{held=true;hold()},550)}
   el.onpointermove=e=>{if(Math.hypot(e.clientX-x,e.clientY-y)>10)clearTimeout(timer)}
   el.onpointercancel=el.onpointerleave=el.onpointerup=()=>clearTimeout(timer)
   el.oncontextmenu=e=>{e.preventDefault();clearTimeout(timer);if(!modal.open){held=true;hold()}}
  }
 }
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>toast('Офлайн-режим недоступен'))

async function aliceSettings(action='status',skill=''){
 const secure=location.protocol==='https:'
 sheetOpen('Алиса','<p>Проверяю подключение…</p>')
 try{
  const c=await post('alice-config',{action,skill})
  if(!modal.open||$('dialog h2').textContent!=='Алиса')return
  const on=!!c.path
  sheet.innerHTML='<small>Приватный навык · только добавление покупок</small>'+
   (!secure?'<p>Откройте настройки через внешний HTTPS-адрес «Покупок». Для Яндекса нужен доступный из интернета адрес.</p>':
    (on?'<strong>Приём команд включён</strong><small>Секретный Webhook URL. Вставьте его только в Яндекс Диалоги. Не отправляйте ссылку в чат и не публикуйте её.</small><input type="password" id="url" aria-label="Webhook URL" readonly><button type="button" class="primary" id="copy-hook">Скопировать Webhook URL</button><small id="copy-result"></small><small>Проверка — «Добавь молоко и хлеб». Если адрес раскрыт, отключите и включите приём заново, затем замените URL в Яндексе.</small>':
    '<p>Создайте приватный навык в Яндекс Диалогах. Если ID навыка уже известен, укажите его для дополнительной проверки.</p><input id="skill" maxlength="80" placeholder="ID навыка (необязательно)"><button type="button" class="primary" id="enable-hook">Включить и получить адрес</button>'))+
   (on?'<button class="danger" type="button" id="stop-hook">Отключить Алису</button>':'')+
   '<button type="button" class="alt" id="back-settings">Назад</button>'
  $('#back-settings').onclick=()=>$('#options').onclick()
  if(on)$('#stop-hook').onclick=()=>{if(confirm('Отключить приём команд? Старый адрес перестанет работать.'))aliceSettings('disable')}
  if(!secure)return
  if(!on){$('#enable-hook').onclick=()=>aliceSettings('enable',$('#skill').value.trim());return}
  const url=$('#url');url.value=location.origin+c.path
  $('#copy-hook').onclick=async()=>{
   try{await navigator.clipboard.writeText(url.value);$('#copy-result').textContent='Адрес скопирован.'}
   catch{url.type='text';url.focus();url.select();$('#copy-result').textContent='Скопируйте выделенный адрес вручную.'}
  }
 }catch(err){
  if(modal.open)sheet.innerHTML='<p>'+(err===400?'Проверьте ID навыка.':'Не удалось получить настройки. Проверьте соединение и версию сервера.')+'</p><button class="primary">Закрыть</button>'
 }
}
init()
