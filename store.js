// Saves every record on this phone with IndexedDB.
const open = () => new Promise((ok,no)=>{ const r = indexedDB.open('household-budget',1); r.onupgradeneeded=()=>{ r.result.createObjectStore('recs',{keyPath:'id'}); r.result.createObjectStore('local'); }; r.onsuccess=()=>ok(r.result); r.onerror=()=>no(r.error); });
// If the browser refuses storage (some preview frames do), keep working in memory for this visit.
const mem = { recs:new Map(), local:new Map() };
const memStore = m => ({ getAll:()=>({result:[...m.values()]}), get:k=>({result:m.get(k)}), put:(v,k)=>{ m.set(k ?? v.id, v); return {}; }, clear:()=>{ m.clear(); return {}; } });
let db, noDb = false; const tx = async (s,mode,f) => { if (!noDb) try { db ||= await open(); } catch { noDb = true; } if (noDb) return f(memStore(mem[s]))?.result; return new Promise((ok,no)=>{ const t=db.transaction(s,mode), r=f(t.objectStore(s)); t.oncomplete=()=>ok(r?.result); t.onerror=t.onabort=()=>no(t.error); }); };
export const loadRecs = () => tx('recs','readonly',s=>s.getAll());
export const saveRecs = a => a.length ? tx('recs','readwrite',s=>{ a.forEach(r=>s.put(r)); }) : null;
export const getLocal = k => tx('local','readonly',s=>s.get(k));
export const setLocal = (k,v) => tx('local','readwrite',s=>s.put(v,k));
export const wipe = async () => { await tx('recs','readwrite',s=>s.clear()); await tx('local','readwrite',s=>s.clear()); };
