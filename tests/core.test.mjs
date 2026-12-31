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
  assert.deepEqual(sp({gf:500}),[500,7500]); assert.deepEqual(sp({gf:0,w:'w3'}),[0,8000]); S({gas:9900}); assert.deepEqual(sp({gf:500}),[500,7500],'a new set amount leaves old days alone'); S({gas:2000});
  assert.equal(C.perDay({goal:12000,gas:2000,how:'day',pct:25,taxPct:0}),10000); assert.equal(C.perDay({goal:12000,gas:2000,how:'pct',pct:25,taxPct:0}),9000); assert.equal(C.perDay({goal:12000,gas:2000,how:'none',pct:25,taxPct:0}),12000); }
{ // Gig workers: separate goals, separate extra money, and bills paid from gig pay.
  const d=load(), bal=()=>C.balances(d), ok=()=>{ const a=C.accounts(d); assert.equal(a.checking+a.on,C.total(bal())); }; let n=0; const log=(w,amount,o={})=>put(d,{id:'d'+n++,t:'gig',date:'2027-01-20',amount,days:1,gf:0,...(w==='w1'?{}:{w}),...o});
  assert.deepEqual(C.workers(d).map(k=>[k.id,k.name,k.goal,k.then]),[['w1','Sam',12000,'house']]); const g1=C.goalStatus(d,M), b0=bal();
  put(d,{id:'gig-wa',t:'cat',name:'Alex money',flex:true,order:50}); put(d,{id:'wa',t:'worker',name:'Alex',how:'pct',pct:25,gas:0,goal:0,then:'gig-wa',order:1}); put(d,{id:'wb',t:'worker',name:'Kid',how:'none',pct:0,gas:0,goal:0,then:'fun',order:2}); assert.deepEqual(C.workers(d).map(k=>k.name),['Sam','Alex','Kid']);
  put(d,{id:`${M}:srv`,t:'goal',month:M,k:'srv',label:'Server',cat:'gig-wa',amount:1000,must:true,order:0,w:'wa'}); log('wa',10000,{gp:25,gf:null}); log('wb',5000);
  assert.deepEqual(C.goalStatus(d,M),g1,'other people’s pay leaves the first list alone'); let b=bal(); assert.deepEqual([b.gas-b0.gas,b['gig-wa'],b.fun-b0.fun,b.emergency-b0.emergency],[2500,7500,5000,0]); const w=C.goalStatus(d,M,'wa'); assert.deepEqual([w.need,w.toGo,w.days,w.extra],[1000,0,0,6500]); ok();
  assert.deepEqual([C.worker(d,'wa').how,C.worker(d,'w1').how],['pct','day'],'the gas choice survives saving');
  // a bill moves from a paycheck to gig pay
  const line=d.get(`${M}:store`), left=C.planStatus(d,M).left, f0=C.forecast(d,M,today), tot=C.total(bal()); assert.equal(line.amount,9000); put(d,{...line,dep:'gig:wa'}); assert.equal(C.planStatus(d,M).left,left+9000,'the paycheck gets it back'); assert.equal(C.planStatus(d,M).out,500000-9000);
  let s=C.goalStatus(d,M,'wa'); assert.deepEqual(s.goals.map(x=>[x.k,x.funded]),[['store',7500],['srv',0]]); assert.equal(C.gigPaid(d)[line.id],7500); let f=C.forecast(d,M,today); assert.equal(f.waiting,1500); assert.equal(f0.waiting,0); assert.equal(C.total(bal()),tot); ok();
  const r0=C.reserved(d).bills; log('wa',4000); assert.equal(C.reserved(d).bills,r0+1500,'covered money is held for the bill'); assert.equal(C.forecast(d,M,today).waiting,0); const bb=bal(); put(d,{...d.get(line.id),paid:today,paidAmt:8000}); assert.equal(C.total(bal()),C.total(bb)-8000); assert.equal(bal().bills,bb.bills-9000,'paying less frees the rest for the next item'); assert.equal(bal()['gig-wa'],bb['gig-wa']+1000); ok();
  // next month keeps it, and changing where extra goes leaves earlier months alone
  C.merge(d,C.startMonth(d,M)); assert.equal(d.get('2027-02:store').dep,'gig:wa'); assert.equal(d.get('2027-02:store').paid,null); assert.equal(d.get('2027-02:srv').w,'wa'); const x=bal(); put(d,{...d.get('wa'),'x_2027-02':'house'}); assert.deepEqual(bal(),x); assert.deepEqual([C.extraTo(C.worker(d,'wa'),M),C.extraTo(C.worker(d,'wa'),'2027-03')],['gig-wa','house']);
  // shortfalls go to a household worker, and removing someone keeps their money where it was
  assert.equal(C.houseWorker(d,'2027-02').id,'w1'); C.coverGap(d,'2027-02').forEach(r=>put(d,r)); assert.equal(C.planStatus(d,'2027-02').left,0); const y=bal(); put(d,{...d.get('wb'),del:true}); assert.deepEqual(bal(),y); assert.deepEqual(C.workers(d).map(k=>k.id),['w1','wa']); assert.equal(C.worker(d,'wb').name,'Kid');
  put(d,{...C.worker(d,'w1'),t:'worker',del:true}); assert.deepEqual(C.workers(d).map(k=>k.id),['wa']); assert.deepEqual(bal(),y); C.coverGap(d,'2027-02'); C.merge(d,C.startMonth(d,'2027-02')); assert(!d.get('2027-03:cushion'),'a removed person’s goals stop'); assert(d.get('2027-03:srv')); }
console.log('core tests pass');
