// A made-up budget for trying the app. Nothing here is real.
import { addDays, addMonth, dow, lastDay } from './core.js';
export function sample(today){
  const M = today.slice(0,7), out = [], add = r => out.push({...r, u:1, by:'plan'}), dd = n => `${M}-${String(n).padStart(2,'0')}`;
  add({id:'set',t:'set',start:M,gigName:'Sam',people:'Alex,Sam',gas:2000,goal:12000,taxPct:0,low:5000,emTarget:100000,estVisit:4000,estDown:3000,visitDow:2});
  [['groceries','Groceries',1],['restaurants','Restaurants',1],['gas','Gas',1],['misc','Misc.',1],['fun','Fun',1],['pet','Pet',1],['vet','Vet care',0],['rent','Rent',0],['utilities','Utilities',0],['bills','Bills',0],['annual','Annual',0],['emergency','Emergency',0],['payoff','Payoff',0],['taxes','Taxes',0]].forEach(([id,name,f],order)=>add({id,t:'cat',name,flex:!!f,order}));
  [['pay1','Paycheck',1,260000],['pay2','Paycheck',15,240000]].forEach(([k,label,d,amount])=>{ const got = dd(d)<=today; add({id:`${M}:${k}`,t:'dep',month:M,k,label,date:dd(d),amount,got:got?dd(d):null,actual:got?amount:null,rule:'day'}); });
  const L = (k,label,cat,amount,d,dep,x={}) => { const due = d?dd(d):null, paid = due && due<today ? due : null; add({id:`${M}:${k}`,t:'line',month:M,k,label,cat,amount,due,dep,paid,paidAmt:paid?amount:null,...x}); };
  L('rent','Rent','rent',120000,3,'pay1'); L('power','Electric','utilities',14000,8,'pay1'); L('net','Internet','utilities',7000,6,'pay1'); L('carins','Car insurance','bills',11000,5,'pay1'); L('fin','Vet financing','vet',4000,3,'pay1',{cherry:true}); L('stream','Streaming','fun',1800,11,'pay1');
  L('g1','Groceries, first half','groceries',40000,null,'pay1'); L('r1','Restaurants','restaurants',22000,null,'pay1'); L('gas','Gas','gas',12000,null,'pay1'); L('pet','Pet supplies','pet',8000,null,'pay1'); L('fun','Fun money','fun',14200,null,'pay1');
  L('car','Car payment','bills',38000,17,'pay2'); L('health','Health insurance','bills',52000,18,'pay2'); L('phone','Cell phone','bills',12000,21,'pay2'); L('store','Storage unit','bills',9000,27,'pay2'); L('g2','Groceries, second half','groceries',40000,null,'pay2'); L('misc','Household','misc',30000,null,'pay2'); L('r2','Restaurants','restaurants',50000,null,'pay2');
  let i = 1; for (let d=dd(1); d<=lastDay(M); d=addDays(d,1)) if (dow(d)===2) { const n=+d.slice(8); L(`visit-${i++}`,'Chemo visit','vet',3000,n,n<15?'pay1':'pay2',{visit:true,financed:null,monthly:null,payments:null}); }
  const P = addMonth(M,-1), pd = addDays(dd(1),-4); add({id:`${P}:visit-1`,t:'line',month:P,k:'visit-1',label:'Chemo visit',cat:'vet',amount:3500,due:pd,dep:'',paid:pd,paidAmt:3500,visit:true,financed:null,monthly:null,payments:null});
  // whatever the lines don't use goes to household, so each paycheck is fully planned
  for (const [k,pad] of [['pay1','fun'],['pay2','misc']]) { const dep=out.find(r=>r.t==='dep'&&r.k===k), used=out.filter(r=>r.t==='line'&&r.month===M&&r.dep===k).reduce((t,r)=>t+r.amount,0), l=out.find(r=>r.id===`${M}:${pad}`); l.amount += dep.amount-used; if (l.amount<0) { const x=out.find(r=>r.id===`${M}:${k==='pay1'?'r1':'r2'}`); x.amount += l.amount; l.amount = 0; } }
  [['goal-r','Restaurants, late in the month','restaurants',11000,true],['cushion','Cushion','misc',4000,true],['annual','Annual costs','annual',4000,false]].forEach(([k,label,cat,amount,must],order)=>add({id:`${M}:${k}`,t:'goal',month:M,k,label,cat,amount,order,must}));
  add({id:'debt-1',t:'debt',name:'Store card',balance:64000,order:0,balC:0,asOf:today,note:''}); add({id:'debt-2',t:'debt',name:'Old loan',balance:210000,order:1,balC:0,asOf:today,note:''});
  add({id:'open',t:'open',amount:0});
  return out;
}
