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
{ // Pay cards: envelopes don't care where the money sits, and checking is whatever isn't on a card.
  const d=load(), bal=()=>C.balances(d), ac=()=>{ const a=C.accounts(d); assert.equal(a.checking+a.on,C.total(bal())); return [a.checking,...a.cards.map(c=>c.bal)]; }, t0=C.total(bal()), f0=C.forecast(d,M,today);
  put(d,{id:'cd-a',t:'acct',name:'A',order:0}); put(d,{id:'cd-b',t:'acct',name:'B',order:1}); assert.deepEqual(C.forecast(d,M,today).days,f0.days,'empty cards change nothing');
  const day={id:'g1',t:'gig',date:'2027-01-05',amount:12000,days:1,'p_cd-a':8000,'p_cd-b':3000,'b_cd-b':true,'f_cd-b':199}; put(d,day); assert.deepEqual(ac(),[t0+1000+3000-199,8000,0]); assert.deepEqual(C.gigSplit(C.settings(d),day),{gas:2000,tax:0,fee:199,net:9801});
  put(d,{id:'x1',t:'tx',date:today,cat:'groceries',amount:2500,acct:'cd-a'}); assert.deepEqual(ac(),[t0+3801,5500,0]);
  put(d,{id:'m1',t:'xfer',date:today,from:'cd-a',to:null,amount:3000,fee:50,cat:'misc'}); const mi=bal().misc; assert.deepEqual(ac(),[t0+6751,2500,0]); put(d,{...d.get('m1'),fee:0}); assert.equal(bal().misc,mi+50); put(d,{...d.get('m1'),fee:50});
  put(d,{id:'m2',t:'xfer',date:today,from:'cd-a',to:'cd-b',amount:1000,fee:0,cat:'misc'}); assert.deepEqual(ac(),[t0+6751,1500,1000]);
  put(d,{...d.get(`${M}:power`),paid:today,paidAmt:1200,acct:'cd-a'}); assert.deepEqual(ac().slice(1),[300,1000]); assert.equal(C.startMonth(d,M).find(r=>r.k==='power').acct,null);
  const f=C.forecast(d,M,today); assert.equal(f.now,C.accounts(d).checking); assert(f.days.at(-1).bal<=C.total(bal())+500000);
  put(d,{...d.get('cd-b'),del:true}); assert.equal(ac().length,2,'money on a removed card falls back to checking');
  assert.equal(C.clean({...day,u:1,'p_cd-a':'8000'}),null); assert.equal(C.clean({...day,u:1,'p_cd-a':80.4})['p_cd-a'],80);
  assert.deepEqual(C.gigSplit({gas:2000,taxPct:10},{amount:2100,days:1}),{gas:2000,tax:100,fee:0,net:0}); }
{ const d=load(), L=(k,due)=>put(d,{id:`${M}:${k}`,t:'line',month:M,k,label:k,cat:'gas',amount:100,due,dep:'pay2',paid:null}), at=(m,k)=>d.get(`${m}:${k}`).due.slice(5), go=m=>C.merge(d,C.startMonth(d,m));
  L('e31',`${M}-31`); L('e30',`${M}-30`); L('e29',`${M}-29`); L('e28',`${M}-28`); L('moved',`${M}-31`); L('mid',`${M}-15`); put(d,{...d.get(`${M}:pay2`),date:`${M}-31`}); go(M);
  assert.deepEqual(['e31','e30','e29','e28','mid'].map(k=>at('2027-02',k)),['02-28','02-28','02-28','02-28','02-15']); put(d,{...d.get('2027-02:moved'),due:'2027-02-20'}); go('2027-02');
  assert.deepEqual(['e31','e30','e29','e28','moved','mid'].map(k=>at('2027-03',k)),['03-31','03-30','03-29','03-28','03-20','03-15'],'the real day returns after a short month'); assert.equal(d.get('2027-03:pay2').date,'2027-03-31');
  go('2027-03'); assert.equal(at('2027-04','e31'),'04-30'); go('2027-04'); assert.equal(at('2027-05','e31'),'05-31'); assert.equal(d.get('2027-05:e31').dom,null); }
{ const d=load(), S=o=>put(d,{...d.get('set'),...o}), sp=o=>{ const {gas,net}=C.gigSplit(C.settings(d),{amount:8000,days:1,...o}); return [gas,net]; };
  assert.deepEqual(sp({}),[2000,6000]); assert.deepEqual(sp({gp:25}),[2000,6000]); assert.deepEqual(sp({gp:10}),[800,7200]); assert.deepEqual(sp({gp:0}),[0,8000]); assert.deepEqual(sp({gp:10,days:0}),[0,8000]); assert.deepEqual(sp({w:2}),[1000,7000]); assert.deepEqual(sp({gp:'x'}),[2000,6000]);
  const g0=C.goalStatus(d,M), b0=C.balances(d).gas; put(d,{id:'h',t:'gig',date:'2027-01-20',amount:4000,days:1,gp:25,w:2}); const g1=C.goalStatus(d,M);
  assert.equal(C.balances(d).gas,b0+1000); assert.equal(g0.toGo-g1.toGo,3000,'either person covers the same list'); S({gas2Pct:50}); assert.equal(C.balances(d).gas,b0+1000,'a new percent leaves old days alone');
  S({gasBy:'pct',gasPct:25}); const s=C.settings(d); assert.equal(C.perDay(s),9000); const g2=C.goalStatus(d,M); assert.equal(g2.daily,Math.round(g2.toGo/g2.days/.75)); }
console.log('core tests pass');
