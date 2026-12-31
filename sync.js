// Two ways to sync, sharing one encrypted format:
//  1. peer to peer (Trystero): direct between phones while both apps are open
//  2. mailbox (Supabase): holds encrypted changes until the other phone opens the app
const P2P_URL = globalThis.__P2P_URL__ || 'https://cdn.jsdelivr.net/npm/trystero@0.26.0/+esm';
const te = new TextEncoder(), td = new TextDecoder();
const AB = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(28))].map(b=>AB[b%32]).join('').replace(/(.{4})(?=.)/g,'$1-');
export const normCode = s => { const c = String(s).toUpperCase().replace(/[^A-Z0-9]/g,''); return c.length===28 && [...c].every(x=>AB.includes(x)) ? c.replace(/(.{4})(?=.)/g,'$1-') : null; };
const b64 = u => { let s=''; for (let i=0;i<u.length;i+=8192) s += String.fromCharCode(...u.subarray(i,i+8192)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c=>c.charCodeAt(0));

export async function keys(code){
  const base = await crypto.subtle.importKey('raw', te.encode(code.replace(/-/g,'')), 'HKDF', false, ['deriveKey','deriveBits']);
  const h = info => ({name:'HKDF',hash:'SHA-256',salt:te.encode('household-budget-v1'),info:te.encode(info)});
  const hex = async info => [...new Uint8Array(await crypto.subtle.deriveBits(h(info),base,256))].map(b=>b.toString(16).padStart(2,'0')).join('');
  return { aes: await crypto.subtle.deriveKey(h('data'),base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']), room: await hex('room'), pass: await hex('pass'), box: await hex('mailbox') };
}
export async function seal(k, obj){ const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k.aes,te.encode(JSON.stringify(obj)))), o = new Uint8Array(12+c.length); o.set(iv); o.set(c,12); return b64(o); }
export async function unseal(k, s){ const u = unb64(s); return JSON.parse(td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.subarray(0,12)},k.aes,u.subarray(12)))); }

export function createSync({ device, name, getAll, apply, onStatus }){
  let k=null, room=null, act=null, leaving=null, box=null, timer=null, poll=null, gen=0, seen={};
  const peers = new Map(); let st = { on:false, p2p:'off', peers:[], last:null, mailbox:'off', mailErr:'' };
  const set = p => { st = {...st, ...p}; onStatus(st); };
  const list = () => [...peers.values()].map(p=>p.name).filter(Boolean);

  async function send(msg, target){ if (!act) return; try { await act.send(await seal(k,msg), target?{target}:undefined); } catch(e){ console.warn('send failed',e); } }
  async function onMsg(data, peerId){
    let m; try { m = await unseal(k,data); } catch { return; }
    if (m.name) peers.set(peerId,{name:String(m.name).slice(0,40)});
    if (m.recs) { await apply(m.recs); send({ack:m.n, name:name()}, peerId); }
    if (m.ack) done(m.ack);
    set({peers:list(), last:Date.now()});
  }
  const done = n => { set({sent:Math.max(st.sent||0,n), last:Date.now()}); };
  const topU = recs => recs.reduce((a,r)=>Math.max(a,r.u),0);
  const full = id => { const recs = getAll(); return send({name:name(), recs, n:topU(recs)}, id); };

  async function joinP2P(){
    const g = ++gen; leaveP2P(); set({p2p:'looking', peers:[]});
    let mod; try { mod = await import(P2P_URL); } catch(e) { if (g===gen) set({p2p:'unavailable'}); return; }
    await leaving; if (g!==gen || !k) return;
    room = mod.joinRoom({appId:'household-budget-pwa', password:k.pass}, k.room.slice(0,40), {onJoinError:()=>set({p2p: peers.size?'connected':'blocked'})});
    act = room.makeAction('sync'); act.onMessage = (d,{peerId}) => onMsg(d,peerId);
    room.onPeerJoin = id => { peers.set(id,{name:''}); set({p2p:'connected'}); full(id); };
    room.onPeerLeave = id => { peers.delete(id); set({p2p:peers.size?'connected':'looking', peers:list()}); };
  }
  // Leaving takes a moment. Joining before it finishes returns the old room, which then shuts down and looks connected while nothing syncs.
  function leaveP2P(){ const r=room; room=act=null; peers.clear(); if (r) { r.onPeerJoin=r.onPeerLeave=null; leaving=Promise.all([leaving,r.leave()]).catch(()=>{}); } }

  async function rpc(fn, data){
    const body = JSON.stringify(data); // keepalive lets a small request finish even if the app is closed right after it starts.
    const r = await fetch(`${box.url}/rest/v1/rpc/${fn}`, {method:'POST', keepalive:body.length<60000, headers:{'Content-Type':'application/json', apikey:box.key, ...(box.key.startsWith('eyJ')?{Authorization:`Bearer ${box.key}`}:{})}, body});
    if (!r.ok) throw new Error(r.status===404 ? 'The mailbox table is missing. Run supabase.sql in that project.' : r.status===401||r.status===403 ? 'Supabase rejected the key.' : `Supabase returned an error (${r.status}).`);
    return r.status===204 ? null : r.json();
  }
  async function pull(){
    if (!box||!k) return; const g=box;
    try { const rows = await rpc('budget_pull',{p_room:k.box,p_device:device,p_seen:seen}); if (g!==box) return;
      for (const x of rows||[]) { try { await apply((await unseal(k,x.payload)).recs); } catch(e){ console.warn('unreadable mailbox item'); } seen[x.device]=x.updated_at; }
      set({mailbox:'ok', mailErr:'', ...(rows?.length?{last:Date.now()}:{})});
    } catch(e){ set({mailbox:'error', mailErr:navigator.onLine?e.message:'No internet connection.'}); }
  }
  async function push(){
    clearTimeout(timer); timer=null; if (!box||!k) return; const recs=getAll(), n=topU(recs);
    try { await rpc('budget_push',{p_room:k.box,p_device:device,p_payload:await seal(k,{recs})}); set({mailbox:'ok',mailErr:''}); done(n); } catch(e){ set({mailbox:'error', mailErr:navigator.onLine?e.message:'No internet connection.'}); }
  }
  return {
    status:()=>st,
    async start(code){ k = await keys(code); set({on:true}); joinP2P(); },
    stop(){ gen++; leaveP2P(); k=null; clearInterval(poll); box=null; set({on:false,p2p:'off',mailbox:'off',peers:[]}); },
    async mailbox(cfg){ if (!cfg?.url) { clearInterval(poll); box=null; set({mailbox:'off'}); return; }
      if (box && box.url===cfg.url && box.key===cfg.key) return;
      clearInterval(poll);
      box={url:cfg.url.replace(/\/+$/,''),key:cfg.key}; seen={}; await pull(); await push(); poll=setInterval(()=>{ if (!document.hidden) pull(); },20000); },
    changed(recs){ if (!k) return; send({name:name(), recs, n:topU(recs)}); if (box) { clearTimeout(timer); timer=setTimeout(push,1200); } },
    flush(){ return timer ? push() : null; }, // Leaving the app: send now instead of waiting.
    wake(stale){ if (!k) return; if (stale || !peers.size || st.p2p!=='connected') joinP2P(); else full(); if (box) pull().then(push); },
    nudge(){ joinP2P(); if (box) pull().then(push); }
  };
}
