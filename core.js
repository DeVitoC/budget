// Pure budget logic: no DOM, no storage. All money is in whole cents.
export const TYPES = ['set','cat','dep','line','goal','tx','move','gig','debt','open','acct','xfer','worker'];
const pad = n => String(n).padStart(2,'0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const toD = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y,m-1,d||1,12); };
export const addDays = (s,n) => { const d = toD(s); d.setDate(d.getDate()+n); return ymd(d); };
export const lastDay = m => { const [y,mo] = m.split('-').map(Number); return `${m}-${pad(new Date(y,mo,0).getDate())}`; };
export const addMonth = (m,n) => { const [y,mo] = m.split('-').map(Number); const d = new Date(y,mo-1+n,1,12); return ymd(d).slice(0,7); };
export const dow = s => toD(s).getDay();
const monthsBetween = (a,b) => { const [y,m]=a.split('-').map(Number),[Y,M]=b.split('-').map(Number); return (Y-y)*12+M-m; };
const sum = (a,f) => a.reduce((t,x)=>t+f(x),0);

/* ---------- records and merging ---------- */
// Every record: {id, t, u: edit time, by: device, del?}. The newest edit of a record wins on every phone.
export const newer = (a,b) => !b || a.u > b.u || (a.u === b.u && String(a.by) > String(b.by));
export function clean(r){
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || r.id.length > 90 || !TYPES.includes(r.t)) return null;
  if (!Number.isFinite(r.u) || r.u < 0) return null;
  const o = {};
  for (const [k,v] of Object.entries(r)) {
    if (k.length > 24 || k === '__proto__') continue;
    if (v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) o[k] = v;
    else if (typeof v === 'string') o[k] = v.slice(0,400);
  }
  for (const k of ['amount','actual','paidAmt','financed','monthly','balance','fee','goal','gas','gf',...Object.keys(o).filter(k=>/^[pf]_/.test(k))]) if (k in o && o[k] !== null) { if (typeof o[k] !== 'number') return null; o[k] = Math.round(o[k]); }
  for (const k of ['date','due','paid','got']) if (o[k] && !/^\d{4}-\d\d-\d\d$/.test(o[k])) return null;
  if (o.month && !/^\d{4}-\d\d$/.test(o.month)) return null;
  return o;
}
export function merge(map, list){
  const changed = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const r = clean(raw); if (!r) continue;
    if (newer(r, map.get(r.id))) { map.set(r.id, r); changed.push(r); }
  }
  return changed;
}

/* ---------- reading ---------- */
export const DEFAULTS = { gas:2000, goal:12000, taxPct:0, low:5000, emTarget:100000, estVisit:4000, estDown:3000, visitDow:2, cherryLimit:null, me:'', partner:'', gigName:'', start:'', gasBy:'day', gasPct:25, gig2Name:'', gas2By:'pct', gas2:1000, gas2Pct:25 };
export const settings = map => ({ ...DEFAULTS, ...(map.get('set')||{}) });
export const all = (map,t) => [...map.values()].filter(r => r.t === t && !r.del);
export const cats = map => all(map,'cat').sort((a,b)=>a.order-b.order);
export const months = map => [...new Set(all(map,'dep').map(d=>d.month))].sort();
export const paidOf = l => l.paid ? (l.paidAmt ?? l.amount) : 0;

/* ---------- gig workers ---------- */
// Each worker has their own gas rule, goals and place for anything extra. The first two can also come from older settings.
export const workerOf = x => typeof x.w === 'string' ? x.w : x.w === 2 ? 'w2' : 'w1';
export function worker(map, id){
  const s = settings(map), r = map.get(id), old = id==='w1' ? {name:s.gigName, how:s.gasBy, gas:s.gas, pct:s.gasPct, goal:s.goal, order:0} : id==='w2' ? {name:s.gig2Name, how:s.gas2By, gas:s.gas2, pct:s.gas2Pct, order:1} : {};
  return { goal:0, gas:0, pct:0, how:'none', then:'house', ...old, ...(r?.t==='worker'?r:{}), id, taxPct:s.taxPct };
}
export const workers = map => [...new Set(['w1', ...(settings(map).gig2Name?['w2']:[]), ...all(map,'worker').map(r=>r.id)])].filter(id=>!map.get(id)?.del).map(id=>worker(map,id)).sort((a,b)=>a.order-b.order||(a.id<b.id?-1:1));
// Where a month's extra pay goes: 'house' (emergency fund, then debts) or an envelope. A change is saved as x_<month>, so earlier months stay as they were.
export const extraTo = (k, month) => { const x = Object.keys(k).filter(f=>f.startsWith('x_') && k[f] && f.slice(2)<=month).sort().at(-1); return x ? k[x] : k.then; };
// A bill or plan amount can be paid from someone's gig pay instead of a paycheck: dep is 'gig:' and the worker.
export const gigDep = l => typeof l.dep === 'string' && l.dep.startsWith('gig:') ? l.dep.slice(4) : null;

export function gigSplit(set, g){
  // Each day keeps its own gas rule, a percent (gp) or a set amount (gf), so changing it later never rewrites old days.
  const rate = typeof g.gp === 'number' ? Math.round(g.amount * g.gp / 100) : typeof g.gf === 'number' ? g.gf : g.w === 2 ? set.gas2 : set.gas;
  const fee = Math.min(gigFees(g), g.amount), gas = Math.min(rate * (g.days ?? 1), g.amount - fee), tax = Math.min(Math.round(g.amount * set.taxPct / 100), g.amount - fee - gas);
  return { gas, tax, fee, net: g.amount - fee - gas - tax };
}
// A day's pay can go to several cards: p_<card> is what that job paid, b_<card> means it went straight to the bank, f_<card> is the fee for that.
export const gigCards = g => Object.keys(g).filter(k=>k.startsWith('p_') && g[k]).map(k=>k.slice(2));
const gigFees = g => sum(gigCards(g).filter(c=>g['b_'+c]), c=>g['f_'+c]||0);
const flatGas = k => k.how==='day' ? k.gas : 0, cut = k => (k.taxPct + (k.how==='pct' ? k.pct : 0))/100;
export function perDay(k){ return Math.max(100, k.goal - flatGas(k) - Math.round(k.goal*cut(k))); }

// Days before the budget's first month count toward that first month.
export const monthFor = (map,d) => { const m = d.slice(0,7), st = settings(map).start; return st && m < st ? st : m; };

// What one worker's pay covers this month, in order: bills paid from it, then the goals, then the "after the goal is met" ones.
export function goalStatus(map, month, w='w1'){
  const set = settings(map), k = worker(map,w);
  let left = sum(all(map,'gig').filter(g=>workerOf(g)===w && monthFor(map,g.date)===month), g=>gigSplit(set,g).net);
  const earned = left;
  const bills = all(map,'line').filter(l=>l.month===month && gigDep(l)===w).sort((a,b)=>(a.due||'9')<(b.due||'9')?-1:(a.due||'9')>(b.due||'9')?1:a.id<b.id?-1:1).map(l=>({...l, amount:l.paid?paidOf(l):l.amount, must:true, bill:true}));
  const own = all(map,'goal').filter(g=>g.month===month && workerOf(g)===w).sort((a,b)=>!!b.must-!!a.must || a.order-b.order);
  const goals = [...bills,...own].map(g=>{ const f = Math.min(left,g.amount); left -= f; return {...g, funded:f}; });
  const need = sum(goals.filter(g=>g.must), g=>g.amount), got = sum(goals.filter(g=>g.must), g=>g.funded);
  const toGo = need-got, days = k.goal ? Math.ceil(toGo/perDay(k)) : 0, rate = Math.max(.1, 1 - cut(k));
  const daily = days ? Math.round((toGo/days + flatGas(k))/rate) : 0;
  return { goals, earned, extra:left, need, toGo, days, daily };
}
// How much gig pay each bill has so far, by bill id.
export function gigPaid(map){
  const L = all(map,'line').filter(l=>gigDep(l)), out = {};
  for (const x of new Set(L.map(l=>l.month+gigDep(l)))) for (const g of goalStatus(map,x.slice(0,7),x.slice(7)).goals) if (g.bill) out[g.id] = g.funded;
  return out;
}

// Balance of every envelope. '_free' is money that has arrived but has no job yet.
export function balances(map){
  const set = settings(map), b = { _free:0 };
  for (const c of cats(map)) b[c.id] = 0;
  const add = (c,n) => { b[c in b ? c : '_free'] += n; };
  const live = m => !set.start || m >= set.start;
  add('_free', map.get('open')?.amount || 0);
  const lines = all(map,'line').filter(l=>live(l.month));
  for (const d of all(map,'dep')) if (live(d.month) && d.got) {
    add('_free', d.actual ?? d.amount);
    for (const l of lines) if (l.month===d.month && l.dep===d.k) { add('_free', -l.amount); add(l.cat, l.amount); }
  }
  for (const l of lines) if (l.paid) add(l.cat, -paidOf(l));
  for (const t of all(map,'tx')) add(t.cat, -t.amount);
  for (const m of all(map,'move')) { add(m.from, -m.amount); add(m.to, m.amount); }
  for (const x of all(map,'xfer')) add(x.cat, -(x.fee||0));
  let extra = 0;
  const gm = new Set();
  for (const g of all(map,'gig')) { const s = gigSplit(set,g); add('gas', s.gas); add('taxes', s.tax); gm.add(monthFor(map,g.date)+workerOf(g)); }
  for (const x of gm) { const m = x.slice(0,7), w = x.slice(7), s = goalStatus(map,m,w), to = extraTo(worker(map,w),m); for (const g of s.goals) add(g.cat, g.funded); if (to==='house') extra += s.extra; else add(to, s.extra); }
  const em = Math.min(extra, set.emTarget); add('emergency', em); add('payoff', extra-em);
  return b;
}
export const total = b => sum(Object.values(b), x=>x);

// Envelopes say what money is for; this says where it sits. Whatever isn't on a card is in checking.
export function accounts(map){
  const set = settings(map), n = new Map(), add = (c,x) => { if (c) n.set(c,(n.get(c)||0)+x); };
  for (const g of all(map,'gig')) for (const c of gigCards(g)) if (!g['b_'+c]) add(c, g['p_'+c]);
  for (const t of all(map,'tx')) add(t.acct, -t.amount);
  for (const l of all(map,'line')) if (l.paid && (!set.start || l.month>=set.start)) add(l.acct, -paidOf(l));
  for (const x of all(map,'xfer')) { add(x.from, -x.amount); add(x.to, x.amount-(x.fee||0)); }
  const cards = all(map,'acct').sort((a,b)=>a.order-b.order||(a.id<b.id?-1:1)).map(a=>({...a, bal:n.get(a.id)||0})), on = sum(cards,a=>a.bal);
  return { cards, on, checking:total(balances(map))-on };
}

// Money in an envelope that is already promised to an unpaid bill.
export function reserved(map){
  const set = settings(map), r = {}, gp = gigPaid(map), got = new Set(all(map,'dep').filter(d=>d.got).map(d=>d.month+d.k));
  for (const l of all(map,'line')) if (l.due && !l.paid && (!set.start || l.month>=set.start)) { const n = gigDep(l) ? gp[l.id]||0 : got.has(l.month+l.dep) ? l.amount : 0; if (n) r[l.cat] = (r[l.cat]||0)+n; }
  return r;
}
export function planned(map, month){ // put into each envelope this month so far / in total
  const p = {}, gp = gigPaid(map), got = new Set(all(map,'dep').filter(d=>d.month===month&&d.got).map(d=>d.k));
  for (const l of all(map,'line')) if (l.month===month && !l.due) { const x = p[l.cat] ||= {full:0,now:0}; x.full += l.amount; x.now += gigDep(l) ? gp[l.id]||0 : got.has(l.dep) ? l.amount : 0; }
  return p;
}
export function debts(map){
  const pays = all(map,'tx').filter(t=>t.debt);
  return all(map,'debt').sort((a,b)=>a.order-b.order).map(d=>{ const paid = sum(pays.filter(t=>t.debt===d.id && (t.c||0)>(d.balC||0)), t=>t.amount); return {...d, paid, left:Math.max(0,d.balance-paid)}; });
}

/* ---------- chemo financing ---------- */
export const visits = map => all(map,'line').filter(l=>l.visit).sort((a,b)=>a.due<b.due?-1:1);
export function financing(map, month){
  const set = settings(map); let amount = 0, count = 0, guessed = 0;
  for (const v of visits(map)) {
    const n = monthsBetween(v.due.slice(0,7), month);
    if (n >= 1 && (v.payments == null || n <= v.payments)) { count++; if (v.monthly == null) guessed++; amount += v.monthly ?? set.estVisit; }
  }
  return { month, amount, count, guessed };
}

/* ---------- plan ---------- */
export function planStatus(map, month){
  const lines = all(map,'line').filter(l=>l.month===month);
  const deps = all(map,'dep').filter(d=>d.month===month).sort((a,b)=>a.date<b.date?-1:1).map(d=>{ const used = sum(lines.filter(l=>l.dep===d.k), l=>l.amount), have = d.actual ?? d.amount; return {...d, used, have, left:have-used}; });
  return { deps, lines, income:sum(deps,d=>d.have), out:sum(lines.filter(l=>!gigDep(l)),l=>l.amount), left:sum(deps,d=>d.left) };
}
// Anything the paychecks can't cover moves out of flexible spending and onto a list for gig pay: the first person whose extra goes to the household.
export const houseWorker = (map, month) => { const L = workers(map); return L.find(k=>extraTo(k,month)==='house') || L[0] || null; };
export function coverGap(map, month){
  const hw = houseWorker(map,month), w = hw?.id || 'w1', st = planStatus(map,month), flex = new Set(cats(map).filter(c=>c.flex).map(c=>c.id)), out = [];
  let need = -st.left; if (need <= 0) return out;
  const moved = {};
  for (const d of [...st.deps].sort((a,b)=>a.left-b.left)) {
    let g = Math.min(need, -d.left); if (g <= 0) continue;
    const opts = st.lines.filter(l=>l.dep===d.k && !l.due && flex.has(l.cat)).sort((a,b)=>(b.cat==='restaurants')-(a.cat==='restaurants') || b.amount-a.amount);
    for (const l of opts) { if (g <= 0) break; const x = Math.min(g,l.amount); out.push({...l, amount:l.amount-x}); moved[l.cat]=(moved[l.cat]||0)+x; g-=x; need-=x; }
  }
  const goals = all(map,'goal').filter(g=>g.month===month && workerOf(g)===w), names = Object.fromEntries(cats(map).map(c=>[c.id,c.name]));
  for (const [c,x] of Object.entries(moved)) {
    const g = goals.find(g=>g.cat===c && g.must && g.k!=='cushion');
    if (g) g.amount += x, out.push({...g}); else { const n = {id:`${month}:goal-${c}${w==='w1'?'':'-'+w}`,t:'goal',month,k:`goal-${c}${w==='w1'?'':'-'+w}`,label:`${names[c]}, late in the month`,cat:c,amount:x,order:0,must:true,...(w==='w1'?{}:{w})}; goals.push(n); out.push(n); }
  }
  const cu = goals.find(g=>g.k==='cushion');
  if (cu && hw?.goal) { const base = sum(goals.filter(g=>g.must&&g.k!=='cushion'), g=>g.amount)+sum(st.lines.filter(l=>gigDep(l)===w), l=>l.amount), p = perDay(hw); out.push({...cu, amount:(p - base%p)%p}); }
  return out;
}

function firstBiz(m){ // benefit paid on the 1st, or the last business day before it
  let d = `${m}-01`; const bad = s => { const w = dow(s); return w===0||w===6||s.endsWith('-01-01')||(s.endsWith('-09-01')&&w===1); };
  while (bad(d)) d = addDays(d,-1); return d;
}
const shift = (s,m) => { const e = lastDay(m), d = `${m}-${s.slice(8)}`; return d > e ? e : d; };
// A date pulled back by a short month remembers its real day in `dom`, so the 31st returns after February. Moving the date by hand drops it.
const realDay = (s,dom) => s === lastDay(s.slice(0,7)) && dom > +s.slice(8) ? dom : +s.slice(8);
const carry = (k,s,dom,m) => { const n = realDay(s,dom), v = shift(`${s.slice(0,8)}${String(n).padStart(2,'0')}`,m); return { [k]:v, dom: n > +v.slice(8) ? n : null }; };
// Deterministic ids and an edit time of 1 mean two phones can both start a month without duplicates or lost edits.
export function startMonth(map, from){
  const set = settings(map), m = addMonth(from,1), out = [], mk = r => { const o = {...r, id:`${m}:${r.k}`, month:m, u:1, by:'plan'}; delete o.del; out.push(o); return o; };
  const deps = all(map,'dep').filter(d=>d.month===from).map(d=>mk({...d, ...(d.rule==='biz1'?{date:firstBiz(m)}:carry('date',d.date.slice(0,7)===from?d.date:`${from}-01`,d.dom,m)), got:null, actual:null}));
  const fin = financing(map,m);
  for (const l of all(map,'line').filter(l=>l.month===from && !l.visit)) mk({...l, ...(l.due?carry('due',l.due,l.dom,m):{due:null,dom:null}), paid:null, paidAmt:null, acct:null, ...(l.cherry?{amount:fin.amount}:{})});
  if (visits(map).some(v=>v.month===from)) {
    let i = 1; for (let d = `${m}-01`; d <= lastDay(m); d = addDays(d,1)) if (dow(d)===set.visitDow) {
      const dep = [...deps].sort((a,b)=>a.date<b.date?1:-1).find(x=>x.date<=d) || deps[0];
      mk({t:'line',k:`visit-${i}`,label:'Chemo visit',cat:'vet',amount:set.estDown,due:d,dep:dep.k,paid:null,paidAmt:null,visit:true,financed:null,monthly:null,payments:null}); i++;
    }
  }
  for (const g of all(map,'goal').filter(g=>g.month===from && !map.get(workerOf(g))?.del)) mk({...g});
  return out;
}

/* ---------- low balance forecast ---------- */
export function forecast(map, month, today){
  const end = lastDay(month), gp = gigPaid(map), bal = balances(map), res = reserved(map), ev = {}, on = (d,e)=>(ev[d]||=[]).push(e);
  const from = today > end ? end : today, flex = cats(map).filter(c=>c.flex).map(c=>c.id), set = settings(map);
  const lines = all(map,'line').filter(l=>l.month<=month && (!set.start||l.month>=set.start)), deps = all(map,'dep').filter(d=>d.month<=month && !d.got && (!set.start||d.month>=set.start)).sort((a,b)=>a.date<b.date?-1:1);
  const at = d => d.date < from ? from : d.date, drip = {};
  const next = (c,after) => { const d = deps.find(d=>at(d)>after && lines.some(l=>l.month===d.month&&l.dep===d.k&&!l.due&&l.cat===c)); return d ? addDays(at(d),-1) : end; };
  const spread = (c,n,s) => { const e = next(c,s) < s ? s : next(c,s); let k = 1; for (let d=s; d<e; d=addDays(d,1)) k++; let done = 0, i = 0; for (let d=s; d<=e; d=addDays(d,1)) { i++; const x = Math.round(n*i/k)-done; done += x; drip[d]=(drip[d]||0)+x; } };
  const first = from < `${month}-01` && !months(map).includes(from.slice(0,7)) ? `${month}-01` : from;
  for (const c of flex) { const a = (bal[c]||0)-(res[c]||0); if (a>0) spread(c,a,first); }
  for (const d of deps) { on(at(d),{kind:'dep',label:d.label,amount:d.amount,rec:d}); const s = at(d)<first?first:at(d); for (const c of flex) { const n = sum(lines.filter(l=>l.month===d.month&&l.dep===d.k&&!l.due&&l.cat===c), l=>l.amount); if (n) spread(c,n,s); } }
  // A bill waiting on gig pay counts only for what that pay has covered so far. The rest is reported as waiting.
  let waiting = 0;
  for (const l of lines) if (l.due && !l.paid && gigDep(l)) { const n = gp[l.id]||0; waiting += l.amount-n; if (n) on(l.due<from?from:l.due, {kind:'bill',label:l.label,amount:n,rec:l,late:l.due<today}); }
  for (const l of lines) if (l.due && !l.paid && !gigDep(l)) on(l.due<from?from:l.due, {kind:'bill',label:l.label,amount:l.amount,rec:l,late:l.due<today});
  // Bills come out of checking. Everyday spending is taken from the cards first, then checking.
  const ac = accounts(map); let run = ac.checking, cards = Math.max(0,ac.on), low = null; const days = [];
  for (let d = from; d <= end; d = addDays(d,1)) {
    for (const e of ev[d]||[]) run += e.kind==='dep' ? e.amount : -e.amount;
    const c = Math.min(cards, drip[d]||0); cards -= c; run -= (drip[d]||0)-c; const x = {d, bal:run, items:ev[d]||[]}; days.push(x);
    if (d >= first && (!low || run < low.bal)) low = x;
  }
  return { days, low, waiting, now:ac.checking };
}

/* ---------- the same purchase entered twice ---------- */
const same = (a,b) => a.id !== b.id && a.cat === b.cat && a.amount === b.amount && Math.abs(toD(a.date)-toD(b.date)) < 1.5*864e5;
export const twinOf = (map,x) => all(map,'tx').find(t=>same(t,x));
// Pairs from two different phones that nobody has said to keep. Oldest first, so both phones would drop the same one.
export function twins(map){
  const L = all(map,'tx').filter(t=>!t.ok).sort((a,b)=>(a.c||0)-(b.c||0)||(a.id<b.id?-1:1)), out = [], used = new Set();
  L.forEach((b,i) => { const a = L.slice(0,i).find(x=>!used.has(x.id)&&same(x,b)&&(x.dev||x.by)!==(b.dev||b.by)); if (a) { used.add(a.id); used.add(b.id); out.push([a,b]); } });
  return out;
}
