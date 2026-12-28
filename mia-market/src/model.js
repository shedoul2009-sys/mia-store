'use strict'
const key=n=>'@'+n.trim().replace(/\s+/g,' ').toLowerCase().replaceAll('ё','е')
const blank=()=>({items:{},catalog:{},stars:{},sets:{},hiddenCatalog:{},lists:{}})
function check(s,max=80,optional=false){
 if(typeof s!=='string'||s.length>max||(!optional&&!s.trim()))throw 400
}
function product(p){
 check(p.n);check(p.q,32,true);check(p.c,40);check(p.e,24)
 return {n:p.n.trim(),q:p.q,c:p.c,e:p.e,pri:!!p.pri}
}
function apply(s,o){
 check(o.id)
 // A stable list ID namespaces every item operation. Old clients omit it, so
 // they continue to operate only on the original main shopping list.
 if(o.listId!==undefined&&(typeof o.listId!=='string'||!/^[a-f0-9]{32}$/.test(o.listId)))throw 400
 if(['list-create','list-rename','list-delete'].includes(o.type)){
  if(typeof o.listId!=='string')throw 400
  const lists=s.lists??={}
  if(o.type==='list-delete'){delete lists[o.listId];return}
  check(o.name)
  const name=o.name.trim()
  if(o.type==='list-create'){
   if(!lists[o.listId])lists[o.listId]={name,items:{}}
  }else if(lists[o.listId])lists[o.listId].name=name
  return
 }
 if(o.type==='set'){
  check(o.name)
  if(!Array.isArray(o.rows)||o.rows.length>150)throw 400
  if(o.rows.length)s.sets[key(o.name)]={name:o.name,rows:o.rows.map(product)}
  else delete s.sets[key(o.name)]
  return
 }
 check(o.n)
 const k=key(o.n)
 // Old databases and offline snapshots may not contain the new property.
 if(o.type==='catalog-remove'){
  (s.hiddenCatalog??={})[k]=true
  delete s.catalog[k]
  delete s.stars[k]
  return
 }
 if(o.type==='star'){
  if(!s.hiddenCatalog?.[k])s.stars[k]=!!o.value
  return
 }
 // Once a list has been deleted, delayed offline operations for it are
 // ignored. They must never fall back to the main list.
 const items=o.listId===undefined?s.items:s.lists?.[o.listId]?.items
 if(!items)return
 const a=items[k]
 if(o.type==='add'||o.type==='edit'){
  if(o.type==='add'&&a&&!a.done)return
  if(o.type==='edit'&&a?.id!==o.target)return
  const p=product(o)
  if(o.type==='add'&&s.hiddenCatalog)delete s.hiddenCatalog[k]
  // Edits to a shopping item do not bring back a removed catalog entry.
  if(!s.hiddenCatalog?.[k])s.catalog[k]={...p,q:'',pri:false}
  items[k]={...p,id:o.type==='edit'?a.id:o.id,done:o.type==='edit'?a.done:false}
 }else if(o.type==='done'||o.type==='remove'){
  if(!a||a.id!==o.target)return
  if(o.type==='remove'){if(a.done===o.was)delete items[k]}
  else a.done=!!o.value
 }else throw 400
}
if(typeof module!=='undefined')module.exports={apply,blank,key}
