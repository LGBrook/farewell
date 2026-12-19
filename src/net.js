// Farewell online play. A game is its setup (opts) plus an ordered list of moves; every device replays the
// same moves through the deterministic engine, so all devices show the same state.
// Backends: Firebase (Firestore + anonymous sign-in, for the public site) and "local" (same browser, several
// tabs, for testing: add ?net=local to the address).
(function(){
const FW = globalThis.FW;
const net = FW.net = { on:false, code:null, uid:null, game:null, backend:null, applied:[], mySeats:[], unwatch:null, onChange:null };
const pad = i => String(i).padStart(6,'0');
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({length:5}, ()=>ALPH[Math.floor(Math.random()*ALPH.length)]).join('');

function loadScript(src){ return new Promise((res, rej)=>{ if(globalThis.FWFirebase) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load '+src)); document.head.appendChild(s); }); }

// ---------- local test backend: localStorage + BroadcastChannel (several tabs of one browser) ----------
function localBackend(){
  let uid = sessionStorage.getItem('fw-uid'); if(!uid){ uid = 'u'+Math.random().toString(36).slice(2,10); sessionStorage.setItem('fw-uid', uid); }
  // the message carries the whole game, because localStorage reaches other tabs a moment later than the message
  const bc = new BroadcastChannel('farewell-net'); const key = c => 'fw-net:'+c; const subs = {}; const latest = {};
  const read = c => { const ls = JSON.parse(localStorage.getItem(key(c))||'null'); const m = latest[c]; return (m && (!ls || m.moves.length>ls.moves.length)) ? JSON.parse(JSON.stringify(m)) : ls; };
  const fire = c => (subs[c]||[]).forEach(f=>f());
  const write = (c, g) => { latest[c] = g; localStorage.setItem(key(c), JSON.stringify(g)); bc.postMessage({c, g}); setTimeout(()=>fire(c), 0); };
  bc.onmessage = e => { const {c, g} = e.data; const cur = latest[c]; if(!cur || g.moves.length>=cur.moves.length) latest[c] = g; fire(c); };
  return { name:'local', uid,
    async create(code, game){ if(read(code)) throw new Error('exists'); write(code, Object.assign({}, game, {moves:[]})); },
    async get(code){ const g = read(code); return g ? {opts:g.opts, seats:g.seats} : null; },
    async claim(code, seat, name){ const g = read(code); const cur = g.seats[seat]; if(cur && cur.uid!==uid) throw new Error('taken'); g.seats[seat] = {uid, name}; write(code, g); },
    async release(code, seat){ const g = read(code); if(g.seats[seat] && g.seats[seat].uid===uid){ g.seats[seat] = null; write(code, g); } },
    async push(code, idx, rec){ const g = read(code); if(g.moves.length!==idx) throw new Error('conflict'); g.moves.push(Object.assign({}, rec, {i:idx, uid})); write(code, g); },
    async say(code, rec){ const g = read(code); (g.chat = g.chat||[]).push(Object.assign({}, rec, {uid})); write(code, g); },
    watchChat(code, onChat){ const f = () => { const g = read(code); if(g) onChat((g.chat||[]).slice()); }; (subs[code] = subs[code]||[]).push(f); setTimeout(f, 0); return () => { subs[code] = (subs[code]||[]).filter(x=>x!==f); }; },
    async beat(code, rec){ const g = read(code); if(!g) return; (g.presence = g.presence||{})[uid] = rec; write(code, g); },
    watchPresence(code, onP){ const f = () => { const g = read(code); if(g) onP(Object.assign({}, g.presence||{})); }; (subs[code] = subs[code]||[]).push(f); setTimeout(f, 0); return () => { subs[code] = (subs[code]||[]).filter(x=>x!==f); }; },
    watch(code, onGame, onMoves){ const f = () => { const g = read(code); if(!g) return; onGame({opts:g.opts, seats:g.seats}); onMoves(g.moves); };
      (subs[code] = subs[code]||[]).push(f); setTimeout(f, 0); return () => { subs[code] = (subs[code]||[]).filter(x=>x!==f); }; }
  };
}

// ---------- Firebase backend ----------
async function firebaseBackend(cfg){
  await loadScript('fb.js');
  const F = globalThis.FWFirebase;
  const app = F.initializeApp(cfg); const auth = F.getAuth(app); const db = F.getFirestore(app);
  // developer testing against the local Firebase emulators: add ?emu=1 to the address (localhost only)
  if(/[?&]emu=1/.test(location.search) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)){ F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings:true}); F.connectFirestoreEmulator(db, '127.0.0.1', 8085); }
  const user = await new Promise((res, rej) => { const off = F.onAuthStateChanged(auth, u => { if(u){ off(); res(u); } }); F.signInAnonymously(auth).catch(rej); });
  const gref = c => F.doc(db, 'games', c);
  return { name:'firebase', uid:user.uid,
    async create(code, game){ await F.runTransaction(db, async tx => { const s = await tx.get(gref(code)); if(s.exists()) throw new Error('exists'); tx.set(gref(code), Object.assign({}, game, {createdAt:F.serverTimestamp()})); }); },
    async get(code){ const s = await F.getDoc(gref(code)); return s.exists() ? s.data() : null; },
    async claim(code, seat, name){ await F.runTransaction(db, async tx => { const s = await tx.get(gref(code)); const cur = (s.data().seats||{})[seat]; if(cur && cur.uid!==user.uid) throw new Error('taken'); tx.update(gref(code), {['seats.'+seat]:{uid:user.uid, name}}); }); },
    async release(code, seat){ await F.runTransaction(db, async tx => { const s = await tx.get(gref(code)); const cur = (s.data().seats||{})[seat]; if(cur && cur.uid===user.uid) tx.update(gref(code), {['seats.'+seat]:null}); }); },
    // a move document can only be created, never overwritten (security rules), so two devices racing for the same slot can't both win
    async push(code, idx, rec){ await F.setDoc(F.doc(db, 'games', code, 'moves', pad(idx)), Object.assign({}, rec, {i:idx, uid:user.uid})); },
    // table chat: create-only messages under the game (security rules: your own seat, or -1 for a watcher; 1-500 characters)
    async say(code, rec){ await F.setDoc(F.doc(F.collection(db, 'games', code, 'chat')), Object.assign({}, rec, {uid:user.uid})); },
    // who is here (Shawna, Dec 19): each device writes a heartbeat under the game; needs the presence rule in firestore.rules
    async beat(code, rec){ await F.setDoc(F.doc(db, 'games', code, 'presence', user.uid), rec); },
    watchPresence(code, onP, onErr){ return F.onSnapshot(F.collection(db, 'games', code, 'presence'), qs => { const o = {}; qs.docs.forEach(d=>o[d.id]=d.data()); onP(o); }, e => onErr && onErr(e)); },
    watchChat(code, onChat, onErr){ return F.onSnapshot(F.query(F.collection(db, 'games', code, 'chat'), F.orderBy('t')), qs => onChat(qs.docs.map(d=>d.data())), e => onErr && onErr(e)); },
    watch(code, onGame, onMoves){
      const u1 = F.onSnapshot(gref(code), s => { if(s.exists()) onGame(s.data()); });
      const u2 = F.onSnapshot(F.query(F.collection(db, 'games', code, 'moves'), F.orderBy('i')), qs => onMoves(qs.docs.map(d=>d.data())));
      return () => { u1(); u2(); };
    }
  };
}

// A game's setup comes from whoever created it, so check it before this device uses it.
function cleanOpts(o){
  if(!o || !Array.isArray(o.players) || o.players.length<3 || o.players.length>6) return null;
  const colors = FW.COLORS.map(c=>c.id); const used = new Set();
  const players = o.players.map(p=>({name:String((p&&p.name)||'Crew').replace(/[<>&"]/g,'').slice(0,20)||'Crew', color:String(p&&p.color)}));
  if(players.some(p=>!colors.includes(p.color) || used.has(p.color) || !used.add(p.color))) return null;
  const rules = {}; FW.RULES.forEach(r=>{ if(o.rules && o.rules[r.id]===true) rules[r.id] = true; });
  const difficulty = FW.DIFFICULTY[o.difficulty] ? o.difficulty : 'normal';
  const seed = Number.isInteger(o.seed) ? o.seed>>>0 : 1;
  const out = {players, rules, difficulty, seed}; if(o.walkV===2||o.walkV===3) out.walkV = o.walkV; if(o.fixV===1) out.fixV = 1;   // fixV 1: rule fixes after game A944M (Dec 19)   // spacewalk flow v2 (Dec 16); older games keep v1
  return out;
}
net.cleanOpts = cleanOpts;
net.available = () => !!(FW.FIREBASE_CONFIG || /[?&]net=local/.test(location.search));
net.connect = async function(){
  if(net.backend) return net.backend;
  net.backend = /[?&]net=local/.test(location.search) ? localBackend() : await firebaseBackend(FW.FIREBASE_CONFIG);
  net.uid = net.backend.uid; return net.backend;
};
net.create = async function(opts){
  const B = await net.connect();
  const seats = {}; opts.players.forEach((p,i)=>seats[i]=null);
  for(let k=0;k<5;k++){ const code = newCode(); try{ await B.create(code, {v:1, opts, seats, build:FW.BUILD||''}); return code; }catch(e){ if(e.message!=='exists') throw e; } }
  throw new Error('Could not create a game code, try again.');
};
net.peek = async code => (await net.connect()).get(code);
net.claim = async (seat, name) => net.backend.claim(net.code, seat, name);
net.release = async seat => net.backend.release(net.code, seat);
// open a game: watch the setup + seats and the move list; rebuild the state whenever the moves change
net.open = async function(code, onChange){
  const B = await net.connect();
  if(net.unwatch) net.unwatch();
  net.on = true; net.code = code; net.onChange = onChange; net.applied = []; net.state = null; net.game = null;
  setTimeout(()=>{ net.openChat(); net.openPresence(); }, 0);
  const onGameF = g => {
    const opts = cleanOpts(g.opts); if(!opts){ onChange('bad'); return; }
    const had = net.mySeats.join();
    g = Object.assign({}, g, {opts}); net.game = g; net.mySeats = Object.entries(g.seats||{}).filter(([k,v])=>v && v.uid===net.uid).map(([k])=>+k).sort((a,b)=>a-b);
    if(had!==net.mySeats.join() && net.unpres) net.beatNow();
    if(!net.state) net.state = FW.newGame(g.opts);
    onChange('seats');
  };
  const onMovesF = list => {
    if(!net.game) return;
    const recs = list.map(r=>r.m);
    const same = net.applied.length<=recs.length && net.applied.every((m,k)=>m===recs[k]);
    let s = same && net.state ? net.state : FW.newGame(net.game.opts);
    const from = same ? net.applied.length : 0;
    for(let k=from; k<recs.length; k++){ let m; try{ m = JSON.parse(recs[k]); }catch(e){ continue; } if(list[k].p!=null && m.player!==list[k].p) continue; const r = FW.act(s, m); if(!r.error) s = r.state; }
    net.applied = recs; net.state = s; net.records = list;
    onChange('moves');
  };
  net.unwatch = B.watch(code, onGameF, onMovesF);
  // coming back to a tab that slept: listen again from scratch so nothing is missed (same moves = no change)
  net.resync = () => { if(!net.on || net.code!==code) return; if(net.unwatch) net.unwatch(); net.unwatch = B.watch(code, onGameF, onMovesF); };
};
// ---------- who has joined and who is still here (Shawna, Dec 19) ----------
// Every device with the game open writes {t: now, seats: [its seats]} every 20 s (and when it comes back to the tab).
// A seat counts as here if its device wrote in the last 75 s. Phones and tablets stop writing when the page sleeps.
net.presence = {}; net.presenceErr = null; net.onPresence = null;
const BEAT = 20000, FRESH = 75000;
net.beatNow = function(gone){ const B = net.backend; if(!net.on || !B || !B.beat) return; B.beat(net.code, {t: gone ? 0 : Date.now(), seats: net.mySeats.slice()}).then(()=>{ net.presenceErr = null; }, e => { net.presenceErr = e; }); };
net.openPresence = function(){
  if(net.unpres) net.unpres(); clearInterval(net.beatTimer); net.presence = {};
  const B = net.backend; if(!B || !B.watchPresence) return;
  net.unpres = B.watchPresence(net.code, o => { net.presence = o; net.presenceErr = null; if(net.onPresence) net.onPresence(); }, e => { net.presenceErr = e; if(net.onPresence) net.onPresence(); });
  net.beatNow(); net.beatTimer = setInterval(()=>{ if(!document.hidden) net.beatNow(); }, BEAT);
  if(!net.presHooks){ net.presHooks = true;
    document.addEventListener('visibilitychange', () => { if(!document.hidden) net.beatNow(); });
    addEventListener('pagehide', () => net.beatNow(true)); }
};
// 'here' | 'away' | 'open' (nobody in the seat) | 'joined' (presence unknown, e.g. rules not updated yet); plus last-seen ms
net.seatStatus = function(i){
  const seat = net.game && (net.game.seats||{})[i]; if(!seat) return {st:'open'};
  if(seat.uid===net.uid) return {st:'here', me:true};
  const p = net.presence[seat.uid]; if(!p) return {st: net.presenceErr || !Object.keys(net.presence).length ? 'joined' : 'away', t:0};
  const age = Date.now() - (p.t||0);
  return {st: p.t && age < FRESH ? 'here' : 'away', t:p.t||0};
};
// ---------- table chat (Shawna, Dec 16) ----------
net.chat = []; net.chatErr = null; net.onChat = null;
net.openChat = function(){
  if(net.unchat) net.unchat(); net.chat = []; net.chatErr = null;
  const B = net.backend; if(!B || !B.watchChat) return;
  net.unchat = B.watchChat(net.code, list => { net.chatErr = null; net.chat = list.filter(m=>m && typeof m.text==='string').slice(-200); if(net.onChat) net.onChat(); }, e => { net.chatErr = e; if(net.onChat) net.onChat(); });
};
net.say = async function(text, seat){
  text = String(text||'').trim().slice(0, 500); if(!text) return false;
  const p = Number.isInteger(seat) && net.mySeats.includes(seat) ? seat : -1;
  const name = p>=0 && net.game ? String(((net.state && net.state.players[p]) || net.game.opts.players[p]).name).slice(0,24) : 'Watcher';
  try{ await net.backend.say(net.code, {p, name, text, t:Date.now()}); return true; }catch(e){ net.chatErr = e; return false; }
};
net.close = function(){ if(net.unwatch) net.unwatch(); if(net.unchat){ net.unchat(); net.unchat = null; } if(net.unpres){ net.beatNow(true); net.unpres(); net.unpres = null; } clearInterval(net.beatTimer); net.presence = {}; net.chat = []; Object.assign(net, {on:false, code:null, game:null, applied:[], mySeats:[], state:null, unwatch:null}); };
net.send = async function(m, at){
  const idx = Number.isInteger(at) ? at : net.applied.length;
  try{ await net.backend.push(net.code, idx, {m:JSON.stringify(m), t:Date.now(), p:m.player}); return true; }
  catch(e){ return false; }
};
net.link = code => location.origin + location.pathname + location.search + '#g=' + code;
})();
