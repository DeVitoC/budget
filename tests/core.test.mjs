// Run: node tests/core.test.mjs
import * as C from '../core.js'; import { sample } from '../sample.js'; import assert from 'node:assert/strict';
const today='2027-01-01', M='2027-01'; let u=100; const load=()=>{ const m=new Map(); C.merge(m,sample(today)); return m; }, put=(m,r)=>C.merge(m,[{...r,u:++u,by:'t'}]);
for (const t of ['2027-01-01','2027-02-10','2027-06-30','2028-02-29']) { const m=new Map(), r=sample(t); assert.equal(C.merge(m,r).length,r.length); const p=C.planStatus(m,t.slice(0,7)); assert.equal(p.left,0,'sample plan balances '+t); assert(p.lines.every(l=>l.amount>=0)); }
let m=load(); for (const k of ['pay1','pay2']) put(m,{...m.get(`${M}:${k}`),got:today,actual:null});
assert.equal(C.total(C.balances(m)),500000); let g=C.goalStatus(m,M); assert.deepEqual([g.toGo,g.days,g.daily],[15000,2,9500]);
put(m,{id:'g',t:'gig',date:'2027-01-20',amount:10000,days:1}); g=C.goalStatus(m,M); assert.deepEqual([g.toGo,g.days,g.daily],[7000,1,9000]); assert.equal(C.total(C.balances(m)),510000);
C.merge(m,C.startMonth(m,M)); assert.equal(C.merge(m,C.startMonth(m,M)).length,0,'starting a month twice adds nothing'); assert(C.planStatus(m,'2027-02').left<0,'financing grows'); C.coverGap(m,'2027-02').forEach(r=>put(m,r)); assert.equal(C.planStatus(m,'2027-02').left,0);
assert.equal(C.forecast(load(),M,today).days.at(-1).bal,0);
const a=load(),b=load(),e=[{id:'x',t:'tx',date:today,cat:'gas',amount:500,u:51,by:'a'},{id:'x',t:'tx',date:today,cat:'gas',amount:700,u:51,by:'b'},{id:'x',t:'tx',date:today,cat:'gas',amount:700,u:60,by:'a',del:true}]; C.merge(a,e); C.merge(b,[...e].reverse()); assert.deepEqual(a.get('x'),b.get('x'));
assert.equal(C.merge(a,[null,{id:'q',t:'evil',u:1},{id:'q',t:'tx',u:NaN},{id:'q',t:'tx',u:1,amount:'5'}]).length,0); 
{ const d=new Map(), T=(id,o={})=>({id,t:'tx',date:today,cat:'gas',amount:500,u:++u,by:'a',dev:'a',c:u,...o}), ids=()=>C.twins(d).map(p=>p.map(x=>x.id).join());
  C.merge(d,[T('t1')]); assert(C.twinOf(d,T('n',{date:'2027-01-02'}))); assert(!C.twinOf(d,T('n',{date:'2027-01-03'}))); assert(!C.twinOf(d,T('n',{amount:501}))); assert(!C.twinOf(d,T('n',{cat:'fun'}))); assert(!C.twinOf(d,T('t1')));
  C.merge(d,[T('t2')]); assert.deepEqual(ids(),[],'one phone: already asked when saving'); C.merge(d,[T('t3',{by:'b',dev:'b'})]); assert.deepEqual(ids(),['t1,t3']);
  C.merge(d,[{...d.get('t3'),by:'a',u:++u}]); assert.deepEqual(ids(),['t1,t3'],'an edit on the other phone does not hide it');
  C.merge(d,[{...d.get('t3'),ok:true,u:++u}]); assert.deepEqual(ids(),[]); C.merge(d,[{...d.get('t3'),ok:null,u:++u}]); assert.equal(ids().length,1); C.merge(d,[{...d.get('t3'),del:true,u:++u}]); assert.deepEqual(ids(),[]); }
console.log('core tests pass');
