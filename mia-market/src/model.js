'use strict'
const key=n=>'@'+n.trim().replace(/\s+/g,' ').toLowerCase().replaceAll('ё','е')
const blank=()=>({items:{},catalog:{},stars:{},sets:{}})
function check(s,max=80,optional=false){
 if(typeof s!=='string'||s.length>max||(!optional&&!s.trim()))throw 400
}
function product(p){
 check(p.n);check(p.q,32,true);check(p.c,40);check(p.e,24)
 return {n:p.n.trim(),q:p.q,c:p.c,e:p.e,pri:!!p.pri}
}
function apply(s,o){
 check(o.id)
 if(o.type==='set'){
  check(o.name)
  if(!Array.isArray(o.rows)||o.rows.length>150)throw 400
  if(o.rows.length)s.sets[key(o.name)]={name:o.name,rows:o.rows.map(product)}
  else delete s.sets[key(o.name)]
  return
 }
 check(o.n)
 const k=key(o.n),a=s.items[k]
 if(o.type==='star'){s.stars[k]=!!o.value;return}
 if(o.type==='add'||o.type==='edit'){
  if(o.type==='add'&&a&&!a.done)return
  if(o.type==='edit'&&a?.id!==o.target)return
  const p=product(o)
  s.catalog[k]={...p,q:'',pri:false}
  s.items[k]={...p,id:o.type==='edit'?a.id:o.id,done:o.type==='edit'?a.done:false}
 }else if(o.type==='done'||o.type==='remove'){
  if(!a||a.id!==o.target)return
  if(o.type==='remove'){if(a.done===o.was)delete s.items[k]}
  else a.done=!!o.value
 }else throw 400
}
if(typeof module!=='undefined')module.exports={apply,blank}
