import * as C from './core.js';
import * as DB from './store.js';
import { createSync, newCode, normCode } from './sync.js';
import { sample } from './sample.js';

// The mailbox (supabase.sql). This key is meant to be public: it can only drop off and pick up encrypted data. Never put a secret or service_role key here.
const BOX = { url:'https://hncriweopaeddfyjbtzb.supabase.co', key:'sb_publishable_stgnrXglkqiMBnGn3u723A_Q7cBqaIH' };

// Inside a preview frame (such as a claude.ai artifact) the browser blocks WebRTC, service workers and downloads.
const PREVIEW = self !== top || 'claude' in self;

const $ = s => document.querySelector(s), main = $('#main'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = (n,o={}) => { const a = Math.abs(n), s = (a/100).toLocaleString('en-US',{minimumFractionDigits:o.short&&a%100===0?0:2,maximumFractionDigits:2}); return `${n<0?'−':''}$${s}`; };
const round = n => money(Math.round(n/100)*100,{short:true});
const cents = v => { const x = String(v ?? '').replace(/[$,\s]/g,''); return /^-?\d*\.?\d{0,2}$/.test(x) && /\d/.test(x) ? Math.round(parseFloat(x)*100) : null; };
const D = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d||1,12); };
const day = s => D(s).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'});
const md = s => D(s).toLocaleDateString('en-US',{month:'short',day:'numeric'});
const mname = (m,y) => D(m+'-01').toLocaleDateString('en-US',{month:'long',...(y?{year:'numeric'}:{})});
const now = () => globalThis.__TODAY__ || C.ymd(new Date());
const uid = () => Date.now().toString(36)+[...crypto.getRandomValues(new Uint8Array(6))].map(b=>b.toString(36)).join('');

const map = new Map(); let device, me = '', code = null, tab = 'home', month = null, lastU = 0, status = {}, sync, undo = null, calDay = null;
const set = () => C.settings(map), people = () => String(set().people||'').split(',').map(s=>s.trim()).filter(Boolean);
const mailCfg = () => { const s = set(); return s.sbOff ? null : s.sbUrl ? {url:s.sbUrl,key:s.sbKey} : BOX; };
const wname = id => C.worker(map,id).name || 'Gig work', team = () => C.workers(map), catName = id => id==='_free' ? 'Not assigned yet' : map.get(id)?.name || 'Not assigned yet';
const cards = () => C.accounts(map).cards, cardName = id => id ? map.get(id)?.name||'a card' : 'checking';
const payText = g => { const L = C.gigCards(g), rest = g.amount-L.reduce((t,c)=>t+g['p_'+c],0); return L.length ? [...L.map(c=>`${cardName(c)} ${money(g['p_'+c])}${g['b_'+c]?` to the bank${g['f_'+c]?`, ${money(g['f_'+c])} fee`:''}`:''}`), rest>0&&`${money(rest)} to checking`].filter(Boolean).join(', ') : ''; };
// The Gig tab opens on the person this phone belongs to.
let who = null; const current = () => { const L = team(), like = n => n && me && n.trim().toLowerCase()===me.trim().toLowerCase(); return L.find(k=>k.id===who) || L.find(k=>like(k.name)) || L[0]; };
const gasRule = k => k.how==='pct' ? {gp:k.pct,gf:null} : {gp:null,gf:k.how==='day'?k.gas:0};
const gasWord = g => g.gp!=null ? `${g.gp}%` : money(g.gf,{short:true});
const owner = () => { const k = C.houseWorker(map,month); return k?.name ? `${k.name}’s` : 'the gig-work'; };
const extraName = to => to==='house' ? 'emergency fund' : catName(to);
// Someone else's own card goes to the end of the list.
const cardsFor = id => { const L = team().filter(k=>k.name), rank = c => { const o = L.filter(k=>c.name.includes(k.name)); return !o.length ? 1 : o.some(k=>k.id===id) ? (id==='w1'?1:0) : 2; }; return cards().map((c,i)=>[c,i]).sort((a,b)=>rank(a[0])-rank(b[0])||a[1]-b[1]).map(x=>x[0]); };

async function put(list, msg, asPlan){
  const recs = [list].flat().map(r => ({...r, u: asPlan ? 1 : (lastU = Math.max(Date.now(), lastU+1)), by: asPlan ? 'plan' : device}));
  const before = recs.map(r => map.get(r.id) || {...r, del:true});
  const changed = C.merge(map, recs); if (!changed.length) return;
  try { await DB.saveRecs(changed); } catch { toast('This phone could not save that. Free up storage, then try again.'); return; }
  sync.changed(changed); render(); if (msg) { undo = before; toast(msg, true); }
}
async function apply(recs){ const ch = C.merge(map, recs); if (!ch.length) return; lastU = Math.max(lastU, ...ch.map(r=>r.u)); await DB.saveRecs(ch); pickMonth(); if (!sheet.open) render(); else dirty = true; sync.mailbox(mailCfg()); }
let dirty = false, tt;
function toast(t, canUndo){ clearTimeout(tt); $('#toast').innerHTML = `<div><span>${esc(t)}</span>${canUndo?'<button data-a="undo">Undo</button>':''}</div>`; tt = setTimeout(()=>{ $('#toast').innerHTML=''; }, canUndo?6000:4500); }
function pickMonth(){ const ms = C.months(map); if (month && ms.includes(month)) return; const m = now().slice(0,7); month = ms.includes(m) ? m : ms.find(x=>x>m) || ms.at(-1) || null; }

/* ---------- screens ---------- */
const icons = { home:'<path d="M3 8l9 6 9-6M3 7h18v11H3z"/>', bills:'<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/>', add:'<path d="M12 5v14M5 12h14"/>', gig:'<path d="M3 16V8h10v8M13 11h4l3 3v2M3 16h17"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/>', more:'<path d="M4 7h16M4 12h16M4 17h16"/>' };
function nav(){ const t = [['home','Envelopes'],['bills','Bills'],['add','Spend'],['gig','Gig'],['more','More']]; const cur = ['home','bills','gig'].includes(tab)?tab:'more';
  $('#nav').innerHTML = map.size ? t.map(([k,l])=>`<button data-a="${k==='add'?'spend':'tab'}" data-v="${k}" class="${k}" ${cur===k?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true">${icons[k]}</svg><span>${esc(l)}</span></button>`).join('') : ''; }
function chip(){
  if (PREVIEW) return '<button class="chip" data-a="tab" data-v="sync">Preview</button>';
  if (!code) return '<button class="chip" data-a="tab" data-v="sync">Not shared yet</button>';
  const behind = lastU > 1 && lastU > (status.sent||0), box = status.mailbox==='ok';
  const t = status.p2p==='connected' ? status.peers?.[0] ? `With ${status.peers[0]} now` : 'Connected now' : box ? (behind?'Sending…':'Synced') : behind ? 'Waiting to send' : 'Up to date here';
  return `<button class="chip ${status.p2p==='connected'||(box&&!behind)?'ok':''}" data-a="tab" data-v="sync">${esc(t)}</button>`;
}
function head(){
  const ms = C.months(map), i = ms.indexOf(month);
  $('#top').innerHTML = map.size && month ? `<div class="mon"><button data-a="mon" data-v="${ms[i-1]||''}" ${i>0?'':'disabled'} aria-label="Earlier month">‹</button><strong>${mname(month,true)}</strong><button data-a="mon" data-v="${ms[i+1]||''}" ${i<ms.length-1?'':'disabled'} aria-label="Later month">›</button></div>${chip()}` : '<strong class="brand">Household Budget</strong>';
}
function render(){
  dirty = false; head(); nav();
  if (!map.size) { main.innerHTML = code ? waiting() : welcome(); return; }
  const y = main.dataset.tab===tab ? scrollY : 0; main.dataset.tab = tab;
  main.innerHTML = ({home,bills,gig,more,plan,chemo,debt,activity,sync:syncView,settings:settingsView}[tab]||home)(); scrollTo(0,y);
}
const back = t => `<button class="back" data-a="tab" data-v="more">‹ More</button><h1>${t}</h1>`;

const waiting = () => '<section class="welcome"><h1>Getting your budget</h1><p>It appears here in a moment. If it doesn’t, open the app on the other phone too.</p><button class="big alt" data-a="nudge">Try again</button><button class="link" data-a="unjoin">Use a different code</button></section>';
function welcome(){ return `<section class="welcome"><h1>Set up this phone</h1>
  <label>Your first name<input id="wname" autocomplete="given-name" value="${esc(me)}"></label>
  <button class="big" data-a="import">Open a budget file</button><p>Pick a budget data file or a backup from another phone.</p>
  <button class="big alt" data-a="sample">Try it with sample numbers</button>
  ${PREVIEW?'':`<hr><label>Joining someone who already set theirs up?<input id="wcode" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="Household code"></label>
  <button class="big alt" data-a="join">Join their budget</button><p>On their phone: More, then Sharing.</p>`}</section>`; }

function pace(avail, m, cat){
  if (avail <= 0) return ''; const t = now(), last = C.lastDay(m); if (t > last) return ''; const from = t < m+'-01' ? m+'-01' : t;
  const refill = C.all(map,'dep').filter(d=>!d.got&&d.month===m&&d.date>from&&C.all(map,'line').some(l=>l.month===m&&l.dep===d.k&&!l.due&&l.cat===cat)).map(d=>d.date).sort()[0];
  const end = refill ? C.addDays(refill,-1) : last, days = Math.round((D(end)-D(from))/864e5)+1, till = refill ? ` until ${md(refill)}` : '';
  return days > 7 ? `about ${round(avail/days*7)} per week${till}` : `for ${days} more day${days===1?'':'s'}`; }
function home(){
  const b = C.balances(map), res = C.reserved(map), pl = C.planned(map,month), f = C.forecast(map,month,now()), cs = C.cats(map), s = set(), ac = C.accounts(map);
  const waiting = C.all(map,'dep').filter(d=>!d.got&&d.month>=(s.start||'')&&d.date<=C.addDays(now(),3)).sort((a,b)=>a.date<b.date?-1:1);
  const row = c => { const a = (b[c.id]||0)-(res[c.id]||0), p = pl[c.id], w = p?.now ? Math.max(0,Math.min(100,a/p.now*100)) : a>0?100:0;
    return `<li><button data-a="cat" data-v="${c.id}"><span class="n">${esc(c.name)}</span><span class="amt ${a<0?'neg':''}">${money(a)}</span>${c.flex?`<span class="bar"><i style="width:${w}%" class="${w<20?'lowb':''}"></i></span>`:''}<span class="sub">${a<0?'Over. Move money in to cover it.':c.flex?pace(a,month,c.id):''}${res[c.id]?`${c.flex&&a>0&&pace(a,month,c.id)?', plus ':''}${money(res[c.id])} held for bills`:''}</span></button></li>`; };
  const rest = cs.filter(c=>!c.flex && ((b[c.id]||0)!==0 || res[c.id] || ['emergency','payoff'].includes(c.id)));
  return `<section class="total"><p>In checking</p><p class="sum ${ac.checking<0?'neg':''}">${money(ac.checking)}</p>${ac.cards.length?`<button class="low" data-a="tab" data-v="gig">Plus ${money(ac.on)} on cards</button>`:''}${f.low?`<button class="low ${f.low.bal<0?'bad':f.low.bal<s.low?'warn':''}" data-a="tab" data-v="bills">Lowest point ahead: ${money(f.low.bal)} on ${md(f.low.d)}</button>`:''}</section>
  ${waiting.map(d=>`<section class="note"><p><strong>${esc(d.label)}</strong>, ${money(d.amount)}, ${d.date<now()?'was due':'due'} ${day(d.date)}</p><button data-a="got" data-v="${d.id}">It arrived</button></section>`).join('')}
  ${b._free ? `<section class="note ${b._free<0?'bad':''}"><p>${b._free>0?`<strong>${money(b._free)}</strong> hasn’t been put in an envelope`:`Your envelopes hold <strong>${money(-b._free)}</strong> more than you really have`}</p><button data-a="move" data-v="${b._free>0?'_free':''}">${b._free>0?'Put it somewhere':'Take it from one'}</button></section>`:''}
  ${C.twins(map).slice(0,3).map(([a,b])=>`<section class="note"><p><strong>Entered twice?</strong> ${esc(money(Math.abs(a.amount)))} ${esc(catName(a.cat))}: ${[a,b].map(x=>esc([x.who,x.note,md(x.date)].filter(Boolean).join(', '))).join(' and ')}</p><div><button data-a="dropdup" data-v="${esc(b.id)}">Delete one</button><button data-a="keepdup" data-v="${esc(b.id)}">Keep both</button></div></section>`).join('')}
  ${nextMonthNote()}
  <div class="hrow"><h2>To spend</h2><button class="link" data-a="reorder">Reorder</button></div><ul class="ledger">${cs.filter(c=>c.flex).map(row).join('')}</ul>
  ${rest.length?`<h2>Set aside</h2><ul class="ledger">${rest.map(row).join('')}</ul>`:''}`;
}
function nextMonthNote(){ const n = C.addMonth(month,1), t = now(); return !C.months(map).includes(n) && t >= C.addDays(C.lastDay(month),-7) ? `<section class="note"><p>Time to set up <strong>${mname(n)}</strong></p><button data-a="start">Set up ${mname(n)}</button></section>` : ''; }

function chart(f){
  const W=340,H=120,xs=f.days; if (xs.length<2) return ''; const max=Math.max(...xs.map(d=>d.bal),1), min=Math.min(0,...xs.map(d=>d.bal)), X=i=>6+i*(W-12)/(xs.length-1), Y=v=>12+(max-v)/(max-min||1)*(H-24);
  let p=''; xs.forEach((d,i)=>{ p+= i?`H${X(i).toFixed(1)}V${Y(d.bal).toFixed(1)}`:`M${X(0)} ${Y(d.bal).toFixed(1)}`; }); const li=xs.indexOf(f.low);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected checking balance, lowest ${money(f.low.bal)} on ${md(f.low.d)}"><line x1="6" x2="${W-6}" y1="${Y(0)}" y2="${Y(0)}"/><path d="${p}"/><circle cx="${X(li)}" cy="${Y(f.low.bal)}" r="5"/></svg><div class="ends"><span>${md(xs[0].d)}</span><span>${md(xs.at(-1).d)}</span></div>`;
}
const gigNote = (l,gp) => `From ${wname(C.gigDep(l))}’s gig pay, ${(gp[l.id]||0)>=l.amount?'covered':`${money(gp[l.id]||0)} so far`}`;
function bills(){
  const f = C.forecast(map,month,now()), s = set(), gp = C.gigPaid(map), all = C.all(map,'line').filter(l=>l.due&&l.month===month&&!(l.visit&&!l.dep)).sort((a,b)=>a.due<b.due?-1:a.due>b.due?1:b.amount-a.amount);
  const deps = C.all(map,'dep').filter(d=>d.month===month), past = all.filter(l=>!l.paid&&l.due<now()), by = {}; for (const l of all) (by[l.due] ||= []).push(l);
  const first = C.dow(month+'-01'), n = +C.lastDay(month).slice(8), bal = Object.fromEntries(f.days.map(d=>[d.d,d.bal])); let grid = '<i></i>'.repeat(first);
  for (let i=1;i<=n;i++) { const d = `${month}-${String(i).padStart(2,'0')}`, L = by[d]||[], open = L.filter(l=>!l.paid), dep = deps.some(x=>(x.got||x.date)===d); grid += `<button data-a="day" data-v="${d}" class="${d===now()?'today':''} ${calDay===d?'sel':''} ${d in bal && bal[d]<0?'bad':''}" aria-label="${day(d)}, ${L.length} bill${L.length===1?'':'s'}${dep?', payday':''}"><b>${i}</b><span>${dep?'<u class="pay"></u>':''}${open.length?'<u></u>':L.length?'<u class="done"></u>':''}</span></button>`; }
  const show = calDay && calDay.startsWith(month) ? {[calDay]:by[calDay]||[]} : by;
  return `<h1>Bills</h1><section class="fore ${f.low?.bal<0?'bad':f.low?.bal<s.low?'warn':''}">${f.low?`<p><strong>${f.low.bal<0?`You’d run short by ${money(-f.low.bal)} on ${md(f.low.d)}.`:f.low.bal<s.low?`Cutting it close: ${money(f.low.bal)} left on ${md(f.low.d)}.`:`You stay above ${money(f.low.bal)}. The low point is ${md(f.low.d)}.`}</strong></p>`:''}${chart(f)}<p class="sub">Counts unpaid bills, paychecks still to come, and spending your envelopes evenly.${cards().length?' Everyday spending comes off the cards first.':''}</p>${f.waiting?`<p class="sub">Doesn’t count ${money(f.waiting)} of bills still waiting on gig pay.</p>`:''}</section>
  <div class="cal" aria-label="Calendar">${['S','M','T','W','T','F','S'].map(x=>`<em>${x}</em>`).join('')}${grid}</div><p class="key"><u></u> bill due <u class="done"></u> paid <u class="pay"></u> payday</p>
  ${calDay?'<button class="link" data-a="day" data-v="">Show the whole month</button>':past.length>1?`<button class="link" data-a="paypast">Mark ${past.length} past bills as paid</button>`:''}
  ${Object.entries(show).map(([d,L])=>`<h3>${day(d)}${d in bal&&d>=now()?`<span>${money(bal[d])} left</span>`:''}</h3>${L.length?`<ul class="ledger tick">${L.map(l=>`<li><button class="tickb" role="checkbox" aria-checked="${!!l.paid}" data-a="pay" data-v="${l.id}" aria-label="${esc(l.label)} paid"></button><button data-a="line" data-v="${l.id}"><span class="n">${esc(l.label)}</span><span class="amt">${money(l.paid?C.paidOf(l):l.amount)}</span><span class="sub">${l.paid?`Paid ${md(l.paid)}`:[C.gigDep(l)&&esc(gigNote(l,gp)),l.due<now()&&'Past due date'].filter(Boolean).join('. ')}</span></button></li>`).join('')}</ul>`:'<p class="pad">No bills this day.</p>'}`).join('')}
  <button class="big alt" data-a="newline" data-v="bill">Add a bill</button>`;
}

function gig(){
  const L = team(), k = current(), tabs = `<div class="seg" role="group" aria-label="Gig workers">${L.map(x=>`<button data-a="who" data-v="${esc(x.id)}" aria-pressed="${x.id===k.id}">${esc(x.name||'Gig work')}</button>`).join('')}<button class="plus" data-a="newworker" aria-label="Add a gig worker">+ Add</button></div>`;
  if (!k) return `${tabs}<h1>Gig</h1><p class="pad">Add someone who does gig work to track what they earn and what it goes toward.</p>`;
  const g = C.goalStatus(map,month,k.id), s = set(), logs = C.all(map,'gig').filter(x=>C.workerOf(x)===k.id&&C.monthFor(map,x.date)===month).sort((a,b)=>a.date<b.date?1:-1), gross = logs.reduce((t,x)=>t+x.amount,0), part = f => logs.reduce((t,x)=>t+C.gigSplit(s,x)[f],0), rule = gasRule(k), to = C.extraTo(k,month), m = mname(month), house = to==='house', has = g.goals.length;
  const gas = k.how==='none'||(rule.gf===0) ? '' : `Includes ${gasWord(rule)}${k.how==='day'?' per day':''} for gas. `;
  const top = !g.need ? [`Earned in ${m}`,money(gross),has?'':house?'Your paychecks cover this month.':'Nothing on the list yet.'] : !g.toGo ? ['Goal reached',`${money(g.extra,{short:true})} extra`,`It goes to ${g.goals.some(x=>x.funded<x.amount)?'the next items below':esc(extraName(to))}.`]
    : k.goal ? [`${g.days} day${g.days===1?'':'s'} left in ${m}`,`${money(g.daily,{short:true})} per day`,`${gas}${money(g.toGo)} still to cover.`] : [`Left to cover in ${m}`,money(g.toGo),`${money(gross)} earned so far${part('gas')?`, ${money(part('gas'))} of it for gas`:''}.`];
  return `${tabs}<div class="hrow"><h1>${esc(k.name||'Gig work')}</h1><button class="link" data-a="editworker" data-v="${esc(k.id)}">Goal and gas</button></div><section class="total"><p>${top[0]}</p><p class="sum">${top[1]}</p><p class="sub">${top[2]}</p></section>
  <button class="big" data-a="newgig" data-v="${esc(k.id)}">Log a day</button>
  <h2>What it covers</h2><ul class="ledger">${g.goals.map(x=>`<li><button data-a="${x.bill?'line':'goal'}" data-v="${x.id}"><span class="n">${esc(x.label)}</span><span class="amt">${money(x.amount)}</span><span class="bar"><i style="width:${x.amount?x.funded/x.amount*100:x.bill?100:0}%"></i></span><span class="sub">${x.funded>=x.amount?'Covered':`${money(x.funded)} so far`}${x.paid?`, paid ${md(x.paid)}`:x.bill&&x.due?`, due ${md(x.due)}`:''}${x.must?'':', after the goal is met'}</span></button></li>`).join('')}${house?`<li class="plain"><span class="n">${has?'Then emergency':'Emergency'} fund, up to ${money(s.emTarget,{short:true})}</span></li><li class="plain"><span class="n">Then debts, through Payoff</span></li>`:`<li class="plain"><span class="n">${has?'Then ':''}${esc(catName(to))}</span><span class="amt">${money(g.extra)}</span></li>`}</ul><button class="link" data-a="newgoal" data-v="${esc(k.id)}">Add something to cover</button>
  ${cards().length?`<h2>Cards</h2><ul class="ledger">${cardsFor(k.id).map(c=>`<li><button data-a="card" data-v="${c.id}"><span class="n">${esc(c.name)}</span><span class="amt ${c.bal<0?'neg':''}">${money(c.bal)}</span><span class="sub">${logs.some(x=>x['p_'+c.id])?`${money(logs.reduce((t,x)=>t+(x['p_'+c.id]||0),0))} earned this month`:''}</span></button></li>`).join('')}</ul><button class="link" data-a="newcard">Add a card</button>`:'<button class="big alt" data-a="setcards">Set up pay cards</button>'}
  <h2>Days worked</h2>${logs.length?`<p class="sub pad">${money(gross)} earned, ${money(part('net'))} after ${[part('gas')&&'gas',s.taxPct&&'taxes',part('fee')&&'fees'].filter(Boolean).join(' and ')||'nothing taken out'}</p><ul class="ledger">${logs.map(x=>`<li><button data-a="editgig" data-v="${x.id}"><span class="n">${day(x.date)}</span><span class="amt">${money(x.amount)}</span><span class="sub">${esc([payText(x),x.note].filter(Boolean).join('. '))}</span></button></li>`).join('')}</ul>`:'<p class="pad">No days logged yet this month.</p>'}
  ${s.taxPct?'':`<p class="sub pad">Taxes aren’t being set aside. 10% of this month would be ${money(Math.round(gross*.1))}. You can turn that on in Settings.</p>`}`;
}

function more(){ const fin = C.financing(map,C.addMonth(now().slice(0,7),1)), ds = C.debts(map), it = [['plan','Monthly plan','Paychecks, amounts and bills'],['chemo','Chemo',fin.count?`${money(fin.amount)} due to financing next month`:'Visits and payments'],['debt','Debts',`${money(ds.reduce((t,d)=>t+d.left,0))} left`],['activity','Activity','Everything entered this month'],['sync','Sharing',code?'Connected to a household':'Connect the other phone'],['settings','Settings and backup','Names, colors, goals, backup file']];
  return `<h1>More</h1><ul class="ledger menu">${it.map(([k,l,d])=>`<li><button data-a="tab" data-v="${k}"><span class="n">${l}</span><span class="sub">${esc(d)}</span></button></li>`).join('')}</ul>`; }

function plan(){
  const p = C.planStatus(map,month), n = C.addMonth(month,1), L = team(), need = L.reduce((t,k)=>t+C.goalStatus(map,month,k.id).need,0), gl = p.lines.filter(C.gigDep), gp = C.gigPaid(map);
  return back(`${mname(month)} plan`)+`<section class="total"><p>${p.left<0?'Over your paychecks by':'Left to assign'}</p><p class="sum ${p.left<0?'neg':''}">${money(Math.abs(p.left))}</p><p class="sub">${money(p.income)} coming in, ${money(p.out)} planned${need?`, plus ${money(need)} from ${esc(L.length===1&&L[0].name||'gig work')}`:''}</p>${p.left<0?`<button class="big" data-a="cover">Move it to ${esc(owner())} list</button><p class="sub">Takes it out of flexible spending, restaurants first, so no bill depends on it.</p>`:''}</section>
  ${p.deps.map(d=>{ const L = p.lines.filter(l=>l.dep===d.k).sort((a,b)=>(a.due||'9')<(b.due||'9')?-1:1); return `<h2>${esc(d.label)}, ${md(d.date)}</h2><ul class="ledger"><li><button data-a="dep" data-v="${d.id}"><span class="n">${d.got?`Arrived ${md(d.got)}`:'Expected'}</span><span class="amt">${money(d.have)}</span><span class="sub">${d.left<0?`${money(-d.left)} too much planned`:d.left?`${money(d.left)} not assigned`:'Every dollar has a job'}</span></button></li>${L.map(l=>`<li><button data-a="line" data-v="${l.id}"><span class="n">${esc(l.label)}</span><span class="amt">${money(l.amount)}</span><span class="sub">${esc(catName(l.cat))}${l.due?`, due ${md(l.due)}`:''}</span></button></li>`).join('')}</ul>`; }).join('')}
  ${[...new Set(gl.map(C.gigDep))].map(w=>`<h2>${esc(wname(w))}’s gig pay</h2><ul class="ledger">${gl.filter(l=>C.gigDep(l)===w).sort((a,b)=>(a.due||'9')<(b.due||'9')?-1:1).map(l=>`<li><button data-a="line" data-v="${l.id}"><span class="n">${esc(l.label)}</span><span class="amt">${money(l.amount)}</span><span class="sub">${esc(catName(l.cat))}${l.due?`, due ${md(l.due)}`:''}, ${l.paid?'paid':(gp[l.id]||0)>=l.amount?'covered':`${money(gp[l.id]||0)} so far`}</span></button></li>`).join('')}</ul>`).join('')}
  <button class="big alt" data-a="newline">Add to the plan</button>${C.months(map).includes(n)?'':`<button class="big alt" data-a="start">Set up ${mname(n)}</button>`}`;
}
function chemo(){
  const v = C.visits(map), t = now().slice(0,7), s = set(), from = [t,month].sort()[1], fin = v.reduce((a,x)=>a+(x.financed||0),0), down = v.filter(x=>x.paid).reduce((a,x)=>a+C.paidOf(x),0), proj = [0,1,2,3,4,5].map(i=>C.financing(map,C.addMonth(from,i))), mx = Math.max(...proj.map(p=>p.amount),1);
  return back('Chemo')+`<section class="total"><p>Paid at visits so far</p><p class="sum">${money(down)}</p><p class="sub">${v.filter(x=>x.paid).length} visits done, ${v.filter(x=>!x.paid).length} planned.${s.cherryLimit?` ${money(Math.max(0,s.cherryLimit-fin))} of financing left.`:''}</p></section>
  <h2>Financing payments ahead</h2><ul class="ledger">${proj.map(p=>`<li class="plain"><span class="n">${mname(p.month)}</span><span class="amt">${money(p.amount)}</span><span class="bar"><i style="width:${p.amount/mx*100}%"></i></span><span class="sub">${p.count} visit${p.count===1?'':'s'} being paid off${p.guessed?`, ${p.guessed} estimated at ${money(s.estVisit,{short:true})}`:''}</span></li>`).join('')}</ul><p class="sub pad">Only counts visits listed below. Open a visit and enter its real plan to replace the estimate.</p>
  <h2>Visits</h2><ul class="ledger">${v.map(x=>`<li><button data-a="visit" data-v="${x.id}"><span class="n">${day(x.due)}</span><span class="amt">${money(x.paid?C.paidOf(x):x.amount)}</span><span class="sub">${x.paid?'Paid at visit':'Planned'}. ${x.monthly!=null?`Financed at ${money(x.monthly)} per month${x.payments?` for ${x.payments} months`:''}`:'Financing plan not entered'}</span></button></li>`).join('')}</ul><button class="big alt" data-a="newvisit">Add a visit</button>`;
}
function debt(){
  const ds = C.debts(map), b = C.balances(map), left = ds.reduce((t,d)=>t+d.left,0), paid = ds.reduce((t,d)=>t+d.paid,0);
  return back('Debts')+`<section class="total"><p>Left to pay</p><p class="sum">${money(left)}</p><p class="sub">${paid?`${money(paid)} paid so far. `:''}${money(b.payoff||0)} ready in Payoff.</p></section><ul class="ledger">${ds.map(d=>`<li><button data-a="debtsheet" data-v="${d.id}"><span class="n">${esc(d.name)}</span><span class="amt">${money(d.left)}</span><span class="bar"><i style="width:${d.balance?Math.min(100,d.paid/d.balance*100):100}%"></i></span><span class="sub">${d.left?`Balance checked ${D(d.asOf).toLocaleDateString('en-US',{month:'short',year:'numeric'})}`:'Paid off'}</span></button></li>`).join('')}</ul><button class="big alt" data-a="newdebt">Add a debt</button><p class="sub pad">Before paying an old debt, confirm who owns it and the current balance. A payment can affect how long they have to sue.</p>`;
}
function acts(cat, card){
  const o = [], on = x => !card||x.acct===card;
  for (const t of C.all(map,'tx')) if ((!cat||t.cat===cat)&&on(t)) o.push({d:t.date,c:t.c||0,l:t.note||(t.debt?map.get(t.debt)?.name:'')||catName(t.cat),s:[catName(t.cat),t.who,!card&&t.acct&&cardName(t.acct)].filter(Boolean).join(', '),n:-t.amount,a:'edittx',id:t.id});
  for (const l of C.all(map,'line')) if (l.paid&&on(l)&&(!cat||l.cat===cat)&&(l.month>=(set().start||''))) o.push({d:l.paid,c:l.u,l:l.label,s:catName(l.cat)+(!card&&l.acct?`, ${cardName(l.acct)}`:''),n:-C.paidOf(l),a:l.visit?'visit':'line',id:l.id});
  if (!card) for (const m of C.all(map,'move')) if (!cat||m.from===cat||m.to===cat) o.push({d:m.date,c:m.c||0,l:`Moved ${catName(m.from)} to ${catName(m.to)}`,s:m.who||'',n:cat?(m.to===cat?m.amount:-m.amount):m.amount,a:'editmove',id:m.id,plain:!cat});
  if (!cat&&!card) for (const d of C.all(map,'dep')) if (d.got) o.push({d:d.got,c:d.u,l:d.label,s:'Paycheck',n:d.actual??d.amount,a:'dep',id:d.id});
  if (!cat) for (const g of C.all(map,'gig')) { const n = card ? (g['b_'+card]?0:g['p_'+card]||0) : g.amount-C.gigSplit(set(),g).fee; if (n||!card) o.push({d:g.date,c:g.c||0,l:wname(C.workerOf(g)),s:card?g.note||'':[payText(g),g.note].filter(Boolean).join('. '),n,a:'editgig',id:g.id}); }
  for (const x of C.all(map,'xfer')) { const fee = x.fee||0; if (cat ? x.cat!==cat||!fee : card && x.from!==card && x.to!==card) continue; o.push({d:x.date,c:x.c||0,l:cat?`Fee, ${cardName(x.from)}`:`${cardName(x.from)} to ${cardName(x.to)}`,s:cat?'':[x.who,fee&&`${money(fee)} fee from ${catName(x.cat)}`].filter(Boolean).join(', '),n:cat?-fee:card===x.to?x.amount-fee:card?-x.amount:x.amount-fee,a:'editxfer',id:x.id,plain:!cat&&!card}); }
  return o.sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:b.c-a.c);
}
const inMonth = x => x.a==='dep' ? map.get(x.id).month===month : C.monthFor(map,x.d)===month;
const actList = L => L.length ? `<ul class="ledger">${L.map(x=>`<li><button data-a="${x.a}" data-v="${x.id}"><span class="n">${esc(x.l)}</span><span class="amt ${x.n>0&&!x.plain?'pos':''}">${x.n>0&&!x.plain?'+':''}${money(x.plain?x.n:Math.abs(x.n))}</span><span class="sub">${md(x.d)}${x.s?`, ${esc(x.s)}`:''}</span></button></li>`).join('')}</ul>` : '<p class="pad">Nothing here yet.</p>';
function activity(){ return back('Activity')+actList(acts().filter(inMonth)); }

function syncView(){
  if (PREVIEW) return back('Sharing')+'<section class="stack"><p>This is a preview, so it can’t connect to another phone. Sharing, offline use and backups work once the app is on its own website and installed.</p><p>What you enter here stays in this browser and may not be kept.</p></section>';
  const p = {looking:mailCfg()?'The other phone isn’t open right now. Changes wait in the mailbox.':'Looking for the other phone. It needs to have the app open too.',connected:`Connected to ${status.peers?.join(', ')||'the other phone'}.`,unavailable:'Can’t reach the connection service. Check your internet.',blocked:`Found the other phone, but one of your networks blocks direct connections. ${mailCfg()?'Changes go through the mailbox instead.':'Try the same Wi-Fi, or turn on the mailbox.'}`,off:'Off'}[status.p2p]||'';
  if (!code) return back('Sharing')+`<section class="stack"><p>Sharing keeps two phones on the same budget. Everything is encrypted with a household code only your phones have.</p><button class="big" data-a="makecode">Create a household code</button><label>Or enter the other phone’s code<input id="wcode" autocapitalize="characters" autocomplete="off" spellcheck="false"></label><button class="big alt" data-a="join">Join</button></section>`;
  return back('Sharing')+`<section class="stack"><h2>Phone to phone</h2><p>${esc(p)}</p>${status.last?`<p class="sub">Last exchange ${new Date(status.last).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</p>`:''}<button class="big alt" data-a="nudge">Sync now</button>
  <h2>Household code</h2><p class="code" id="hcode">${esc(code)}</p><div class="two"><button class="big alt" data-a="copycode">Copy</button>${navigator.share?'<button class="big alt" data-a="sharecode">Send it</button>':''}</div><p class="sub">Anyone with this code can see and change your budget. Send it only to each other.</p>
  <h2>Mailbox</h2><p>${!mailCfg()?'Off. Changes only sync while you both have the app open.':status.mailbox==='ok'?'On. Changes reach the other phone even if the app is closed there. They’re encrypted before they leave this phone.':esc(status.mailErr||'Connecting…')}</p><button class="big alt" data-a="${mailCfg()?'offbox':'onbox'}">${mailCfg()?'Turn off':'Turn on'}</button>
  <h2>Leave</h2><button class="link danger" data-a="leave">Stop sharing on this phone</button></section>`;
}
function settingsView(){
  const s = set(), f = (k,l,v,h='')=>`<label>${l}<input data-set="${k}" inputmode="decimal" value="${v}">${h?`<small>${h}</small>`:''}</label>`, m = v => (v/100).toFixed(2).replace(/\.00$/,'');
  return back('Settings and backup')+`<section class="stack"><label>Your name on this phone<input id="myname" value="${esc(me)}"></label>
  <h2>Colors</h2><div class="themes">${[['forest','Forest'],['ocean','Ocean'],['plum','Plum'],['graphite','Graphite']].map(([k,l])=>`<button data-theme="${k}" data-a="theme" data-v="${k}" aria-pressed="${document.documentElement.dataset.theme===k}"><i></i><b></b><span>${l}</span></button>`).join('')}</div><p class="sub">Only changes this phone.</p>
  <h2>Gig work</h2><p>Each person’s goal, gas and bills are on the Gig tab.</p><button class="big alt" data-a="tab" data-v="gig">Open the Gig tab</button>${f('taxPct','Set aside for taxes, %',s.taxPct,'From all gig pay. 0 turns it off.')}
  <h2>Warnings and savings</h2>${f('low','Warn me when the balance could drop below',m(s.low))}${f('emTarget','Emergency fund target',m(s.emTarget))}
  <h2>Chemo</h2>${f('estVisit','Estimated financing payment per visit, per month',m(s.estVisit))}${f('estDown','Estimated cost at each visit',m(s.estDown))}${f('cherryLimit','Total financing approved',s.cherryLimit?m(s.cherryLimit):'','Leave blank if you don’t know')}<button class="big" data-a="saveset">Save settings</button>
  <h2>Balances</h2><p>Enter what’s really in checking${cards().length?' and on each card':''}, to start out or whenever they don’t match the app.</p><button class="big alt" data-a="match">Enter real balances</button>
  <h2>Backup</h2><div class="two">${PREVIEW?'':'<button class="big alt" data-a="export">Save a backup</button>'}<button class="big alt" data-a="import">Open a file</button></div>${PREVIEW?'':`<button class="link" data-a="csv">Export ${mname(month)} as a spreadsheet</button>`}<p class="sub">Backups aren’t encrypted. Keep them private.</p>
  <h2>Start over</h2><button class="link danger" data-a="wipe">Erase this phone’s copy</button></section>`;
}

/* ---------- sheets (forms) ---------- */
let onSave = null, onDel = null;
function open(title, body, { save='Save', del, submit, extra='' }={}){
  onSave = submit; onDel = del?.run;
  sheet.innerHTML = `<form><div class="sh"><h2>${title}</h2><button type="button" data-a="close" aria-label="Close">×</button></div>${body}<p class="err" role="alert"></p>${submit?`<button type="button" class="big" data-a="save">${save}</button>`:''}${extra}${del?`<button type="button" class="link danger" data-a="del">${del.label}</button>`:''}</form>`;
  if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; sheet.querySelector('[data-focus]')?.focus();
}
let answer = null;
const ask = (title, text, yes) => new Promise(done => { answer = done; open(esc(title), `<p class="pad">${esc(text)}</p>`, { save:esc(yes), submit:()=>{ answer=null; close(); done(true); }, extra:'<button type="button" class="big alt" data-a="close">Cancel</button>' }); });
const close = () => { if (sheet.open) sheet.close(); };
sheet.addEventListener('close', () => { const a=answer; answer=null; a?.(false); if (dirty) render(); });
const err = t => { const e = sheet.querySelector('.err'); if (e) { e.textContent = t; e.scrollIntoView({block:'nearest'}); } };
const v = n => sheet.querySelector(`[name=${n}]`)?.value?.trim();
const I = (n,l,val='',o='') => `<label>${l}<input name="${n}" value="${esc(val)}" ${o}></label>`;
const $m = (n,l,c,o='') => I(n,l,c==null?'':(c/100).toFixed(2),`inputmode="decimal" autocomplete="off" placeholder="0.00" ${o}`);
const Dt = (n,l,d,o='') => `<label>${l}<input type="date" name="${n}" value="${d||''}" ${o}></label>`;
const Sel = (n,l,opts,cur) => `<label>${l}<select name="${n}">${opts.map(([k,t])=>`<option value="${esc(k)}" ${k===cur?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
const catOpts = () => C.cats(map).map(c=>[c.id,c.name]);
const amount = (n,what='an amount') => { const c = cents(v(n)); if (c===null || c<0) { err(`Enter ${what}, like 24.50.`); return null; } return c; };
const okDate = n => { const d = v(n); if (!/^\d{4}-\d\d-\d\d$/.test(d||'')) { err('Pick a date.'); return null; } return d; };
const whoField = cur => { const p=[...new Set([me,cur,...people()].filter(Boolean))]; return p.length>1 ? Sel('who','Who',p.map(x=>[x,x]),cur||me) : ''; };

// "Paid with" appears only once there are cards. Without the field, a record keeps what it had.
const payField = cur => { const a = C.accounts(map), L = a.cards.map(c=>[c.id,`${c.name}, ${money(c.bal)}`]); if (cur && !a.cards.some(c=>c.id===cur)) L.push([cur,cardName(cur)]); return L.length ? Sel('acct','Paid with',[['',`Checking, ${money(a.checking)}`],...L],cur||'') : ''; };
const payWith = old => { const a = v('acct'); return a===undefined ? old||null : a||null; };
const lastPaid = () => { const t = C.all(map,'tx').filter(t=>t.dev===device&&t.cat!=='_free').sort((a,b)=>(b.c||0)-(a.c||0))[0]; return cards().some(c=>c.id===t?.acct) ? t.acct : ''; };
const entry = t => `${money(Math.abs(t.amount))}${t.amount<0?' refund to':' from'} ${catName(t.cat)}${t.note?` (${t.note})`:''} was entered${t.who?` by ${t.who}`:''} for ${day(t.date)}`;
function spend(cat, t){
  const b = C.balances(map), res = C.reserved(map), pick = t?.cat||cat||''; const cs = C.cats(map).filter(c=>c.flex||(b[c.id]||0)||c.id===pick);
  open(t?'Edit spending':'Spend', `<label class="amtin"><span>Amount</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" data-focus value="${t?(Math.abs(t.amount)/100).toFixed(2):''}"></label>
    <fieldset class="picks"><legend>From</legend>${cs.map(c=>`<label><input type="radio" name="cat" value="${c.id}" ${c.id===pick?'checked':''}><span>${esc(c.name)}<small>${money((b[c.id]||0)-(res[c.id]||0))}</small></span></label>`).join('')}</fieldset>
    ${payField(t?t.acct:lastPaid())}${I('note','Where or what (optional)',t?.note||'','maxlength="80" autocomplete="off"')}<div class="two">${Dt('date','Date',t?.date||now())}${whoField(t?.who)}</div><label class="chk"><input type="checkbox" name="refund" ${t?.amount<0?'checked':''}> This was a refund</label><p class="sub">Paying a listed bill? Check it off under Bills instead.</p>`,
    { save:t?'Save':'Save spending', del:t&&{label:'Delete this',run:()=>put({...t,del:true},'Deleted')}, submit:async()=>{ const n = amount('amount'), d = okDate('date'), c = sheet.querySelector('[name=cat]:checked')?.value; if (n===null||!d) return; if (!n) return err('Enter an amount, like 24.50.'); if (!c) return err('Pick which envelope it came from.');
      const a = sheet.querySelector('[name=refund]').checked?-n:n, left = (b[c]||0)-(res[c]||0)-a+(t&&t.cat===c?t.amount:0), r = {...(t||{id:uid(),t:'tx',c:Date.now(),dev:device}),date:d,cat:c,amount:a,note:v('note'),who:v('who')||me,acct:payWith(t?.acct)}, twin = !t && C.twinOf(map,r);
      if (twin) { if (!await ask('Already entered?', `${entry(twin)}. Save this one too?`, 'Save it too')) return; r.ok = true; } else close();
      put(r, `${catName(c)}: ${money(left)} left${r.acct?`. Paid with ${cardName(r.acct)}`:''}`); } });
}
function moveSheet(from,to,m){ const opts=[['_free','Not assigned yet'],...catOpts()]; open(m?'Edit move':'Move money', `${$m('amount','Amount',m?.amount ?? (from==='_free'?Math.max(0,C.balances(map)._free):null),'data-focus')}${Sel('from','From',opts,m?.from||from||'restaurants')}${Sel('to','To',opts,m?.to||to||(from==='_free'?'emergency':'_free'))}`, { save:m?'Save':'Move money', del:m&&{label:'Delete this move',run:()=>put({...m,del:true},'Deleted')}, submit:()=>{ const n=amount('amount'); if (n===null) return; if (!n) return err('Enter an amount.'); if (v('from')===v('to')) return err('Pick two different envelopes.'); const r={...(m||{id:uid(),t:'move',c:Date.now(),date:now(),who:me}),from:v('from'),to:v('to'),amount:n}; close(); put(r,`Moved ${money(n)} to ${catName(r.to)}`); } }); }
function catSheet(id){ const b=C.balances(map), r=C.reserved(map)[id]||0, a=(b[id]||0)-r; open(esc(catName(id)), `<p class="sum ${a<0?'neg':''}">${money(a)}</p>${r?`<p class="sub">Plus ${money(r)} held for unpaid bills</p>`:''}<div class="two"><button type="button" class="big" data-a="spend" data-v="${id}">Spend</button><button type="button" class="big alt" data-a="move" data-v="${a>0?id:''}" data-to="${a>0?'':id}">Move money</button></div><h3>Activity</h3>${actList(acts(id).slice(0,40))}`); }
function orderSheet(){
  const cs = C.cats(map), list = (l,L) => `<h3>${l}</h3><ul class="ledger order">${L.map(c=>`<li data-id="${esc(c.id)}"><span class="n">${esc(c.name)}</span><button type="button" class="grip" aria-label="Move ${esc(c.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg></button></li>`).join('')}</ul>`;
  open('Reorder envelopes', `<p class="pad">Drag the handle to move an envelope. Both phones get the new order.</p>${list('To spend',cs.filter(c=>c.flex))}${list('Set aside',cs.filter(c=>!c.flex))}`, { save:'Save order', submit:()=>{
    const out = [...sheet.querySelectorAll('.order li')].map((x,i)=>({...map.get(x.dataset.id),order:i})).filter(r=>r.order!==map.get(r.id).order); close(); out.length ? put(out,'Order saved') : toast('Nothing to change.'); } });
}
// The held row stays put in the page and its neighbors move around it, because moving it would end the drag.
let held = null;
const nudgeRow = (li,down) => { const o = down?li.nextElementSibling:li.previousElementSibling; if (o) down ? li.before(o) : li.after(o); return !!o; };
sheet.addEventListener('pointerdown', e => { const g=e.target.closest('.grip'); if (!g) return; held=g.closest('li'); held.classList.add('held'); g.setPointerCapture(e.pointerId); });
sheet.addEventListener('pointermove', e => { if (!held) return; const box=sheet.getBoundingClientRect(); if (e.clientY>box.bottom-50) sheet.scrollTop+=8; else if (e.clientY<box.top+80) sheet.scrollTop-=8;
  for (;;) { const p=held.previousElementSibling?.getBoundingClientRect(), n=held.nextElementSibling?.getBoundingClientRect(); if (n && e.clientY>n.top+n.height/2) nudgeRow(held,true); else if (p && e.clientY<p.top+p.height/2) nudgeRow(held,false); else break; } });
for (const t of ['pointerup','pointercancel']) sheet.addEventListener(t, () => { held?.classList.remove('held'); held=null; });
sheet.addEventListener('keydown', e => { const g=e.target.closest('.grip'); if (g && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); nudgeRow(g.closest('li'), e.key==='ArrowDown'); } });
function gotSheet(d){ open(esc(d.label), `${$m('amount','Amount that arrived',d.actual??d.amount,'data-focus')}${Dt('got','Date it arrived',d.got||(d.date<now()?d.date:now()))}<p class="sub">This fills the envelopes planned for this paycheck. Anything extra waits in “Not assigned yet”.</p>`, { save:'Fill the envelopes', del:d.got&&{label:'It hasn’t arrived',run:()=>put({...d,got:null,actual:null},'Marked as not arrived')}, submit:()=>{ const n=amount('amount'),g=okDate('got'); if (n===null||!g) return; close(); put({...d,actual:n,got:g},`${d.label} added`); } }); }
function depSheet(d){ if (d.got) return gotSheet(d); open(esc(d.label), `${I('label','Name',d.label)}${$m('amount','Expected amount',d.amount)}${Dt('date','Expected date',d.date)}`, { extra:`<button type="button" class="big alt" data-a="got" data-v="${d.id}">It arrived</button>`, submit:()=>{ const n=amount('amount'),g=okDate('date'); if (n===null||!g) return; close(); put({...d,label:v('label')||d.label,amount:n,date:g},'Saved'); } }); }
const payers = l => { const L = team().map(k=>k.id), w = l && C.gigDep(l); if (w && !L.includes(w)) L.push(w); return L.map(id=>['gig:'+id,`${wname(id)}’s gig pay`]); };
function lineSheet(l, bill){ const deps=C.all(map,'dep').filter(d=>d.month===(l?.month||month)).sort((a,b)=>a.date<b.date?-1:1), isNew=!l; open(isNew?(bill?'Add a bill':'Add to the plan'):esc(l.label), `${I('label','Name',l?.label||'',isNew?'data-focus':'')}${$m('amount',l?.paid?'Planned amount':'Amount',l?.amount)}${l?.paid?$m('paidAmt','What you actually paid',C.paidOf(l))+Dt('paid','Date paid',l.paid)+payField(l.acct):''}${Sel('cat','Envelope',catOpts(),l?.cat||'bills')}${Dt('due',bill?'Due date':'Due date, if it’s a bill',l?.due||'')}${Sel('dep','Paid from',[...deps.map(d=>[d.k,`${d.label}, ${md(d.date)}`]),...payers(l)],l?.dep)}<p class="sub">Changes apply to ${mname(l?.month||month)} and are copied when you set up the next month.</p>`,
  { del:l&&{label:'Remove from the plan',run:()=>put({...l,del:true},'Removed')}, extra:l&&l.due&&!l.paid?`<button type="button" class="big alt" data-a="pay" data-v="${l.id}">Mark as paid</button>`:'', submit:()=>{ const n=amount('amount'); if (n===null) return; if (!v('label')) return err('Give it a name.'); const due=v('due')||null; if (bill&&!due) return err('Pick a due date.'); const k=l?.k||'x'+uid(), r={...(l||{id:`${month}:${k}`,t:'line',month,k,paid:null,paidAmt:null}),label:v('label'),amount:n,cat:v('cat'),due,dep:v('dep')}; if (l?.paid) { const p=amount('paidAmt'),pd=okDate('paid'); if (p===null||!pd) return; r.paidAmt=p; r.paid=pd; r.acct=payWith(l.acct); } close(); put(r,'Saved'); } }); }
function visitSheet(x){ const d=x?.due||now(); open(x?`Visit, ${md(x.due)}`:'Add a visit', `${Dt('due','Date',d)}${$m('amount',x?.paid?'Paid at the visit':'Expected cost at the visit',x?(x.paid?C.paidOf(x):x.amount):set().estDown)}<h3>Financing for this visit</h3><p class="sub">Find these in the financing account. Leave blank to use the estimate.</p>${$m('financed','Amount financed',x?.financed)}<div class="two">${$m('monthly','Monthly payment',x?.monthly)}${I('payments','Number of payments',x?.payments??'','inputmode="numeric"')}</div><label class="chk"><input type="checkbox" name="done" ${x?.paid?'checked':''}> This visit is done and paid</label>${payField(x?.acct)}`,
  { del:x&&{label:'Delete this visit',run:()=>put({...x,del:true},'Deleted')}, submit:()=>{ const n=amount('amount'),due=okDate('due'); if (n===null||!due) return; const opt=k=>v(k)===''?null:cents(v(k)), fi=opt('financed'),mo=opt('monthly'),pc=v('payments')===''?null:parseInt(v('payments'),10); if ((v('financed')&&fi===null)||(v('monthly')&&mo===null)||(pc!==null&&!(pc>0))) return err('Check the financing numbers.'); const done=sheet.querySelector('[name=done]').checked, m=due.slice(0,7), k=x?.k||'v'+uid(), ds=C.all(map,'dep').filter(q=>q.month===m).sort((a,b)=>a.date<b.date?1:-1); const dep=(x&&x.month===m?x.dep:(ds.find(q=>q.date<=due)||ds.at(-1))?.k)||''; const base=x&&x.month===m?x:{id:`${m}:${k}`,t:'line',month:m,k,label:'Chemo visit',cat:'vet',visit:true}; const out=[{...base,due,dep,amount:done&&x?.paid?x.amount:n,paid:done?(x?.paid||due):null,paidAmt:done?n:null,acct:done?payWith(x?.acct):null,financed:fi,monthly:mo,payments:pc}]; if (x&&x.month!==m) out.push({...x,del:true}); close(); put(out,'Visit saved'); } }); }
function gigSheet(g, w){
  if (g) w = C.workerOf(g); const k = C.worker(map,w), rule = g ? {gp:g.gp??null,gf:g.gf??(g.w===2?set().gas2:set().gas)} : gasRule(k), gas = rule.gp!=null ? rule.gp>0 : rule.gf>0;
  const live = cardsFor(w), L = [...live, ...C.gigCards(g||{}).filter(c=>!live.some(x=>x.id===c)).map(c=>({id:c,name:cardName(c)}))], usd = n => n?(n/100).toFixed(2):'', other = g ? g.amount-C.gigCards(g).reduce((t,c)=>t+g['p_'+c],0) : 0;
  const lastFee = c => [...C.all(map,'gig').filter(x=>x['b_'+c]).map(x=>[x.c||0,x['f_'+c]||0]),...C.all(map,'xfer').filter(x=>x.from===c).map(x=>[x.c||0,x.fee||0])].sort((a,b)=>b[0]-a[0])[0]?.[1];
  const box = (n,l,val,o='') => `<label class="row"><span>${esc(l)}</span><input name="${n}" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${usd(val)}" ${o}></label>`;
  const jobs = L.length ? `<p class="sub">Enter what each one paid. Leave the rest blank.</p>${L.map((c,i)=>`<div class="job">${box('p_'+c.id,c.name,g?.['p_'+c.id],`data-pay ${i?'':'data-focus'}`)}<label class="chk"><input type="checkbox" name="b_${c.id}" ${g?.['b_'+c.id]?'checked':''}> Cashed out to the bank</label>${box('f_'+c.id,'Fee',g?.['b_'+c.id]?g['f_'+c.id]:lastFee(c.id),'data-fee')}</div>`).join('')}<div class="job">${box('other','Other, to checking',other,'data-pay')}</div><p class="tot"><span>Total</span><strong id="jobtotal">${money(g?.amount||0)}</strong></p>`
    : `<label class="amtin"><span>Total earned</span><input name="amount" inputmode="decimal" placeholder="0.00" data-focus value="${usd(g?.amount)}"></label>`;
  open(`${g?'Edit day':'Log a day'}${team().length>1?`, ${esc(wname(w))}`:''}`, `${jobs}${Dt('date','Date',g?.date||now())}${I('note','Note (optional)',g?.note||'')}${gas?`<label class="chk"><input type="checkbox" name="same" ${g?.days===0?'checked':''}> ${rule.gp==null?'Gas for this day is already counted':'Don’t set aside gas from this'}</label><p class="sub">${gasWord(rule)}${rule.gp==null?'':' of the total'} goes to Gas. The rest covers the list in order.</p>`:'<p class="sub">No gas is set aside. It all covers the list in order.</p>'}`,
  { save:'Save day', extra:L.length?'':`<button type="button" class="link" data-a="setcards" data-v="log${esc(w)}">Paid to a card? Set up your cards</button>`, del:g&&{label:'Delete this day',run:()=>put({...g,del:true},'Deleted')}, submit:()=>{
    const r = {...(g||{id:uid(),t:'gig',c:Date.now(),...rule,...(w==='w1'?{}:{w})})}; let n = 0;
    if (!L.length) { n = amount('amount','what was earned'); if (n===null) return; }
    else { const read = (k,what) => { if (!v(k)) return 0; const x = cents(v(k)); if (x===null||x<0) { err(`Check the ${what}. Enter it like 24.50.`); return null; } return x; };
      for (const c of L) { const p = read('p_'+c.id,`${c.name} amount`); if (p===null) return; const bank = p>0 && sheet.querySelector(`[name=b_${c.id}]`).checked, f = bank ? read('f_'+c.id,`${c.name} fee`) : 0; if (f===null) return; if (f>p) return err(`The ${c.name} fee is more than it paid.`); r['p_'+c.id] = p||null; r['b_'+c.id] = bank||null; r['f_'+c.id] = f||null; n += p; }
      const o = read('other','other amount'); if (o===null) return; n += o; }
    const d = okDate('date'); if (!d) return; if (!n) return err('Enter what was earned.');
    Object.assign(r,{amount:n,date:d,note:v('note'),days:sheet.querySelector('[name=same]')?.checked?0:1}); close(); put(r,`${money(C.gigSplit(set(),r).net)} added to the budget`); } });
}
function setCards(then){
  const L = team().map(k=>k.name).filter(Boolean); if (L.length<2) L.push(...[me,...people()].filter(p=>p&&!L.includes(p)).slice(0,1)); const names = ['Instacart','DoorDash',...L.map(n=>`Spark, ${n}`)]; if (names.length<3) names.push('Spark'); if (names.length<4) names.push('Spark, second account');
  open('Pay cards', `<p class="pad">Each job can pay to its own card. Change these names if you like, and clear any you don’t use.</p>${names.map((n,i)=>I('c'+i,`Card ${i+1}`,n,'maxlength="40"')).join('')}<p class="sub">If a card already has money on it, tap it afterward to enter its balance.</p>`,
  { save:'Add these cards', submit:async()=>{ const L = names.map((_,i)=>['instacart','doordash','spark'][i]||'spark'+(i-1)).map((k,i)=>({id:'cd-'+k,t:'acct',name:v('c'+i),order:i})).filter(c=>c.name); if (!L.length) return err('Keep at least one card.'); close(); await put(L); toast('Cards added'); if (then?.startsWith('log')) gigSheet(null,then.slice(3)); } });
}
function cardSheet(id){
  const c = cards().find(x=>x.id===id), r = map.get(id), L = c ? acts('',id).slice(0,40) : [];
  open(c?esc(c.name):'Add a card', `${c?`<p class="sum ${c.bal<0?'neg':''}">${money(c.bal)}</p>${c.bal>0?`<button type="button" class="big alt" data-a="cardmove" data-v="${id}">Cash out or move money</button>`:''}`:''}${I('name','Name',c?.name||'',`maxlength="40" ${c?'':'data-focus'}`)}${$m('balance','Real balance on the card',c?c.bal:null)}<p class="sub">If you change the balance, the difference goes to “Not assigned yet”.</p>`,
  { extra:c?`<h3>Activity</h3>${actList(L)}`:'', del:c&&{label:'Remove this card',run:()=>c.bal ? toast(`${c.name} still shows ${money(c.bal)}. Move it out or set the balance to 0 first.`) : put({...r,del:true},'Card removed')}, submit:()=>{
    if (!v('name')) return err('Give it a name.'); const neg = c?.bal<0 && v('balance')===(c.bal/100).toFixed(2), n = !v('balance')&&!c ? 0 : neg ? c.bal : amount('balance','the balance'); if (n===null) return;
    const k = id||'cd'+uid().slice(0,16), diff = n-(c?.bal||0), out = [{...(r||{id:k,t:'acct',order:Date.now()}),name:v('name')}]; if (diff) out.push({id:uid(),t:'tx',c:Date.now(),dev:device,date:now(),cat:'_free',amount:-diff,note:`Matched to ${v('name')}`,who:me,acct:k}); close(); put(out,'Saved'); } });
}
function cardMove(id, x){
  const from = x?.from||id, c = cards().find(q=>q.id===from), last = C.all(map,'xfer').filter(q=>q.from===from).sort((a,b)=>(b.c||0)-(a.c||0))[0], opts = [['','Checking'],...cards().filter(q=>q.id!==from).map(q=>[q.id,q.name])]; if (x?.to && !opts.some(o=>o[0]===x.to)) opts.push([x.to,cardName(x.to)]);
  open(`Move from ${esc(cardName(from))}`, `${$m('amount','Amount leaving the card',x?x.amount:c?.bal,'data-focus')}${$m('fee','Fee, taken out of that',(x?x.fee:last?.fee)||null)}${Sel('to','Move it to',opts,x?.to||'')}${Sel('cat','Fee comes out of',catOpts(),x?.cat||last?.cat||'misc')}${Dt('date','Date',x?.date||now())}`,
  { save:x?'Save':'Move money', del:x&&{label:'Delete this',run:()=>put({...x,del:true},'Deleted')}, submit:()=>{ const n = amount('amount'), f = v('fee')?amount('fee','the fee'):0, d = okDate('date'); if (n===null||f===null||!d) return; if (!n) return err('Enter an amount.'); if (f>=n) return err('The fee has to be less than the amount.');
    const has = (c?.bal||0)+(x?.amount||0); if (n>has) return err(`${cardName(from)} only shows ${money(has)}. If the card has more, set its balance first.`);
    const r = {...(x||{id:uid(),t:'xfer',c:Date.now(),who:me,from}),amount:n,fee:f,to:v('to')||null,cat:v('cat'),date:d}; close(); put(r,`${money(n-f)} moved to ${cardName(r.to)}`); } });
}
function balanceSheet(){
  const row = (k,l,n) => `<label class="row"><span>${esc(l)}<small>App shows ${money(n)}</small></span><input name="${k}" inputmode="decimal" autocomplete="off" placeholder="0.00"></label>`, a = C.accounts(map);
  open('Real balances', `<p class="pad">If a paycheck is already in the bank, mark it as arrived first. Leave a box blank to keep what the app shows.</p><div class="job">${row('checking','Checking',a.checking)}<label class="chk"><input type="checkbox" name="over"> Overdrawn (below zero)</label></div>${a.cards.map(c=>`<div class="job">${row('r_'+c.id,c.name,c.bal)}</div>`).join('')}<p class="sub">Any difference goes to “Not assigned yet”.</p>`,
  { save:'Save balances', submit:()=>{
    const a = C.accounts(map), out = [], t = Date.now(), over = sheet.querySelector('[name=over]').checked;
    for (const [k,l,has,acct] of [['checking','checking',a.checking,null],...a.cards.map(c=>['r_'+c.id,c.name,c.bal,c.id])]) {
      if (!v(k)) { if (k==='checking'&&over) return err('Enter how much checking is overdrawn.'); continue; }
      let n = cents(v(k)); if (n===null||(n<0&&acct)) return err(`Check the ${l} balance. Enter it like 24.50.`); if (!acct&&over) n = -Math.abs(n);
      if (n!==has) out.push({id:uid(),t:'tx',c:t+out.length,dev:device,date:now(),cat:'_free',amount:has-n,note:acct?`Matched to ${l}`:'Matched to bank',who:me,acct}); }
    close(); out.length ? put(out,'Balances updated') : toast('Nothing to change.'); } });
}
function goalSheet(g, w=g?C.workerOf(g):current()?.id||'w1'){ const L=team(), to=C.extraTo(C.worker(map,w),month); open(g?esc(g.label):'Something to cover', `${I('label','Name',g?.label||'')}${$m('amount','Amount',g?.amount)}${Sel('cat','Goes to envelope',catOpts(),g?.cat||(to==='house'?'restaurants':to))}${L.length>1||g&&!L.some(k=>k.id===w)?Sel('w','Whose gig pay covers it',[...L.map(k=>[k.id,k.name||'Gig work']),...(L.some(k=>k.id===w)?[]:[[w,wname(w)]])],w):''}<label class="chk"><input type="checkbox" name="must" ${!g||g.must?'checked':''}> Count this toward the goal</label>${g?'':'<p class="sub">Already have it as a bill? Open that bill and change “Paid from” instead.</p>'}`, { del:g&&{label:'Remove',run:()=>put({...g,del:true},'Removed')}, submit:()=>{ const n=amount('amount'); if (n===null) return; if (!v('label')) return err('Give it a name.'); const k=g?.k||'g'+uid(); const {funded,...o}=g||{}; close(); put({...(g?o:{id:`${month}:${k}`,t:'goal',month,k,order:0.5}),label:v('label'),amount:n,cat:v('cat'),w:v('w')||w,must:sheet.querySelector('[name=must]').checked},'Saved'); } }); }
function workerSheet(id){
  const isNew = !id, L = team(), k = isNew ? {id:'w'+uid().slice(0,16),name:'',how:'pct',pct:25,gas:1000,goal:0,then:'_new',order:Math.max(0,...L.map(x=>x.order))+1} : C.worker(map,id), nowM = C.monthFor(map,now()), to = isNew ? '_new' : C.extraTo(k,nowM), own = 'gig-'+k.id;
  const ends = [...(map.get(own)&&!map.get(own).del?[]:[['_new',`A new envelope${isNew?' with their name':`, ${k.name||'Gig'}’s money`}`]]),['house','Emergency fund, then debts'],...catOpts()], num = n => (n/100).toFixed(2).replace(/\.00$/,'');
  open(isNew?'Add a gig worker':esc(k.name||'Gig work'), `${I('name','Name',k.name,`maxlength="20" autocomplete="off" ${isNew?'data-focus':''}`)}<div class="gigger">${Sel('how','How to set aside gas',[['day','Set amount per day'],['pct','Percent of what they earn'],['none','Don’t set aside gas']],k.how)}<div class="flat">${I('gas','Gas per day',num(k.gas),'inputmode="decimal"')}</div><div class="pct">${I('pct','Gas, % of what they earn',k.pct,'inputmode="decimal"')}</div></div><p class="sub">Applies to days logged from now on.</p>
    ${I('goal','Goal per day (optional)',k.goal?num(k.goal):'','inputmode="decimal" autocomplete="off"')}<p class="sub">Total earned, gas included. Leave it blank to just see what’s left to cover.</p>${Sel('to','Anything extra goes to',ends,to)}<p class="sub">After everything on their list is covered.${isNew?'':` A change starts with ${mname(nowM)}.`}</p>`,
  { save:isNew?'Add':'Save', del:!isNew&&{label:`Remove ${esc(k.name||'this person')}`,run:()=>{
      const b = C.all(map,'line').find(l=>C.gigDep(l)===k.id&&l.month>=nowM); if (b) return toast(`${b.label} is still paid from ${k.name||'this'} gig pay. Change that first.`);
      who = null; put({...(map.get(k.id)||{...k,t:'worker'}),del:true},`${k.name||'Gig work'} removed. Days already logged still count.`); }},
    submit:()=>{
      const name = v('name'), how = v('how'), pct = Number(v('pct')), goal = v('goal') ? amount('goal','a daily goal') : 0, out = []; let gas = k.gas, dest = v('to');
      if (!name) return err('Enter a name.'); if (L.some(x=>x.id!==k.id&&x.name.toLowerCase()===name.toLowerCase())) return err('Someone already has that name.');
      if (how==='pct' && !(v('pct')&&pct>=0&&pct<=60)) return err('Enter a gas percent from 0 to 60.'); if (goal===null) return; if (how==='day') { gas = amount('gas','the gas amount'); if (gas===null) return; if (goal&&goal<=gas) return err('The daily goal has to be more than gas.'); }
      if (dest==='_new') { dest = own; out.push({id:own,t:'cat',name:`${name}’s money`,flex:true,order:Math.max(0,...C.cats(map).map(c=>c.order))+1}); }
      const {taxPct,...rec} = k; out.unshift({...rec,t:'worker',name,how,gas,pct:how==='pct'?pct:k.pct,goal,...(isNew?{then:dest}:dest!==to?{['x_'+nowM]:dest}:{})}); who = k.id; close(); put(out,isNew?`${name} added`:'Saved'); } });
}
function debtSheet(id){ const d=C.debts(map).find(x=>x.id===id), r=map.get(id), b=C.balances(map); open(d?esc(d.name):'Add a debt', d?`<p class="sum">${money(d.left)}</p><h3>Record a payment</h3>${$m('pay','Payment',null)}${Sel('from','Paid from',catOpts(),'payoff')}${payField()}<p class="sub">${money(b.payoff||0)} in Payoff</p><h3>Details</h3>${I('name','Name',d.name)}${$m('balance','Current balance',d.left)}${I('note','Notes: who owns it, settlement offers',d.note||'')}`:`${I('name','Name','','data-focus')}${$m('balance','Current balance',null)}`,
  { del:d&&{label:'Delete this debt',run:()=>put({...r,del:true},'Deleted')}, submit:()=>{ const bal=amount('balance','the balance'); if (bal===null) return; if (!v('name')) return err('Give it a name.'); const out=[]; if (!d) out.push({id:'debt-'+uid(),t:'debt',name:v('name'),balance:bal,balC:Date.now(),asOf:now(),order:99,note:''}); else { const p=v('pay')?amount('pay'):0; if (p===null) return; const ch=bal!==d.left, t=Date.now(); out.push({...r,name:v('name'),note:v('note'),...(ch?{balance:bal,balC:t,asOf:now()}:{})}); if (p) out.push({id:uid(),t:'tx',c:t+1,date:now(),cat:v('from'),amount:p,note:`${d.name} payment`,who:me,debt:id,acct:payWith()}); } close(); put(out,'Saved'); } }); }

/* ---------- actions ---------- */
function download(name,text,type){ const f=new File([text],name,{type}); if (navigator.canShare?.({files:[f]}) && /iPhone|iPad|Android/.test(navigator.userAgent)) return navigator.share({files:[f]}).catch(()=>{}); const a=document.createElement('a'); a.href=URL.createObjectURL(f); a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000); }
async function readFile(){ $('#picker')?.remove(); const i=document.createElement('input'); i.id='picker'; i.hidden=true; document.body.append(i); /* In the page, or iOS can discard it while you browse and lose the pick. */ i.type='file'; i.accept='.json,application/json'; i.onchange=async()=>{ const f=i.files[0]; if (!f) return; let j; try { j=JSON.parse(await f.text()); if (j.app!=='household-budget'||!Array.isArray(j.recs)) throw 0; } catch { toast('That isn’t a budget file.'); return; } const ch=C.merge(map,j.recs); lastU=Math.max(lastU,...map.size?[...map.values()].map(r=>r.u):[0]); await DB.saveRecs(ch); navigator.storage?.persist?.(); pickMonth(); tab='home'; render(); sync.changed(ch); toast(ch.length?'Budget opened':'Already up to date'); }; i.click(); }
async function saveName(n){ if (n!=null && n.trim()) { me=n.trim().slice(0,40); await DB.setLocal('me',me); } }
async function useCode(c){ code=c; await DB.setLocal('code',c); await sync.start(c); sync.mailbox(mailCfg()); navigator.storage?.persist?.(); render(); }
const A = {
  tab:v=>{ tab=v; calDay=null; render(); }, mon:v=>{ if (v) { month=v; calDay=null; render(); } }, day:v=>{ calDay=v===calDay?null:v||null; render(); },
  close, save:()=>onSave?.(), spend:v=>spend(C.cats(map).some(c=>c.id===v)?v:''), move:(v,e)=>moveSheet(v,e.dataset.to), cat:catSheet, got:v=>gotSheet(map.get(v)), dep:v=>depSheet(map.get(v)),
  line:v=>{ const l=map.get(v); l.visit?visitSheet(l):lineSheet(l); }, newline:v=>lineSheet(null,v==='bill'), visit:v=>visitSheet(map.get(v)), newvisit:()=>visitSheet(), newgig:v=>gigSheet(null,v), who:v=>{ who=v; render(); }, newworker:()=>workerSheet(), editworker:v=>workerSheet(v), reorder:()=>orderSheet(), setcards:v=>setCards(v), newcard:()=>cardSheet(), card:cardSheet, cardmove:v=>cardMove(v), editxfer:v=>cardMove('',map.get(v)), editgig:v=>gigSheet(map.get(v)), goal:v=>goalSheet(map.get(v)), newgoal:v=>goalSheet(null,v), debtsheet:debtSheet, newdebt:()=>debtSheet(), edittx:v=>spend('',map.get(v)), dropdup:v=>put({...map.get(v),del:true},'Deleted one'), keepdup:v=>put({...map.get(v),ok:true},'Kept both'), editmove:v=>moveSheet('','',map.get(v)),
  pay:v=>{ const l=map.get(v); close(); put(l.paid?{...l,paid:null,paidAmt:null,acct:null}:{...l,paid:l.due<now()?l.due:now(),paidAmt:l.amount}, l.paid?`${l.label} marked unpaid`:`${l.label} paid`); },
  paypast:()=>{ const L=C.all(map,'line').filter(l=>l.due&&!l.paid&&l.month===month&&l.due<now()); put(L.map(l=>({...l,paid:l.due,paidAmt:l.amount})),`${L.length} bills marked paid`); },
  del:()=>{ const f=onDel; close(); f?.(); }, undo:()=>{ const u=undo; undo=null; $('#toast').innerHTML=''; if (u) put(u); },
  start:()=>{ const r=C.startMonth(map,month); month=C.addMonth(month,1); tab='plan'; put(r,'',true).then(()=>toast(`${mname(month)} is ready to adjust`)); }, cover:()=>put(C.coverGap(map,month),`Moved to ${owner()} list`),
  makecode:()=>useCode(newCode()), nudge:()=>{ sync.nudge(); toast('Looking for the other phone'); },
  join:async()=>{ const c=normCode($('#wcode').value); if (!c) return toast('That code doesn’t look right. It has 28 letters and numbers.'); await saveName($('#wname')?.value); if (map.size && !await ask('Combine budgets?','This phone’s budget will be combined with theirs. The newest change to each item is kept.','Combine')) return; await useCode(c); toast('Joined'); if (!map.size) render(); },
  unjoin:async()=>{ sync.stop(); code=null; await DB.setLocal('code',null); render(); },
  copycode:async()=>{ try { await navigator.clipboard.writeText(code); toast('Code copied'); } catch { toast('Press and hold the code to copy it.'); } }, sharecode:()=>navigator.share({text:code}).catch(()=>{}),
  leave:async()=>{ if (!await ask('Stop sharing?','This phone keeps its copy but won’t get new changes.','Stop sharing')) return; A.unjoin(); }, 
  onbox:async()=>{ await put({...base(),sbOff:null}); sync.mailbox(mailCfg()); }, offbox:async()=>{ await put({...base(),sbOff:true}); await sync.flush(); sync.mailbox(null); render(); }, // Send first, so the other phone hears it’s off.
  theme:v=>{ setTheme(v); for (const b of document.querySelectorAll('.themes button')) b.setAttribute('aria-pressed', b.dataset.v===v); }, // No redraw, so unsaved settings stay typed in.
  saveset:async()=>{ const o={...base()}; for (const i of document.querySelectorAll('[data-set]')) { const k=i.dataset.set, x=i.value.trim(); if ('text' in i.dataset) { o[k]=x; continue; } if (k==='cherryLimit'&&!x) { o[k]=null; continue; } const pc=/Pct$/.test(k), n=pc?Number(x):cents(x); if (n===null||!Number.isFinite(n)||n<0||(pc&&n>60)) return toast(`Check “${i.closest('label').firstChild.textContent}”.`); o[k]=n; } await saveName($('#myname').value); put(o); toast('Settings saved'); },
  match:()=>balanceSheet(),
  export:()=>download(`Budget backup ${now()}.json`,JSON.stringify({app:'household-budget',v:1,recs:[...map.values()].map(({sbKey,sbUrl,sbOff,...r})=>r)}),'application/json'), import:()=>{ readFile(); saveName($('#wname')?.value); }, // Open the picker first: iOS blocks it if anything is awaited after the tap.
  csv:()=>{ const q=s=>{ let t=String(s??''); if (/^[=+\-@]/.test(t)&&isNaN(t)) t="'"+t; return `"${t.replace(/"/g,'""')}"`; }; const b=C.balances(map); const R=[['Envelope','Planned this month','Balance now'],...C.cats(map).map(c=>[c.name,C.all(map,'line').filter(l=>l.month===month&&l.cat===c.id).reduce((t,l)=>t+l.amount,0)/100,(b[c.id]||0)/100]),[],['Date','Item','Envelope or person','Amount'],...acts().filter(inMonth).map(x=>[x.d,x.l,x.s,x.n/100])]; download(`Budget ${mname(month,true)}.csv`,'\ufeff'+R.map(r=>r.map(q).join(',')).join('\r\n'),'text/csv'); },
  sample:async()=>{ await saveName($('#wname')?.value); const ch=C.merge(map,sample(now())); await DB.saveRecs(ch); lastU=1; pickMonth(); tab='home'; render(); toast('Sample budget opened. The numbers are made up.'); },
  wipe:async()=>{ if (!await ask('Erase this phone’s copy?','The budget is removed from this phone. The other phone keeps its copy.','Erase')) return; sync.stop(); await DB.wipe(); location.reload(); }
};
const base = () => map.get('set')||{id:'set',t:'set'};
document.addEventListener('click', e => { const b=e.target.closest('[data-a]'); if (b) { e.preventDefault(); A[b.dataset.a]?.(b.dataset.v,b); } else if (e.target===sheet) close(); });
sheet.addEventListener('submit', e => e.preventDefault());
sheet.addEventListener('input', () => { const t=$('#jobtotal'); if (t) t.textContent = money([...sheet.querySelectorAll('[data-pay]')].reduce((n,i)=>n+Math.max(0,cents(i.value)||0),0)); });
// Save from the keyboard too, without relying on form submission (sandboxed previews block it).
sheet.addEventListener('keydown', e => { if (e.key==='Enter' && e.target.matches('input:not([type=checkbox],[type=radio])')) { e.preventDefault(); onSave?.(); } });

/* ---------- start ---------- */
(async () => {
  device = await DB.getLocal('device'); if (!device) { device = uid()+uid(); await DB.setLocal('device',device); }
  me = await DB.getLocal('me')||''; code = await DB.getLocal('code')||null; const sent = await DB.getLocal('sent')||0;
  for (const r of await DB.loadRecs()) map.set(r.id,r);
  lastU = [...map.values()].reduce((a,r)=>Math.max(a,r.u),0); status = {sent};
  sync = createSync({ device, name:()=>me, getAll:()=>[...map.values()], apply, onStatus:s=>{ const p=status.sent; status={...s,sent:Math.max(s.sent||0,p||0)}; if (status.sent!==p) DB.setLocal('sent',status.sent); if (map.size) { head(); if (tab==='sync' && !sheet.open && !document.activeElement?.matches('#main :is(input,select,textarea)')) render(); } } });
  pickMonth(); render();
  if (code && !PREVIEW) useCode(code);
  // Previews only: if a private data file was published beside the app, open it. The real site never looks for one.
  if (PREVIEW && !map.size) try { const r = await fetch('private/january-2027-budget.json'); if (r.ok) { const j = await r.json(); await DB.saveRecs(C.merge(map, j.recs)); pickMonth(); render(); } } catch {}
  let hid = 0; document.addEventListener('visibilitychange', () => { if (document.hidden) { hid = Date.now(); sync.flush(); } else { sync.wake(Date.now()-hid > 8000); if (!sheet.open) render(); } });
  addEventListener('online', () => sync.wake());
  if (!PREVIEW && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
})().catch(e => { console.error(e); main.innerHTML = '<p class="pad">The app couldn’t open its saved data. Close it fully and open it again.</p>'; });
