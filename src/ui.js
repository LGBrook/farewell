// Farewell prototype UI: one device, pass-and-play.
(function(){
const FW = globalThis.FW, H = FW.helpers, RES = FW.RES, esc = FW.esc;
const $ = (sel, el=document) => el.querySelector(sel);
const $$ = (sel, el=document) => [...el.querySelectorAll(sel)];
const SAVE_KEY = 'farewell-proto-v1';
const app = { s:null, undo:[], viewer:null, token:null, settings:{hideHands:true}, seenReveal:null, tutorial:null };
const colorHex = p => FW.COLORS.find(c=>c.id===p.color).hex;
const animal = p => FW.COLORS.find(c=>c.id===p.color).animal;

// ---------- persistence ----------
function markSeen(st){ if(!st) return; if(st.step==="actions") app.seenReveal = `${st.phase}.${st.round}`; if(st.cleanup) app.seenCleanup = st.cleanup.key; }
// whose resources the upgrade market compares against (Shawna, Dec 16): yours, not whoever's turn it is
function meP(s, who){
  if(FW.net.on){ const ms = FW.net.mySeats||[]; const i = ms.includes(app.viewer) ? app.viewer : ms.includes(who) ? who : ms[0]; return i!=null ? s.players[i] : null; }
  const i = app.viewer!=null ? app.viewer : (!app.settings.hideHands ? who : null); return i!=null ? s.players[i] : null;
}
function save(){ if(FW.net && FW.net.on){ try{ localStorage.setItem(SAVE_KEY+'-settings', JSON.stringify(app.settings)); }catch(e){} return; } try{ localStorage.setItem(SAVE_KEY, JSON.stringify({s:app.s, undo:app.undo.slice(-15), record:app.record, settings:app.settings, seenReveal:app.seenReveal, seenCleanup:app.seenCleanup})); }catch(e){} }
function load(){ try{ return JSON.parse(localStorage.getItem(SAVE_KEY)||'null'); }catch(e){ return null; } }

// ---------- move dispatch ----------
function act(m){
  const res = FW.act(app.s, m);
  if(res.error){ toast(res.error, 'bad'); return false; }
  if(FW.net.on && m.player!=null && !FW.net.mySeats.includes(m.player)){ toast('That seat is played on another device.', 'bad'); return false; }
  if(m.type==='flow' || m.type==='alerts' || m.type==='ident') return commit(m, res);
  // Shawna (Dec 16): your turn's moves stay on your screen until you press Confirm; Undo works until then (online too)
  const D = app.draft, pr0 = FW.prompt(app.s);
  if(!D && pr0.type==='turn' && m.player===pr0.player) app.draft = {seat:m.player, base:app.s, moves:[], states:[], ready:false, baseLen:FW.net.on?FW.net.applied.length:0};
  if(app.draft && !app.draft.ready){
    const d = app.draft; const before = app.s.log.length;
    d.moves.push(m); d.states.push(res.state); app.s = res.state; app.token = null;
    const np = FW.prompt(res.state);
    // the turn ends when the next turn / event step starts; a decision for a player on ANOTHER device also needs Confirm first
    d.ready = res.state.over || np.type==='turn' || np.type==='submit' || res.state.step!=='actions' || (np.player!=null && np.player!==d.seat && FW.net.on && !FW.net.mySeats.includes(np.player));
    playFor(m, res.state.log.slice(res.state.log.length>before ? before : -3));
    render(); return true;
  }
  return commit(m, res);
}
function confirmTurn(){
  const d = app.draft; if(!d || app.sending) return;
  if(FW.net.on){
    const N = FW.net, idx0 = N.applied.length; app.sending = true; d.sendingAt = idx0;
    app.sendP = (async () => { for(let k=0;k<d.moves.length;k++){ const ok = await N.send(d.moves[k], idx0+k); if(!ok){ app.sending = false; app.draft = null; toast('Someone else moved first. The board is up to date now; try again.', 'bad'); app.s = N.state; render(); return; } }
      app.sending = false; const before = d.base; app.draft = null; if(N.state) app.s = N.state; pingNext(d.states[d.states.length-1], before); render(); })();
    render(); return;
  }
  let prev = d.base;
  d.moves.forEach((m,k)=>{ app.undo.push(prev); prev = d.states[k]; if(app.record) app.record.moves.push({m, t:Date.now()-app.record.t0}); });
  if(app.undo.length>30) app.undo.splice(0, app.undo.length-30);
  app.draft = null; app.s = prev; app.viewer = app.settings.hideHands ? null : app.viewer; save(); render();
}
function undoDraft(){
  const d = app.draft; d.moves.pop(); d.states.pop();
  app.s = d.states.length ? d.states[d.states.length-1] : d.base; d.ready = false;
  if(!d.moves.length) app.draft = null;
  app.token = null; closeModal(); render(); toast('Undone.');
}
function commit(m, res){
  if(FW.net.on){   // online: send the move; every device (this one too) applies it when the move list updates
    app.token = null; app.sending = true;
    (app.sendP||Promise.resolve()).then(()=>FW.net.send(m)).then(ok=>{ app.sending = false; if(!ok) toast('Someone else moved first. The board is up to date now; try again.', 'bad'); else if(m.type!=='alerts' && m.type!=='wish') pingNext(res.state, app.s); });
    return true;
  }
  const before = app.s.log.length;
  app.undo.push(app.s); if(app.undo.length>30) app.undo.shift();
  if(app.record) app.record.moves.push({m, t:Date.now()-app.record.t0});
  app.s = res.state; playFor(m, res.state.log.slice(res.state.log.length>before ? before : -3)); app.token = null;
  save(); render();
  return true;
}
function playFor(m, added){
  const S = FW.sound, txt = added.map(l=>l.text).join(' ');
  if(app.s.over) return;
  if(added.some(l=>l.kind==='bad')) S.fx('bad');
  else if(/rocket (docks|launches)|docks at/i.test(txt)) S.fx('rocket');
  else if(added.some(l=>l.kind==='good')) S.fx('good');
  else if(m.type==='submit') S.fx('card');
  else if(m.type==='place') S.fx('place');
}
function undo(){
  if(app.draft) return undoDraft();
  if(FW.net.on) return toast('Moves you already confirmed can’t be undone online.');
  if(FW.net.on) return toast('Undo is not available in online games.');
  if(!app.undo.length) return toast('Nothing to undo.');
  app.s = app.undo.pop(); if(app.record && app.record.moves.length){ app.record.moves.pop(); app.record.undos++; } app.token = null; save(); render(); toast('Undone.');
}

// ---------- toasts & modals ----------
function toast(text, kind){
  const t = document.createElement('div'); t.className = 'toast '+(kind||''); t.textContent = text;
  $('#toasts').appendChild(t); setTimeout(()=>t.classList.add('out'), 2600); setTimeout(()=>t.remove(), 3200);
}
function modal(html, opts={}){
  closeModal();
  const m = document.createElement('div'); m.className = 'modal-wrap'; m.id = 'modal';
  const minBtn = opts.nomin ? '' : '<button class="minb" data-min title="Hide this window to look at the board and everyone’s resources">Minimize</button>';
  m.innerHTML = `<div class="modal ${opts.cls||''}" role="dialog" aria-modal="true">${minBtn}${opts.closable===false?'':'<button class="x" data-close aria-label="Close">×</button>'}${html}</div><button class="restore" data-restore hidden></button>`;
  document.body.appendChild(m);
  const h2 = m.querySelector('h2'); const rs = m.querySelector('.restore'); rs.innerHTML = `Back to the decision${h2?`: <b>${esc(h2.textContent)}</b>`:''}`;
  m.addEventListener('click', e=>{
    if(e.target.closest('[data-min]')){ m.classList.add('min'); rs.hidden = false; return; }
    if(e.target.closest('[data-restore]')){ m.classList.remove('min'); rs.hidden = true; return; }
    if(e.target.matches('[data-close]') || (e.target===m && opts.closable!==false)) closeModal(); });
  return m;
}
function closeModal(){ const m = $('#modal'); if(m) m.remove(); }
function stepper(name, val, min, max, label){
  return `<label class="stepper"><span>${label}</span><button type="button" data-step="${name}" data-d="-1">−</button><input name="${name}" type="number" value="${val}" min="${min}" max="${max}" inputmode="numeric"><button type="button" data-step="${name}" data-d="1">+</button></label>`;
}
function wireSteppers(root){
  $$('[data-step]', root).forEach(b=>b.onclick=()=>{ const inp = $(`input[name="${b.dataset.step}"]`, root); const v = Math.max(+inp.min, Math.min(+inp.max, (+inp.value||0) + (+b.dataset.d))); inp.value = v; inp.dispatchEvent(new Event('input',{bubbles:true})); });
}
const num = (root, name) => +($(`[name="${name}"]`, root)||{value:0}).value || 0;
function cubePicker(name, opts={}){
  return `<div class="cubepick" data-name="${name}">${RES.filter(r=>!opts.only||opts.only.includes(r)).map(r=>`<button type="button" class="cp" data-cube="${r}" ${opts.disabled&&opts.disabled(r)?'disabled':''}>${FW.cube(r,30)}<small>${opts.count?opts.count(r):FW.RES_INFO[r].name}</small></button>`).join('')}</div>`;
}

// What a player holds, shown in every window where they pay or choose.
function wallet(p, label){
  return `<div class="wallet" style="--pc:${colorHex(p)}"><span class="wl">${label||esc(p.name)+' has'}</span>${RES.map(x=>`<span class="rc ${p.res[x]?'':'zero'}">${FW.cube(x,18)}${p.res[x]}</span>`).join('')}<span class="rc ${p.R?'':'zero'}">${FW.tokenIcon('R',16)}${p.R}</span><span class="rc ${p.P?'':'zero'}">${FW.tokenIcon('P',16)}${p.P}</span></div>`;
}
// cost with have/need marking: each element shows need, and turns red with "have n" when short
function needHTML(p, cost){
  const parts = [];
  if(cost.R) parts.push(`<span class="nd ${p.R>=cost.R?'ok':'short'}">${FW.tokenIcon('R',18)}×${cost.R}${p.R>=cost.R?'':`<small>have ${p.R}</small>`}</span>`);
  RES.forEach(r=>{ const n=cost[r]||0; if(!n) return; const h=p.res[r]||0; parts.push(`<span class="nd ${h>=n?'ok':'short'}">${FW.cube(r,18)}×${n}${h>=n?'':`<small>have ${h}</small>`}</span>`); });
  return `<span class="needs">${parts.join('')||'<span class="nd ok">free</span>'}</span>`;
}
FW.needHTML = needHTML;
// Nothing commits on one click: clicking selects (attr data-<key>), the Confirm button commits.
function pickConfirm(m, key, label, send, okId='pc-ok'){
  const els = $$(`[data-${key}]`, m).filter(el=>!el.closest('.wallet')); const ok = $('#'+okId, m); let v = null;
  els.forEach(el=>el.onclick=(e)=>{ if(el.disabled) return; e.preventDefault(); v = el.dataset[key]; els.forEach(x=>x.classList.toggle('on', x===el)); els.forEach(x=>x.classList.toggle('sel', x===el && x.classList.contains('card'))); ok.disabled = false; ok.textContent = label(v); });
  ok.onclick = () => { if(v!=null) send(v); };
}
const okRow = (txt='Confirm', extra='') => `<div class="choices">${extra}<button class="primary" id="pc-ok" disabled>${txt}</button></div>`;

// ---------- who is acting / privacy ----------
function actor(){
  const pr = FW.prompt(app.s);
  if(pr.type==='submit'){ if(FW.net.on){ const mine = pr.players.find(i=>FW.net.mySeats.includes(i)); if(mine!=null) return mine; } return pr.players[0]; }
  if(pr.type==='turn') return pr.player;
  if(pr.player!=null) return pr.player;
  return null;
}
function needPass(i){
  if(i==null) return false;
  if(FW.net.on){ if(!FW.net.mySeats.includes(i)) return true; if(FW.net.mySeats.length===1){ app.viewer = i; return false; } }
  return app.settings.hideHands && app.viewer!==i;
}
const remote = i => FW.net.on && i!=null && !FW.net.mySeats.includes(i);

// ---------- setup screen ----------
function setupScreen(){
  const saved = load();
  const defaults = FW.COLORS.slice(0,4);
  document.body.className = 'setup-mode';
  $('#app').innerHTML = `<div class="setup">
    <header class="hero"><h1>FAREWELL</h1><p>Keep the station alive. Chase your own goals. Don’t let anyone die on your watch.</p></header>
    <div class="setup-grid">
      <section class="panel"><h2>Crew</h2>
        <div class="count">${[3,4,5,6].map(n=>`<button data-n="${n}" class="${n===4?'on':''}">${n} players</button>`).join('')}</div>
        <div id="crew"></div>
      </section>
      <section class="panel"><h2>Game settings</h2>
        <details class="ruleopts"><summary><b>Rule options</b><small id="ruleset">Streamlined rules (recommended). Tap to change.</small></summary>
        <div class="preset"><label><input type="radio" name="preset" value="streamlined" checked> Streamlined</label><label><input type="radio" name="preset" value="original"> Original</label></div>
        <div id="switches">${FW.RULES.map(r=>`<label class="sw ${r.locked?'locked':''}"><input type="checkbox" data-rule="${r.id}" ${r.locked||!r.optional?'checked':''} ${r.locked?'disabled':''}><span><b>${r.id} · ${r.name}</b>${r.locked?' (base game)':r.optional?' (optional)':''}<small>${r.desc}</small></span></label>`).join('')}</div></details>
        <h2>Difficulty</h2>
        <div class="diff">${Object.entries(FW.DIFFICULTY).map(([k,d])=>`<label><input type="radio" name="diff" value="${k}" ${k==='normal'?'checked':''}><span><b>${d.name}</b><small>${d.label}</small></span></label>`).join('')}</div>
        <label class="sw"><input type="checkbox" id="hide" checked><span><b>Pass-and-play privacy</b><small>Hide hands and roles until each player taps in.</small></span></label>
      </section>
    </div>
    <div class="go"><button class="primary big" id="start">Start offline game</button>${FW.net.available()?'<button class="primary" id="online">Create online game</button><button class="ghost" id="join">Join online game</button>':''}<button class="ghost" id="tut">How to play</button><button class="ghost" id="setup-rb">Rulebook</button>${saved&&saved.s&&!saved.s.over?'<button class="ghost" id="resume">Resume saved game</button>':''}</div>
    <p class="fine">Crew names are placeholders. Prototype • one device, pass-and-play • stand-in art • online and turn-by-turn play come next.</p>
  </div>`;
  let n = 4;
  // Shawna (Dec 19): any of the six animals for any player count; online, players choose their own after joining
  const pick = FW.COLORS.map(c=>c.id);
  const crew = () => { $('#crew').innerHTML = `<p class="fine">Online games: each player picks their own animal and name after joining.</p>` + pick.slice(0,n).map((cid,i)=>{ const c = FW.COLORS.find(x=>x.id===cid);
      return `<div class="crewrow"><span class="dot" style="background:${c.hex}"></span><input data-name="${i}" value="${c.crew}" aria-label="Player ${i+1} name"><select data-animal="${i}" aria-label="Player ${i+1} animal">${FW.COLORS.map(o=>`<option value="${o.id}" ${o.id===cid?'selected':''}>${o.animal} (${o.name})</option>`).join('')}</select>${i===5 && ($('[data-rule="C12"]')||{}).checked ? '<small>Ground Control player</small>' : ''}</div>`; }).join('');
    $$('[data-animal]').forEach(sel=>sel.onchange=()=>{ const i = +sel.dataset.animal, j = pick.indexOf(sel.value); const vals = $$('[data-name]').map(x=>x.value);
      const keep = vals[i] === FW.COLORS.find(c=>c.id===pick[i]).crew;   // untouched default name follows the animal
      [pick[i], pick[j]] = [pick[j], pick[i]]; if(j<n && vals[j]===FW.COLORS.find(c=>c.id===pick[i]).crew){ vals[j] = FW.COLORS.find(c=>c.id===pick[j]).crew; }
      if(keep) vals[i] = FW.COLORS.find(c=>c.id===pick[i]).crew;
      crew(); vals.forEach((v,k)=>{ const x=$(`[data-name="${k}"]`); if(x) x.value=v; }); }); };
  crew();
  $$('.count button').forEach(b=>b.onclick=()=>{ n=+b.dataset.n; $$('.count button').forEach(x=>x.classList.toggle('on',x===b)); crew(); });
  const rset = () => { const on = $$('[data-rule]').filter(c=>!c.disabled && c.checked).length, all = $$('[data-rule]').filter(c=>!c.disabled).length; const pr = ($$('input[name=preset]').find(x=>x.checked)||{}).value; $('#ruleset').textContent = `${pr==='original'?'Original rules':'Streamlined rules (recommended)'} · ${on} of ${all} options on. Tap to change.`; };
  $$('[data-rule]').forEach(c=>c.addEventListener('change', rset)); $$('[data-rule="C12"], input[name=preset]').forEach(c=>c.addEventListener('change', ()=>setTimeout(()=>{ const vals = $$('[data-name]').map(x=>x.value); crew(); vals.forEach((v,i)=>{ const x=$(`[data-name="${i}"]`); if(x) x.value=v; }); }))); const srb = $('#setup-rb'); if(srb) srb.onclick = () => showRules();
  $$('input[name=preset]').forEach(r=>r.onchange=()=>{ setTimeout(rset,0); const orig = r.value==='original' && r.checked; $$('[data-rule]').forEach(c=>{ const def = FW.RULES.find(x=>x.id===c.dataset.rule); if(!def.locked) c.checked = orig ? false : !def.optional; }); });
  $('#start').onclick = () => {
    const rules = {}; $$('[data-rule]').forEach(c=>rules[c.dataset.rule]=c.checked);
    const players = pick.slice(0,n).map((cid,i)=>({name: ($(`[data-name="${i}"]`).value||FW.COLORS.find(c=>c.id===cid).crew).slice(0,20), color:cid}));
    app.settings.hideHands = $('#hide').checked;
    startGame({players, rules, difficulty: $('input[name=diff]:checked').value});
  };
  const gather = () => { const rules = {}; $$('[data-rule]').forEach(c=>rules[c.dataset.rule]=c.checked);
    const players = pick.slice(0,n).map((cid,i)=>({name: ($(`[data-name="${i}"]`).value||FW.COLORS.find(c=>c.id===cid).crew).slice(0,20), color:cid}));
    return {players, rules, difficulty: $('input[name=diff]:checked').value, seed:(Math.random()*4294967296)>>>0, walkV:3, fixV:1}; };
  const bo = $('#online'); if(bo) bo.onclick = async () => { bo.disabled = true; bo.textContent = 'Creating…';
    try{ const code = await FW.net.create(gather()); location.hash = 'g='+code; openOnline(code, true); }
    catch(e){ bo.disabled = false; bo.textContent = 'Create online game'; toast('Could not create the game: '+e.message, 'bad'); } };
  const bj = $('#join'); if(bj) bj.onclick = () => { const m = modal(`<h2>Join an online game</h2><p>Type the 5-letter game code, or just open the game link you were sent.</p><input id="jcode" maxlength="5" autocapitalize="characters" style="font-size:22px;letter-spacing:.2em;text-transform:uppercase;width:10em"><div class="choices"><button class="primary" id="jgo">Join</button></div>`, {nomin:true});
    $('#jgo',m).onclick = () => { const code = $('#jcode',m).value.trim().toUpperCase(); if(code.length!==5) return toast('Game codes have 5 letters.','bad'); closeModal(); location.hash = 'g='+code; openOnline(code, true); }; };
  $('#tut').onclick = () => { app.settings.hideHands = false; startGame({players: FW.COLORS.slice(0,3).map(c=>({name:c.crew,color:c.id})), rules:{C3:true,C4:true,C5:true,C6:true}, difficulty:'easy', seed: 7}); startTutorial(); };
  const rs = $('#resume'); if(rs) rs.onclick = () => { app.s = saved.s; app.undo = []; app.record = saved.record||null; app.settings = saved.settings||app.settings; app.seenReveal = saved.seenReveal; app.seenCleanup = saved.seenCleanup; markSeen(app.s); if(app.s && !(app.s.walkV>=3) && !app.s.walk && !app.s.queue.some(q=>/^walk/.test(q.type))) app.s.walkV = 3; app.viewer=null; render(); };
}
function startGame(opts){
  opts = JSON.parse(JSON.stringify(opts)); if(opts.seed==null) opts.seed = (Math.random()*4294967296)>>>0; if(opts.walkV==null) opts.walkV = 3; if(opts.fixV==null) opts.fixV = 1;
  app.record = {format:'farewell-game-record', v:1, build:FW.BUILD||'', started:new Date().toISOString(), t0:Date.now(), opts, moves:[], undos:0};
  app.s = FW.newGame(opts); app.undo = []; app.viewer = null; app.token = null; app.seenReveal = null;
  save(); render();
}

// ---------- online: open a game, seats lobby ----------
async function openOnline(code, showSeats){
  rememberGame(code); FW.net.onPresence = patchPresence;
  document.body.className = 'setup-mode';
  $('#app').innerHTML = `<div class="setup"><header class="hero"><h1>FAREWELL</h1><p>Connecting to game ${esc(code)}…</p></header></div>`;
  try{
    const g = await FW.net.peek(code);
    if(!g){ toast('No game with code '+code+'.', 'bad'); location.hash=''; return setupScreen(); }
    app.undo = []; app.viewer = null; app.token = null; app.seenReveal = null; app.s = null; app.lobbyShown = !showSeats;
    let first = true, caughtUp = false;
    await FW.net.open(code, what => {
      if(what==='bad'){ FW.net.close(); toast('That game’s setup is damaged, so it can’t be opened.', 'bad'); location.hash=''; return setupScreen(); }
      const N = FW.net;
      if(app.draft && what==='moves'){ const d = app.draft;
        if(d.sendingAt!=null && N.applied.length < d.sendingAt + d.moves.length) return;   // our confirmed moves still arriving
        if(d.sendingAt==null && N.applied.length===d.baseLen){ render(); return; }
        if(d.sendingAt==null){ let st = N.state, ok = true; const states = [];
          for(const mv of d.moves){ const r = FW.act(st, mv); if(r.error){ ok = false; break; } st = r.state; states.push(st); }
          if(ok){ d.base = N.state; d.states = states; d.baseLen = N.applied.length; app.s = states[states.length-1]; render(); return; }
          app.draft = null; toast('The game moved on from another device; your unconfirmed turn was dropped.', 'bad'); }
        else app.draft = null; }
      else if(app.draft && what!=='moves'){ render(); return; }
      app.s = N.state;
      // Shawna (Dec 16): opening or refreshing a game jumps straight to the present; reveal and end-of-round animations only play for moves that arrive while you watch
      if(what==='moves' && !caughtUp){ caughtUp = true; markSeen(app.s); }
      const recs = N.records||[];
      app.record = {format:'farewell-game-record', v:1, build:FW.BUILD||'', started:new Date(recs[0]?recs[0].t:Date.now()).toISOString(), t0:recs[0]?recs[0].t:Date.now(), opts:N.game.opts, online:code,
        moves:recs.map(r=>{ try{ return {m:JSON.parse(r.m), t:r.t-(recs[0].t)}; }catch(e){ return null; } }).filter(Boolean), undos:0};
      if(first && N.game){ first = false; if(showSeats || !N.mySeats.length){ render(); return lobbyModal(); } }
      if(!app.s) return;
      if(what==='seats' && app.identAfter!=null && N.mySeats.includes(app.identAfter)){ const i = app.identAfter; app.identAfter = null; identModal(i, true); }
      else if($('#lobby')) lobbyModal();
      if($('#modal') && !$('#lobby') && !$('#modal [data-keep]') && !$('#modal.min')){ const pr = FW.prompt(app.s); if(pr.player==null || remote(pr.player)) closeModal(); }
      app.lastModalHistory = app.s.history;
      render();
      if(what==='moves' && app.s && !(app.s.walkV>=3) && !app.s.over && !app.flowSent && N.mySeats.length && !app.draft && !app.s.walk && !app.s.queue.some(q=>/^walk/.test(q.type))){
        app.flowSent = true; const m = {type:'flow', player:N.mySeats[0], v:3}; if(!FW.act(app.s, m).error) N.send(m); }
    });
  }catch(e){ toast('Online play failed: '+e.message, 'bad'); location.hash=''; setupScreen(); }
}
// Shawna (Dec 19, game A944M): see who has joined (and who dropped out) at a glance, and let each player pick their
// own animal and name after taking a seat instead of the host choosing for them.
function presTag(i){
  const P = FW.net.seatStatus(i);
  if(P.st==='open') return `<span data-pres="${i}" class="pres open">open seat</span>`;
  if(P.me) return `<span data-pres="${i}" class="pres here">● here (this device)</span>`;
  if(P.st==='joined') return `<span data-pres="${i}" class="pres joined">joined</span>`;
  if(P.st==='here') return `<span data-pres="${i}" class="pres here">● here now</span>`;
  const mins = P.t ? Math.max(1, Math.round((Date.now()-P.t)/60000)) : 0;
  return `<span data-pres="${i}" class="pres away">○ away${P.t?` · seen ${mins<60?mins+' min':Math.round(mins/60)+' h'} ago`:''}</span>`;
}
// presence changes only patch the dots and the lobby list (a full render would reset an open decision window)
function patchPresence(){
  if(!FW.net.on) return;
  $$('[data-pres]').forEach(el=>{ const i = +el.dataset.pres; const h = el.classList.contains('pdot') ? presDot(i) : presTag(i); const t = document.createElement('template'); t.innerHTML = h; el.replaceWith(t.content); });
}
setInterval(patchPresence, 30000);
function presDot(i){ if(!FW.net.on) return ''; const P = FW.net.seatStatus(i);
  const t = P.st==='open' ? 'Nobody has taken this seat yet' : P.st==='joined' ? 'Joined' : P.st==='here' ? (P.me?'Playing on this device':'Here now') : 'Away: their game page is closed or asleep';
  return `<span data-pres="${i}" class="pdot ${P.st}" title="${t}" aria-label="${t}"></span>`; }
function lobbyModal(){
  const N = FW.net; if(!N.game) return;
  const s = N.state || app.s;
  const players = s ? s.players : N.game.opts.players;
  const link = N.link(N.code);
  const seats = N.game.seats||{};
  const open = players.map((p,i)=>i).filter(i=>!seats[i]);
  const m = modal(`<div id="lobby"><h2>Online game ${esc(N.code)}</h2>
    <p>Send this link to the other players. Everyone opens it, taps <b>Join the game</b>, then picks their own animal and name. Play from your own phone or computer, live or one turn at a time. Several people can share one device: tap <b>Add another player here</b> for each extra person, and the game hides each hand until that player taps “I’m …”.</p>
    <div class="linkrow"><input readonly value="${esc(link)}" id="lk"><button class="ghost" id="lcopy">Copy link</button></div>
    <ul class="seats">${players.map((p,i)=>{ const st = seats[i]; if(!st) return ''; const mine = st.uid===N.uid; const hex = FW.COLORS.find(c=>c.id===p.color).hex; const gcs = p.gcSeat;
      return `<li style="--pc:${hex}">${FW.meeple(hex,28,p.name)}<span class="sname"><b>${esc(p.name)}</b><small>${gcs?'Ground Control player':FW.COLORS.find(c=>c.id===p.color).animal}</small></span>${presTag(i)}${mine?`<button class="ghost sm" data-ident="${i}">Change animal / name</button><button class="ghost sm" data-rel="${i}">Leave</button>`:''}</li>`; }).join('')}
      ${open.length?`<li class="openseats"><span class="sname"><b>${open.length} ${open.length===1?'place':'places'} still open</b><small>Waiting for ${open.length===1?'one more player':open.length+' more players'}</small></span></li>`:''}</ul>
    <p class="fine">● here now = their game page is open. ○ away = they closed it or their phone went to sleep; they can come back with the link any time.${N.presenceErr?' (Live “here now” needs the updated Firestore rules; until then you see who has joined.)':''}</p>
    <div class="choices">${open.length?`<button class="${N.mySeats.length?'ghost':'primary'}" id="ljoin">${N.mySeats.length?'Add another player here':'Join the game'}</button>`:''}${N.mySeats.length?'<button class="primary" id="lgo">Go to the game</button>':''}<button class="ghost" id="lwatch">Just watch</button></div>
    <p class="fine">Online games can’t be undone. Hidden cards are hidden on screen, but this is a friendly-play prototype: a determined player could peek with developer tools.</p></div>`, {cls:'wide', nomin:true});
  $('#lcopy',m).onclick = () => { const i = $('#lk',m); i.select(); try{ navigator.clipboard.writeText(link).then(()=>toast('Link copied.'), ()=>{ document.execCommand('copy'); toast('Link copied.'); }); }catch(e){ document.execCommand('copy'); toast('Link copied.'); } };
  // Shawna (Dec 19): no seat-with-an-animal step; Join takes the next open place and goes straight to choosing animal + name
  const jb = $('#ljoin',m); if(jb) jb.onclick = () => { jb.disabled = true;
    const tryClaim = () => { const free = players.map((p,i)=>i).filter(i=>!(N.game.seats||{})[i]); if(!free.length){ toast('The game is full.','bad'); return lobbyModal(); }
      const i = free[0]; app.identAfter = i;
      N.claim(i, players[i].name).catch(e=>{ app.identAfter = null; if(e.message==='taken') return tryClaim(); toast('Could not join: '+e.message,'bad'); jb.disabled=false; }); };
    tryClaim(); };
  $$('[data-rel]',m).forEach(b=>b.onclick=()=>N.release(+b.dataset.rel));
  $$('[data-ident]',m).forEach(b=>b.onclick=()=>identModal(+b.dataset.ident, true));
  const lg = $('#lgo',m); if(lg) lg.onclick = () => { closeModal(); app.viewer = null; render(); };
  $('#lwatch',m).onclick = () => { closeModal(); render(); };
}
// pick your animal (any one nobody else has) and name; sent as an 'ident' move so every device sees it
function identModal(i, back){
  const s = (FW.net.on && FW.net.state) || app.s; if(!s) return; const p = s.players[i]; if(!p) return;
  let pick = p.color;
  const m = modal(`<h2 data-keep>Choose your animal and name</h2><p>Your animal is your colour on the board. Taken ones show who has them.</p>
    <div class="animals">${FW.COLORS.map(c=>{ const j = s.players.findIndex(q=>q.color===c.id); const taken = j>=0 && j!==i && (!FW.net.on || s.players[j].picked);
      return `<button class="anim ${c.id===pick?'on':''}" data-col="${c.id}" ${taken?'disabled':''} style="--pc:${c.hex}">${FW.meeple(c.hex,40,c.crew)}<b>${c.animal}</b><small>${taken?esc(s.players[j].name):c.name}</small></button>`; }).join('')}</div>
    <label class="namefield">Your name <input id="id-name" maxlength="20" value="${esc(p.name)}"></label>
    <div class="choices">${back?'<button class="ghost" id="id-back">Back</button>':''}<button class="primary" id="id-ok">Save</button></div>`, {cls:'wide', nomin:true});
  $$('.anim',m).forEach(b=>b.onclick=()=>{ if(b.disabled) return; const old = FW.COLORS.find(c=>c.id===pick);
    pick = b.dataset.col; $$('.anim',m).forEach(x=>x.classList.toggle('on', x===b));
    const nm = $('#id-name',m); if(!nm.value.trim() || nm.value===old.crew) nm.value = FW.COLORS.find(c=>c.id===pick).crew; });
  const done = () => { if(back && FW.net.on) lobbyModal(); else closeModal(); };
  const bb = $('#id-back',m); if(bb) bb.onclick = done;
  $('#id-ok',m).onclick = () => { const name = $('#id-name',m).value.trim().slice(0,20);
    if(!name) return toast('Type a name.', 'bad');
    if(pick===p.color && name===p.name) return done();
    if(act({type:'ident', player:i, color:pick, name})){ toast('Saved.'); done(); } };
}

// ---------- main render ----------
function render(){ setTimeout(drawChat, 0); return render0(); }
function render0(){
  const s = app.s; if(!s){ setupScreen(); return; }
  document.body.className = 'game-mode';
  const pr = FW.prompt(s);
  const who = actor();
  const ck = (pr.type==='turn'||pr.type==='submit') ? `${s.phase}.${s.round}.${pr.type}.${who}` : null;
  if(ck && ck!==app.lastChime && !s.over && !remote(who)){ app.lastChime = ck; FW.sound.chime(); if(FW.net.on && document.hidden) bgNotify(s, pr, who); }
  if(FW.net.on){ const mine = who!=null && !remote(who) && !s.over; document.title = (mine?'● Your turn · ':'')+'Farewell'; }
  if(!$('#game')){ $('#app').innerHTML = gameShell(); window.scrollTo(0,0); }
  const rk = `${s.phase}.${s.round}`;
  const revealDue = s.step==='actions' && s.revealed.length && app.seenReveal!==rk && !(app.draft && app.draft.ready);
  if((revealDue || app.revealing) && s.evfx && s.evfx.key===rk){ if(!app.ev || app.ev.key!==rk) app.ev = {key:rk, i:-1}; }
  else app.ev = null;
  const D = evView(s);
  $('#topbar').innerHTML = topbar(D, pr);
  $('#boardwrap .scaler').innerHTML = FW.boardHTML(D) + submitPile(s);
  $('#players').innerHTML = D.players.map((p,i)=>playerCard(D,p,i,who)).join('');
  $('#gc').innerHTML = gcPanel(D);
  $('#upgrades').innerHTML = `<div class="phead"><span class="mhead2"><span class="ticon" style="background:#7B61C9">${(FW.BOARD7||{}).up18||''}</span><span><h3>Upgrade market</h3><small>4 face up. Build one at the Control Panel; refill from the deck after a build.</small></span></span><button class="ghost sm" id="b-hideupg">${app.settings.upgHidden?'Show':'Hide'}</button></div><div class="row" ${app.settings.upgHidden?'hidden':''}>${D.upgradeRow.map((id,k)=>FW.upgradeCard(id,s,meP(s,who),{cls:'sm'})).join('')}</div>${s.upgrades.length?`<div class="built">Built (each sits on the room it improves; hover the gear on the board): ${s.upgrades.map(id=>esc(H.upg(id).name)).join(', ')}</div>`:''}`;
  $('#log').innerHTML = s.log.slice(-60).reverse().map(l=>`<div class="l ${l.kind}"><span>${l.r}</span>${esc(l.text)}</div>`).join('');
  if(pr.type==='turn'){ const r = s.players[pr.player].round; const ks = ['astro','gc','robot','air'].filter(k=>r[k]>0); if(!ks.includes(app.token)) app.token = ks[0]||null; }
  fitBoard(); fitGC(); syncLayer();
  wireBoard(); wireZoom();
  // Shawna (Dec 19, game A944M): decisions caused by this round's events (Cabin Fever discards, Found Spare Resources,
  // Innovative Solution) wait until the events have been revealed on the board and Continue is pressed
  app.holdPrompts = !!app.cl || !!(s.cleanup && app.seenCleanup!==s.cleanup.key) || revealDue || !!app.revealing;
  $('#b-hideupg').onclick = () => { app.settings.upgHidden = !app.settings.upgHidden; save(); render(); };
  renderDock(s, pr, who);
  padForDock();
  if(app.tutorial) tutorialStep();
  roleReminder(s, pr, who);
  if(app.draft && app.draft.ready) return;      // waiting for Confirm: no reveal, round-end walkthrough or end screen yet
  if(s.over) return showEnd(s);
  // reveal modal once per round
  if(revealDue){ app.seenReveal = rk; save(); if(document.hidden){ app.missed = 'reveal'; if(s.queue.length) setTimeout(render, 0); } else revealOnBoard(s); }
  // end-of-round walkthrough, once per round
  if(s.cleanup && app.seenCleanup!==s.cleanup.key){ app.seenCleanup = s.cleanup.key; save(); if(document.hidden) app.missed = 'cleanup'; else playCleanup(s); }
  else if(app.cl && app.cl.s===s) applyCleanup(app.cl.i, true);
}
function gameShell(){
  return `<div id="game"><div id="topbar"></div>
    <div class="layout"><main><div class="bzoom">${zoomCtl('board')}</div><div id="boardwrap"><div id="boardsizer"><div class="scaler"></div></div></div>
      <div class="under"><div id="gc" class="panel"></div><div id="upgrades" class="panel"></div></div></main>
      <aside><div id="players"></div><details class="panel" id="logbox"><summary>Mission log</summary><div id="log"></div></details></aside></div>
    <div id="dock"></div></div>`;
}
// phases and rounds tracker: GC main screen, and also across the top of the window (Shawna, Dec 16)
// Funding track D (Shawna, Dec 17; design FundingTrackD.dc.html): cells in dollars, gold goals, one circle per round
// under the track so each phase's LAST round sits right under its goal; phase brackets with events per round.
const PH_COL = ['#4FC1B5','#F2B33D','#E07BA8'];
function fundTrack(s, compact){
  const mid = compact==='mid'; if(mid) compact = false;
  const MAXV = 15, goals = FW.goals(s), cw = compact?34:mid?38:62, gap = compact?2:mid?3:4, ch = compact?16:mid?26:30, cr = compact?14:mid?22:24;
  const cx = v => (v-1)*(cw+gap), W = MAXV*(cw+gap)-gap, y = compact?7:10;
  const money = v => v<10 ? `$${v*100}M` : `$${(v/10).toFixed(1).replace('.0','')}B${v===MAXV?'+':''}`;
  const f = Math.min(MAXV, s.funding);
  let o = '';
  for(let v=1; v<=MAXV; v++){ const gi = goals.indexOf(v);
    o += `<span class="fdc ${gi>=0?'goal':''} ${f===v?'on':''}" style="left:${cx(v)}px;top:${y}px;width:${cw}px;height:${ch}px" title="${money(v)}${gi>=0?` · Phase ${['I','II','III'][gi]} goal`:''}">${money(v)}</span>`; }
  const mk = compact?9:16;
  o += `<span class="fdmark" title="Crew funding: ${FW.money(s.funding)}" style="left:${(f>0?cx(f)+cw/2:-mk/2-3)-mk/2}px;top:${y-mk*0.75}px;width:${mk}px;height:${mk}px"></span>`;
  let n = 0;
  [1,2,3].forEach(p=>{ const g = goals[p-1], R = FW.roundsIn(s,p), c = PH_COL[p-1];
    for(let i=1;i<=R;i++){ n++; const v = g-(R-i), cur = s.phase===p && s.round===i && !s.over, done = p<s.phase || (p===s.phase && i<s.round) || s.over;
      o += `<span class="fdr ${cur?'cur':''} ${done?'done':''}" title="Phase ${['I','II','III'][p-1]}, round ${i}${i===R?' (goal checked after this round)':''}" style="left:${cx(v)+cw/2-cr/2}px;top:${y+ch+(compact?4:6)}px;width:${cr}px;height:${cr}px;--pc:${c}">${n}</span>`; }
    o += `<span class="fdt" style="left:${cx(g)+cw/2-1}px;top:${y+ch}px;height:${compact?4:6}px;background:${c}"></span>`;
    if(!compact){ const L = cx(p===1?1:goals[p-2]+1), Rr = cx(g)+cw;
      o += `<span class="fdb ${s.phase===p?'cur':''}" style="left:${L}px;top:${y+ch+34}px;width:${Rr-L}px;--pc:${c}"><b>Phase ${['I','II','III'][p-1]}</b><span class="evchip" title="${FW.eventsPerRound(s,p)} event cards revealed each round"><svg width="9" height="12" viewBox="0 0 9 12" aria-hidden="true"><rect x="0.75" y="0.75" width="7.5" height="10.5" rx="1.5" fill="#F2A0B6" stroke="#fff" stroke-width="1"/></svg>${FW.eventsPerRound(s,p)}</span></span>`; }
  });
  if(!compact && goals[2] < MAXV){ const L = cx(goals[2]+1), Rr = cx(MAXV)+cw; o += `<span class="fdb extra" style="left:${L}px;top:${y+ch+34}px;width:${Rr-L}px">Extra funding</span>`; }
  return `<div class="fdtrack ${compact?'mini':''} ${mid?'midt':''}" style="width:${W}px;height:${compact? y+ch+4+cr+1 : y+ch+34+26}px">${o}</div>`;
}
function phaseTrack(s){
  const G = FW.GC7 || {icons:{}}; const goals = FW.goals(s); const evN = p => FW.eventsPerRound(s, p);
  return [1,2,3].map(p=>`<span class="ph2 ${s.phase===p?'cur':''}"><b>Phase ${['I','II','III'][p-1]}</b><span class="pp">${Array.from({length:FW.roundsIn(s,p)},(_,k)=>k+1).map(rd=>{ const done = p<s.phase||(p===s.phase&&rd<s.round), cur = p===s.phase&&rd===s.round; return `<i class="${done?'done':''} ${cur?'cur':''}" title="Phase ${p}, round ${rd}${cur?' (now)':done?' (done)':''}"></i>`; }).join('')}</span><span class="gl">goal <em>${FW.money(goals[p-1])}</em></span><span class="evchip" title="Event cards that hit the station each round in Phase ${['I','II','III'][p-1]} (${FW.DIFFICULTY[s.difficulty].name})">${G.icons.card12||''}${evN(p)}</span></span>`).join('');
}
function topbar(s, pr){
  const step = s.over ? 'Game over' : s.step==='events' ? 'Events: everyone secretly submits a card' : s.step==='actions' ? `Actions: ${esc(s.players[s.turn].name)}’s turn` : s.step;
  return `<div class="tb-left"><b class="logo">FAREWELL</b><span class="ph tbph" title="Phase ${['I','II','III'][s.phase-1]||'III'}, round ${Math.min(FW.roundsIn(s),s.round)} · funding ${FW.money(s.funding)}">${fundTrack(s, true)}</span><span class="st">${step}</span></div>
  <div class="tb-right"><span class="chip" title="Shared crew funding / this phase's goal">Crew funding ${FW.money(s.funding)} of ${FW.money(H.goal(s,Math.min(3,s.phase)))} goal</span>
   ${FW.net.on?`<button class="chip online" id="b-seats" title="Game code, link and seats">Online · ${esc(FW.net.code)} · you: ${FW.net.mySeats.map(i=>esc(s.players[i].name)).join(', ')||'watching'}</button>`:''}${FW.net.on?`<button class="ghost sm chatbtn" id="b-chat" aria-pressed="${chatUI.open?'true':'false'}">Chat${chatUI.unread?`<span class="cbadge">${chatUI.unread}</span>`:''}</button>`:''}${FW.net.on&&FW.net.mySeats.length&&FW.PUSH&&FW.PUSH.worker?`<button class="ghost sm" id="b-alerts" title="Get a notification when it’s your turn">${s.pushEp&&FW.net.mySeats.every(i=>s.pushEp[i])&&(()=>{ try{ return localStorage.getItem('fw-alerts'); }catch(e){ return null; } })()?'Alerts on':'Turn alerts'}</button>`:''}<button class="ghost sm" id="b-undo" title="Undo last move" ${FW.net.on&&!app.draft?'hidden':''}>Undo</button><button class="ghost sm" id="b-rules">Rules</button><button class="ghost sm" id="b-settings">Game settings</button><button class="ghost sm" id="b-help">Help</button><button class="ghost sm" id="b-sound" aria-pressed="${app.settings.sound&&app.settings.sound.on?'true':'false'}">${app.settings.sound&&app.settings.sound.on?'Sound on':'Sound off'}</button><button class="ghost sm" id="b-menu">Menu</button></div>`;
}
const gcHex = p => p && p.gcSeat ? '#AEB4BD' : colorHex(p);   // 6th-player Ground Control tokens are silver
function playerCard(s, p, i, who){
  const owned = H.tokensOwned(s,p); const r = p.round;
  const isTurn = (s.step==='actions' && s.turn===i) || (FW.prompt(s).player===i);
  // the real pieces, as on the board (Shawna, Dec 16): animal meeples, Ground Control token, robot, airlock token
  const col = colorHex(p);
  const toks = r ? `${Array(r.astro).fill(`<span class="tkm" title="Astronaut">${FW.meeple(col,18,p.name)}</span>`).join('')}${Array(r.gc).fill(`<span class="tkm" title="Ground Control token">${FW.gcToken(gcHex(p),17,p.name)}</span>`).join('')}${Array(r.robot).fill(`<span class="tkm" title="Robot">${FW.robotIcon(20)}</span>`).join('')}${Array(r.air).fill(`<span class="tkm air" title="In the airlock">${FW.meeple(col,16,p.name)}</span>`).join('')}` : '';
  if(p.gcSeat){   // C12: the Ground Control player (Dec 17) - no health, hand or cubes; public Mission score card
    const g = FW.gcScore(s); const tot = g.funding + g.docks + g.lost;
    return `<div class="pcard gcseat ${isTurn?'turn':''}" style="--pc:${col}">
      <div class="ph1">${FW.gcToken(gcHex(p),26,p.name)}<div class="pn"><b>${presDot(i)}${esc(p.name)}</b><small>Ground Control • 4 tokens a round${s.robot.holder===i?' • has the robot':''}</small>${FW.net.on && !['here','joined'].includes(FW.net.seatStatus(i).st)?presTag(i):''}</div>${''}</div>
      <div class="mscard"><b>Mission score card</b><small>Ground Control wins only if the crew survives.</small>
        <div class="msrow"><span>Funding over the final goal (+1 per $100M, max 4)</span><b>+${g.funding}</b></div>
        <div class="msrow"><span>Rockets docked (+1 each)</span><b>+${g.docks}</b></div>
        <div class="msrow"><span>Astronauts lost (−2 each)</span><b>${g.lost}</b></div>
        <div class="msrow tot"><span>Score now</span><b>${tot}</b></div></div>
      ${toks?`<div class="toks" title="Tokens left this round">${toks}</div>`:''}
    </div>`; }
  const hp = Math.max(0,p.health)/p.maxHealth*100;
  const sub = s.step==='events' ? (i in s.submissions ? '<span class="pill ok">submitted</span>' : (owned&&p.hand.length?'<span class="pill">choosing…</span>':'')) : '';
  return `<div class="pcard ${isTurn?'turn':''} ${owned?'':'out'}" style="--pc:${colorHex(p)}">
    <div class="ph1">${FW.meeple(colorHex(p),26,p.name)}<div class="pn"><b>${presDot(i)}${esc(p.name)}</b><small>${animal(p)} • ${FW.COLORS.find(c=>c.id===p.color).name} crew${p.character?` • ${esc(FW.CHARACTERS.find(c=>c.id===p.character).name)}`:''}</small>${FW.net.on && !['here','joined'].includes(FW.net.seatStatus(i).st)?presTag(i):''}</div>${sub}${i===s.startPlayer?`<span class="sptok" title="Starting player: places first this round">${FW.startToken(26)}<small>Starts</small></span>`:''}<span class="pill pts" title="Points so far">★ ${runningScore(p)}</span></div>
    <div class="hp"><div class="hpbar" style="width:${hp}%;background:${p.health<=1?'#E5484D':p.health<=4?'#F6B27A':'#2BB3A8'}"></div><span>Health ${p.health}/${p.maxHealth}</span></div>
    <div class="res">${RES.map(x=>`<span class="rc">${FW.cube(x,18)}${p.res[x]}</span>`).join('')}<span class="rc">${FW.tokenIcon('R',16)}${p.R}</span><span class="rc">${FW.tokenIcon('P',16)}${p.P}</span></div>
    <div class="meta"><span title="Tokens: ${owned} on the crew">Crew ${owned}${p.dead?` • ${p.dead} dead`:''}${p.sentHome?` • ${p.sentHome} home`:''}</span><span>Hand ${p.hand.length}</span></div>
    ${scoreTracks(p)}
    ${toks?`<div class="toks" title="Tokens left this round">${toks}</div>`:''}
  </div>`;
}
// Points counter B3 (Shawna's pick, Dec 17; design ScoreTiersB3.dc.html): one row per category, five tier columns
// aligned across rows (-1 .. +4, crew-card colours), one box per count, player's marker on the current count.
const PTC = {'-1':'#7A2E35',1:'#4A4E57',2:'#6E6440',3:'#A8692B',4:'#F2C14E'}, TIERS = [-1,1,2,3,4];
const SCAT = [['Upgrades','upgrades','upgradesBuilt'],['Repairs','repairs','repairs'],['Papers','papers','papers'],['Spacewalks','spacewalks','spacewalks']];
function tierOf(tab, v){ for(const [min,pt] of tab) if(v>=min) return pt; return tab[tab.length-1][1]; }
function tierCounts(tab){ const top = tab[0][0], m = {}; TIERS.forEach(x=>m[x]=[]); for(let v=0; v<=top; v++) m[tierOf(tab,v)].push(v===top?v+'+':String(v)); return m; }
function runningScore(p){ const T = FW.SCORE_TABLE; return SCAT.reduce((a,[,k,f])=>a+tierOf(T[k], p[f]||0), 0) - 2*((p.dead||0)+(p.sentHome||0)); }
function scoreTracks(p){
  const T = FW.SCORE_TABLE, C = SCAT.map(([,k])=>tierCounts(T[k])), col = colorHex(p);
  const fl = x => Math.max(1.6, ...C.map(m=>m[x].length));
  const grid = `grid-template-columns:auto ${TIERS.map(x=>fl(x)+'fr').join(' ')}`;
  const lab = x => x<0 ? '−1' : '+'+x;
  const head = `<span></span>${TIERS.map(x=>`<span class="b3h" style="background:${PTC[x]}${x===4?';color:#2A1E00':''}">${lab(x)} pt</span>`).join('')}`;
  const rows = SCAT.map(([nm,k,f],ci)=>{ const v = p[f]||0, top = T[k][0][0], cur = v>=top ? top+'+' : String(v);
    return `<span class="b3n" title="${nm}: ${v} (${lab(tierOf(T[k],v))} point${Math.abs(tierOf(T[k],v))===1?'':'s'})">${nm}</span>` + TIERS.map(x=>`<span class="b3c" style="background:${PTC[x]}">${C[ci][x].map(c=>`<i class="${c===cur?'on':''}">${c}${c===cur?`<b class="b3m" style="background:${col}"></b>`:''}</i>`).join('')}</span>`).join(''); }).join('');
  const lost = (p.dead||0)+(p.sentHome||0);
  return `<div class="b3"><div class="b3g" style="${grid}">${head}${rows}</div><div class="b3t">Total <b>${runningScore(p)}</b>${lost?`<small>incl. −${2*lost} lost</small>`:''}</div></div>`;
}
function gcPanel(s){
  // Ground Control board B2 (Shawna, Dec 17; design gfx_gc2.py): 440 x 325 mm at 2 px/mm like the station, on the
  // console-room floor. Screens on top, four station-style action cards, Load (cube spots + face-up Orders + a nose notch
  // in its right edge = rocket spot 1, rocket lying nose-left), Launch running to the board edge where a half-rocket notch
  // in the edge is spot 2 (rocket upright, half off the board, on a launch platform). Upgrade market = separate strip.
  const G = FW.GC7 || {spaces:{}, icons:{}, cubes:{}}; const spaces = H.gcSpaces(s);
  const occ = sp => { const o = H.occupants(s,sp)[0]; return o ? FW.gcToken(gcHex(s.players[o.player]),24,s.players[o.player].name) : ''; };
  const closed = sp => s.flags.closed && s.flags.closed[sp];
  const gcUp = (id, txt) => s.upgrades.includes(id) ? `<span class="gcupg" data-upgrade="${id}">${(FW.BOARD7||{}).up||''}<b>${esc(H.upg(id).name)}</b><small>${txt}</small></span>` : '';
  const OX = 20, OY = 56, BW = 880, BH = 650, CW = 178, CH = 127;
  const COL = {lobby:'#C99A2E', food:'#1D9A8F', robot:'#3B7DD8', draw1:'#3B7DD8', load:'#D9822B', launch:'#D9822B'};
  const NOTE = {lobby:'Publicity counts double with Advertising Campaign.', food:`${s.rules.C3?'3':'2'} per crew${s.upgrades.includes('supplychain')&&s.rules.C3?' (Supply Chains)':''}.`, draw1:"Adds to this round's shipment.",
    launch:'Move the rocket to the pad. At round end it flies to the Docking Bay.'};
  const card = (sp, x, y, w, h) => { const g = G.spaces[sp] || {name:sp, icon:'', formula:''}, c = COL[sp] || g.color;
    const note = sp==='robot' ? `${s.robot.holder==null?`<span class="robotdock" title="The robot is docked here">${FW.robotIcon(26)}</span>`:''}<small class="note">${s.robot.holder==null?'Robot is docked here.':'Robot is with '+esc(s.players[s.robot.holder].name)+(s.robot.ready?'.':' (from next round).')}</small>` : `<small class="note">${NOTE[sp]||''}</small>`;
    const ut = sp==='lobby' ? gcUp('advert','Publicity counts double') : (sp==='food' && s.rules.C3) ? gcUp('supplychain','Each food token = 3 per crew') : '';
    return `<button class="gcb2 space ${closed(sp)?'closed':''} ${ut?'gcupgd':''}" data-space="${sp}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><span class="band" style="background:${ut?'#7B61C9':c}"></span>
      <span class="gin"><span class="thead"><span class="ticon" style="background:${c}">${g.icon}</span><b data-nosym>${esc(g.name)}</b></span><span class="formula">${g.formula}</span>${ut}${note}</span>
      <span class="spot" style="border-color:${c}">${occ(sp)}</span>${closed(sp)?'<span class="closedtag">Closed this round</span>':''}</button>`; };
  const gap = (BW-40-4*CW)/3;
  const acts = ['lobby','food','robot','draw1'].filter(sp=>spaces.includes(sp)&&G.spaces[sp]).map((sp,i)=>card(sp, OX+20+i*(CW+gap), OY+166, CW, CH)).join('');
  // rocket geometry (real piece, 2 px/mm, same as the station)
  const RK = (FW.BOARD8||{}).rocket || {W:152,H:268,half:44,nose:35,tip:4,finbot:240,d:''};
  const LX = OX+20, LY = OY+346, LW = 380, LH = 250, NL = RK.nose;
  const LD = `M12 0 H${LW-12} A12 12 0 0 1 ${LW} 12 V${(LH/2-RK.half).toFixed(2)} L${(LW-NL).toFixed(2)} ${LH/2} L${LW} ${(LH/2+RK.half).toFixed(2)} V${LH-12} A12 12 0 0 1 ${LW-12} ${LH} H12 A12 12 0 0 1 0 ${LH-12} V12 A12 12 0 0 1 12 0 Z`;
  const notchD = (FW.BOARD8||{}).gcLoadNotch || LD;
  const lt = G.spaces.load || {icon:'', formula:''};
  const espots = ['O','H','C','Al','Au'].map(k=>`<button class="lspot space ${closed('res_'+k)?'closed':''}" data-space="res_${k}" title="Load ${k}: every face-up order showing ${k}" style="--cc:${k==='C'?'#8A8F99':FW.RES_INFO[k].front}">${H.occupants(s,'res_'+k).length?occ('res_'+k):(G.cubes20||G.cubes)[k]||''}</button>`).join('');
  const loadLeft = s.rules.C3
    ? `<button class="space loadc3b ${closed('load')?'closed':''}" data-space="load"><span class="formula">${lt.formula||''}</span><small>Choose which face-up orders go on the rocket.</small><span class="spot" style="border-color:${COL.load}">${occ('load')}</span></button>`
    : `<small class="note">Put your token on a colour: every face-up order showing it goes into the rocket.</small><span class="lgrid">${espots}</span><small class="note dim">One token per colour. ${H.capacity(s)} slots; orders that don't fit wait.</small>`;
  const ORX = LX+190, ORY = LY+46, OS = 127/300;
  const orders = `<span class="olabel" style="left:${ORX}px;top:${ORY-20}px">${G.icons.inbox||''}ORDERS · FACE UP</span>
    <button class="ordslot" id="b-orders" style="left:${ORX}px;top:${ORY}px" title="Orders pile: tap to look">${s.orders.length ? s.orders.slice(-3).map((id,k)=>`<span class="ocard2" style="left:${k*5}px;top:${k*4}px;transform:scale(${OS})">${FW.eventCard(id)}</span>`).join('') + `<b class="ocount">${s.orders.length}</b>` : '<small>ORDERS</small>'}</button>`;
  const load = `<div class="gload" style="left:${LX}px;top:${LY}px;width:${LW}px;height:${LH}px;clip-path:path('${notchD}')"><span class="band" style="background:${COL.load}"></span>
      <span class="gin" style="width:170px"><span class="thead"><span class="ticon" style="background:${COL.load}">${G.icons.crate||lt.icon}</span><b>Load</b></span>${loadLeft}${gcUp('supplychain','Load a second colour too')}</span></div>
    <svg class="ledge" width="${LW}" height="${LH}" style="left:${LX}px;top:${LY}px" aria-hidden="true"><path d="${notchD}" fill="none" stroke="#2B3F63" stroke-width="2"/></svg>${orders}`;
  // spot 1: rocket lies sideways, nose left in the Load notch
  const tipx = LX+LW-NL, cy = LY+LH/2;
  const rot = (x, y, deg, inner) => `<div class="rspot gcr" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${RK.W}px;height:${RK.H}px;transform:rotate(${deg}deg)">${inner}</div>`;
  const dashed = `<svg width="${RK.W}" height="${RK.H}" aria-hidden="true" style="overflow:visible"><path d="${RK.d}" fill="rgba(107,151,247,.06)" stroke="#6B97F7" stroke-width="2" stroke-dasharray="6 4" stroke-linejoin="round"/></svg>`;
  const c1x = tipx - RK.tip + RK.H/2;
  const spot1 = `<div data-rocket-spot="1">${rot(c1x-RK.W/2, cy-RK.H/2, -90, s.rocket.pos===1 ? FW.rocketPiece(s,'',RK) : dashed)}</div><span class="rlabel" style="left:${(tipx+RK.H*0.28).toFixed(0)}px;top:${(cy+RK.W/2+4).toFixed(0)}px">1 · LOADING</span>`;
  // spot 2: the board edge itself; left half of the rocket outline cut into it, platform + tower
  const EDGE = OX+BW, r2x = EDGE-RK.W/2, r2y = LY-14, baseY = r2y+RK.finbot+2, pw = RK.W/2+36;
  const TX = Math.round(tipx - RK.tip + RK.H + 14), TW = EDGE-TX;
  const lg = G.spaces.launch;
  const launch = lg ? `<button class="gcb2 launchb2 space ${closed('launch')?'closed':''}" data-space="launch" style="left:${TX}px;top:${LY-24}px;width:${TW}px;height:${LH+48}px"><span class="band" style="background:${COL.launch}"></span>
      <span class="gin" style="width:${Math.round(TW-pw-14)}px"><span class="thead"><span class="ticon" style="background:${COL.launch}">${lg.icon}</span><b>Launch</b></span><span class="formula">${lg.formula}</span><small class="note">${NOTE.launch}</small></span>
      <span class="spot" style="border-color:${COL.launch}">${occ('launch')}</span>${closed('launch')?'<span class="closedtag">Closed this round</span>':''}</button>` : '';
  const platform = `<div class="lplat" style="left:${EDGE-pw}px;top:${baseY.toFixed(0)}px;width:${pw}px"></div>`;
  const tower = `<svg class="ltower" width="20" height="${(RK.finbot-30).toFixed(0)}" aria-hidden="true" style="left:${(EDGE-pw+4).toFixed(0)}px;top:${(r2y+30).toFixed(0)}px"><g opacity="0.8"><rect x="4" y="0" width="10" height="${(RK.finbot-30).toFixed(0)}" fill="#555B66"/>${Array.from({length:Math.max(0,Math.floor((RK.finbot-44)/14))},(_,k)=>4+k*14).map(yy=>`<path d="M4 ${yy} L14 ${yy+12} M14 ${yy} L4 ${yy+12}" stroke="#3C4149" stroke-width="2"/>`).join('')}</g></svg>`;
  const notch = `<svg class="pnotch" width="${RK.W}" height="${RK.H}" style="left:${r2x}px;top:${r2y}px" aria-hidden="true"><defs><clipPath id="lhN"><rect x="-5" y="-5" width="${RK.W/2+1.5}" height="${RK.H+10}"/></clipPath><clipPath id="rhN"><rect x="${RK.W/2}" y="-5" width="${RK.W}" height="${RK.H+10}"/></clipPath></defs>
      <path d="${RK.d}" fill="#0A1426" stroke="#0A1426" stroke-width="4"/>
      <g clip-path="url(#lhN)"><path d="${RK.d}" fill="none" stroke="#3A4A66" stroke-width="3" stroke-linejoin="round"/></g>${s.rocket.pos===2?'':`<path d="${RK.d}" fill="rgba(107,151,247,.06)" stroke="#6B97F7" stroke-width="1.6" stroke-dasharray="5 3"/>`}</svg>`;
  // Shawna (Dec 19): a real cutout has no board edge running through it, and the dotted rocket outline is printed on both halves
  const spot2 = `<div class="rspot gcr" data-rocket-spot="2" style="left:${r2x}px;top:${r2y}px">${s.rocket.pos===2 ? FW.rocketPiece(s,'',RK) : ''}</div><span class="rlabel" style="left:${(EDGE+RK.W/2+8).toFixed(0)}px;top:${(r2y+50).toFixed(0)}px">2 · LAUNCH PAD<small>Flies to the station's Docking Bay at round end.</small></span>`;
  const path = `<svg class="lpaths" width="${EDGE}" height="${OY+BH}" aria-hidden="true"><path d="M${(tipx-RK.tip+RK.H+2).toFixed(0)} ${cy} H${(EDGE-RK.W/2-30).toFixed(0)}" stroke="#6B97F7" stroke-width="2.5" stroke-dasharray="7 6"/><path d="M${(EDGE-RK.W/2-38).toFixed(0)} ${cy-6} L${(EDGE-RK.W/2-28).toFixed(0)} ${cy} L${(EDGE-RK.W/2-38).toFixed(0)} ${cy+6} Z" fill="#6B97F7"/></svg>`;
  // separate upgrade market strip (real card size: landscape 178 x 127)
  const MY = OY+BH+56, MW = 4*CW+5*12+130;
  const market = `<button class="mkt2" id="b-upgs" style="left:${OX}px;top:${MY}px;width:${MW}px;height:${CH+24}px" title="Upgrade market: tap to see the cards"><span class="mhead"><span class="ticon" style="background:#7B61C9">${(FW.BOARD7||{}).up18||''}</span><b>Upgrade market</b><small>4 face up. Refill from the deck after a build.</small></span>
      ${[0,1,2,3].map(k=>{ const id = s.upgradeRow[k]; return `<span class="mslot" style="left:${130+k*(CW+12)}px;width:${CW}px;height:${CH}px">${id?FW.upgFace(s,id):'<small>empty</small>'}</span>`; }).join('')}</button>`;
  const lobby = `<div class="screen2 b2" style="left:${OX+20}px;top:${OY+22}px;width:170px;height:118px"><span class="slabel">LOBBY TRAY</span>
      <div class="lob"><span class="ltray big"><span class="abig">${FW.tokenIcon('R',26)}<b>×${s.gcSupply.R}</b></span><span class="abig">${FW.tokenIcon('P',26)}<b>×${s.gcSupply.P}</b></span></span><small>Research and Publicity from the Comm Link wait here.</small></div></div>`;
  const mainScr = `<div class="screen2 b2 mainscr" style="left:${OX+206}px;top:${OY+22}px;width:654px;height:118px"><span class="slabel">MAIN SCREEN · FUNDING AND ROUNDS <b>Crew has ${FW.money(s.funding)}</b></span>${fundTrack(s,'mid')}</div>`;
  return `<div class="gc7 gcb2wrap">${zoomCtl('gc')}
    <div id="gcwrap"><div id="gcsizer"><div class="gcstage b2stage" style="width:${GC_W}px;height:${GC_H}px">
      <div class="gcboard" style="left:${OX}px;top:${OY}px;width:${BW}px;height:${BH}px">${G.floor||''}</div>
      <div class="gchdr"><h3>GROUND CONTROL</h3><small>${s.gcSeat!=null?`${esc(s.players[s.gcSeat].name)} runs Ground Control with 4 tokens a round`:'Each player has 1 Ground Control token per round'}</small></div>
      ${lobby}${mainScr}${acts}${load}${launch}${path}${platform}${tower}${notch}${spot1}${spot2}
    </div></div></div>
    <details class="rocketbox"><summary>Rocket cargo</summary><div class="rbin">${FW.rocketHTML(s)}<div><p>${['At Load (Ground Control)','On the launch pad','Docked at the Docking Bay'][s.rocket.pos-1]}. ${H.rocketLoad(s)}/${H.capacity(s)} cubes${s.rocket.waitingFood?`, ${s.rocket.waitingFood} food waiting for the next flight`:''}.</p><p class="fine">Load at Ground Control, then Launch: the rocket docks at the Docking Bay at the end of that round.</p></div></div></details>
  </div>`;
}
const GC_W = 1130, GC_H = 740;   // Dec 19: market strip removed (the Upgrade market panel below is the one place)
// zoom (+ / − / fit) for the station board and Ground Control, remembered in settings
function zoomOf(w){ return ((app.settings.zoom||{})[w]) || 1; }
function zoomCtl(w){ return `<div class="zoomctl" data-zoom="${w}"><button class="ghost sm" data-zz="-" aria-label="Zoom out">−</button><button class="ghost sm" data-zz="fit" aria-label="Fit to screen">Fit</button><button class="ghost sm" data-zz="+" aria-label="Zoom in">+</button></div>`; }
function wireZoom(){
  $$('[data-zoom] [data-zz]').forEach(b=>b.onclick=()=>{ const w = b.closest('[data-zoom]').dataset.zoom; const z = app.settings.zoom = app.settings.zoom || {};
    const v = zoomOf(w); z[w] = b.dataset.zz==='fit' ? 1 : Math.max(0.6, Math.min(2.5, +(v * (b.dataset.zz==='+'?1.25:0.8)).toFixed(3)));
    save(); fitBoard(); fitGC(); syncLayer(); });
  $$('#boardwrap, #gcwrap').forEach(el=>{ if(el.dataset.wz) return; el.dataset.wz = 1;
    el.addEventListener('wheel', e=>{ if(!e.ctrlKey) return; e.preventDefault(); const w = el.id==='gcwrap'?'gc':'board'; const z = app.settings.zoom = app.settings.zoom||{}; z[w] = Math.max(0.6, Math.min(2.5, zoomOf(w)*(e.deltaY<0?1.1:0.9))); fitBoard(); fitGC(); syncLayer(); clearTimeout(app.zsave); app.zsave = setTimeout(save, 400); }, {passive:false}); });
}
function fitGC(){
  const wrap = $('#gcwrap'), sc = $('#gcwrap .gcstage'); if(!wrap||!sc) return;
  const w = wrap.clientWidth; const k = Math.min(1, Math.max(w/GC_W, w<700 ? 0.5 : 0)) * zoomOf('gc');
  sc.style.transform = `scale(${k})`; wrap.style.height = (GC_H*k)+'px'; wrap.classList.toggle('pan', GC_W*k > w+1); const sz = $('#gcsizer'); if(sz) sz.style.width = (GC_W*k)+'px';
}
window.addEventListener('resize', ()=>{ if(app.s) fitGC(); });

// ---------- board scaling and wiring ----------
function fitBoard(){
  const wrap = $('#boardwrap'), sc = $('#boardwrap .scaler'); if(!wrap||!sc) return;
  const [BW, BH] = FW.boardSize ? FW.boardSize() : [1400, 1000];
  const w = wrap.clientWidth; const k = Math.min(1, Math.max(w/BW, w<700 ? 0.5 : 0)) * zoomOf('board');
  sc.style.transform = `scale(${k})`; wrap.style.height = (BH*k)+'px'; sc.parentElement.classList.toggle('pan', BW*k > w+1); const sz = $('#boardsizer'); if(sz) sz.style.width = (BW*k)+'px';
}
window.addEventListener('resize', ()=>{ if(app.s){ fitBoard(); syncLayer(); } });
function wireBoard(){
  const s = app.s; const who = actor();
  const pr = FW.prompt(s);
  // a finished turn waiting for Confirm: the board doesn't act for the next player yet (it used to, and the two got mixed up)
  const D = app.draft, waitConfirm = !!(D && D.ready);
  const myTurn = pr.type==='turn' && !needPass(who) && !waitConfirm;
  const avail = (myTurn && app.token) ? FW.availableSpaces(s, who, app.token) : [];
  const r = myTurn ? s.players[who].round : null;
  const now = `${s.phase}.${s.round}`;
  const canWalk = myTurn && r && r.air>0 && FW.availableSpaces(s, who, 'air').includes('spacewalk') && s.airlock.some(a=>a.player===who && a.since!==now);
  $$('[data-space]').forEach(el=>{
    const sp = el.dataset.space; if(!sp) return;
    el.classList.toggle('avail', sp==='walk' ? canWalk : avail.includes(sp));
    el.onclick = (e) => {
      e.stopPropagation();
      if(sp==='walk'){ if(canWalk){ app.token='air'; return spacewalkModal(who); } return showSpaceInfo(sp); }
      if(waitConfirm && changeMind(sp)) return;
      if(avail.includes(sp)) return chooseSpace(sp);
      // a glowing space for another of your tokens: switch to that token
      if(myTurn){ const k = ['astro','robot','gc'].find(k=>r[k]>0 && FW.availableSpaces(s, who, k).includes(sp)); if(k){ app.token = k; return chooseSpace(sp); } }
      showSpaceInfo(sp);
    };
  });
  $$('[data-stack]').forEach(el=>el.onclick=(e)=>{ e.stopPropagation(); const sys=el.dataset.stack; modal(`<h2>Ongoing ${sys==='solar'?'solar':sys==='o2'?'O₂':'H₂O'} events</h2><div class="cards">${s.stacks[sys].map(id=>FW.eventCard(id)).join('')}</div>`, {cls:'wide'}); });
  const b = id => $('#'+id);
  const ba = b('b-alerts'); if(ba) ba.onclick = () => enableAlerts();
  const bc = b('b-chat'); if(bc) bc.onclick = () => toggleChat(); b('b-undo').onclick = undo; const bs = b('b-seats'); if(bs) bs.onclick = () => lobbyModal(); b('b-rules').onclick = showRules; b('b-settings').onclick = showSettings; b('b-help').onclick = showHelp; b('b-menu').onclick = showMenu; b('b-sound').onclick = () => { app.settings.sound.on = !app.settings.sound.on; save(); render(); if(app.settings.sound.on) FW.sound.chime(); };
  const bu = b('b-upgs'); if(bu) bu.onclick = () => { if(app.settings.upgHidden){ app.settings.upgHidden=false; save(); render(); } const u = $('#upgrades'); if(u) u.scrollIntoView({behavior: reduceMotion()?'auto':'smooth', block:'start'}); };
  const bo = b('b-orders'); if(bo) bo.onclick = () => modal(`<h2>Orders pile (face up)</h2><p>These cards become cubes on the rocket when loaded at Ground Control.</p><div class="cards">${s.orders.map(id=>FW.eventCard(id,{cls:'sm'})).join('')||'<p>No orders yet.</p>'}</div>`, {cls:'wide'});
}
// Shawna (Dec 19, game A944M): people clicked an action, changed their mind and clicked another one, and it went wrong.
// Now, while your finished turn waits for Confirm, tapping a different space you could have taken swaps your last
// placement for that one (same as Undo, then the new space).
function changeMind(sp){
  const d = app.draft; if(!d || !d.ready || app.sending) return false;
  let k = d.moves.length-1; while(k>=0 && d.moves[k].type!=='place') k--;
  if(k<0) return false;
  const last = d.moves[k], before = k ? d.states[k-1] : d.base;
  if(last.space===sp) return false;
  const kinds = ['astro','robot','gc'].filter(t=>before.players[d.seat].round && before.players[d.seat].round[t]>0);
  const tok = [last.token, ...kinds].find(t=>t!=='air' && FW.availableSpaces(before, d.seat, t).includes(sp));
  if(!tok) return false;
  d.moves.splice(k); d.states.splice(k); d.ready = false; app.s = before;
  if(!d.moves.length) app.draft = null;
  app.token = tok; closeModal(); render();
  toast(`Changed your mind: ${(FW.SPACE_INFO[last.space]||{name:last.space}).name} taken back.`);
  chooseSpace(sp); return true;
}
function showSpaceInfo(sp){
  const i = FW.SPACE_INFO[sp] || (sp==='walk'?{name:'Space Walk', text:'Reached from the Airlock: tokens that entered last round may spacewalk to fix solar arrays and each take 1 Research, 1 Publicity and a cube.'}:null);
  const why = spaceReason(sp);
  if(i) toast(`${i.name}: ${why || i.text}`, why?'bad':'');
}
// Why the current player can't use a space right now (null when they can, or when it isn't their turn).
function spaceReason(sp){
  const s = app.s, pr = FW.prompt(s); if(pr.type!=='turn') return null;
  const who = pr.player; if(needPass(who)) return null;
  const r = s.players[who].round, now = `${s.phase}.${s.round}`;
  if(sp==='walk'){
    if(!(r.air>0) || !s.airlock.some(a=>a.player===who && a.since!==now)) return 'Only crew who entered the Airlock in an earlier round can spacewalk.';
    if(s.flags.airlockBroken) return 'The Airlock is broken this round.';
    return null;
  }
  const isGC = H.gcSpaces(s).includes(sp);
  const kind = isGC ? 'gc' : (app.token==='robot' ? 'robot' : 'astro');
  const names = {gc:'Ground Control token', astro:'astronaut', robot:'robot'};
  if(!(r[kind]>0)) return isGC ? 'You have used your Ground Control token this round.' : `You have no ${names[kind]} left this round.`;
  return FW.spaceWhy(s, sp, who, kind);
}

// ---------- the dock (bottom bar: whatever the current player must do) ----------
function padForDock(){ const d = $('#dock'); const l = $('.layout'); if(d && l) l.style.paddingBottom = (d.offsetHeight + 24) + 'px'; }
window.addEventListener('resize', ()=>{ if(app.s) padForDock(); });
// tokens this player has used this round (for the dimmed meeples in the dock)
function usedTokens(s, i){
  const u = {astro:0, gc:0, robot:0}; const now = `${s.phase}.${s.round}`;
  Object.entries(s.board).forEach(([sp, occ])=>(occ||[]).forEach(o=>{ if(o.player!==i || sp==='airlock') return; if(o.kind==='robot') u.robot++; else if(o.kind==='gc') u.gc++; else if(o.kind==='astro' && sp!=='walk' && sp!=='airlock') u.astro++; }));  // airlock tokens are counted from s.airlock below
  s.airlock.forEach(a=>{ if(a.player===i && a.since===now) a.kind==='robot' ? u.robot++ : u.astro++; });
  return u;
}
function snapTo(k){
  const target = k==='gc' ? $('#gc') : k==='air' ? ($('[data-tile="walk"]')||$('#boardwrap')) : $('#boardwrap');
  if(target) target.scrollIntoView({behavior: reduceMotion()?'auto':'smooth', block: k==='air'?'center':'start'});
}
// Shawna (Dec 19): players can see their own hand at all times, not only on their turn. When the dock shows
// something else (waiting for another player, the round summary, a decision), your hand is added below it.
// One seat on this device: shown straight away. Several seats (pass-and-play): tap a name to peek, and the
// peek closes by itself when play moves on, so the next person holding the device doesn't see it.
function renderDock(s, pr, who){
  app.dockOwner = null;
  renderDock0(s, pr, who);
  const d = $('#dock'); if(!d) return;
  d.classList.toggle('handhidden', !!app.settings.handHidden);
  if(s.over || $('.hand', d)) return;
  const html = myHand(s, pr, who); if(!html) return;
  d.insertAdjacentHTML('beforeend', html);
  $$('[data-peek]', d).forEach(b=>b.onclick=()=>{ const i = +b.dataset.peek; app.peek = app.peek===i ? null : i; app.peekKey = dockKey(s, pr, who); renderDock(app.s, FW.prompt(app.s), actor()); padForDock(); });
  const bh = $('#b-hidehand2', d); if(bh) bh.onclick = () => { app.settings.handHidden = !app.settings.handHidden; save(); renderDock(app.s, FW.prompt(app.s), actor()); padForDock(); };
}
const dockKey = (s, pr, who) => `${s.phase}.${s.round}.${s.step}.${pr.type}.${who}.${s.log.length}.${app.draft?app.draft.moves.length:''}`;
function myHand(s, pr, who){
  // Shawna (Dec 19): your secret role is shown with your hand at all times too
  const seats = (FW.net.on ? FW.net.mySeats : s.players.map((p,i)=>i)).filter(i=>s.players[i] && !s.players[i].gcSeat && (s.players[i].hand.length || s.players[i].role));
  if(!seats.length) return '';
  if(app.peek!=null && app.peekKey!==dockKey(s, pr, who)) app.peek = null;   // play moved on: close the peek
  const one = FW.net.on && seats.length===1;
  const own = app.dockOwner!=null && seats.includes(app.dockOwner);
  const show = own ? app.dockOwner : one ? seats[0] : seats.includes(app.peek) ? app.peek : null;
  const hideBtn = show!=null ? `<button class="ghost sm" id="b-hidehand2">${app.settings.handHidden?'Show cards':'Hide cards'}</button>` : '';
  const peekBtns = own || one ? '' : seats.map(i=>{ const q = s.players[i]; return `<button class="ghost sm peekbtn ${app.peek===i?'on':''}" data-peek="${i}" style="--pc:${colorHex(q)}">${FW.meeple(colorHex(q),16,q.name)} ${app.peek===i?'Hide':esc(q.name)+'’s'} hand and role</button>`; }).join('');
  const label = show!=null ? `${esc(s.players[show].name)}’s role and hand (${s.players[show].hand.length})` : 'Look at your hand and role';
  const sp = show!=null ? s.players[show] : null;
  const roleH = sp && sp.role ? `<div class="rolein" title="Your secret role">${FW.roleCard(sp.role)}${sp.character?FW.charCard(sp.character):''}</div>` : '';
  return `<div class="myhand"><small>${label}</small><span class="dock-btns">${peekBtns}${hideBtn}</span></div>${sp?`<div class="hand withrole">${roleH}${sp.hand.map(id=>FW.eventCard(id)).join('')}</div>`:''}`;
}
// Shawna (Dec 19): at the start, prompt each player to look at their secret role so nobody forgets it
function roleReminder(s, pr, who){
  if(app.tutorial || s.over || who==null || s.phase!==1 || s.round!==1 || (pr.type!=='submit' && pr.type!=='turn')) return;
  if(remote(who) || needPass(who) || $('#modal') || app.revealing) return;
  const p = s.players[who]; if(!p || !p.role) return;
  const key = (FW.net.on ? FW.net.code : (app.record && app.record.started) || 'local') + ':' + who;
  let seen = []; try{ seen = JSON.parse(localStorage.getItem('fw-roleseen')||'[]'); }catch(e){}
  if(seen.includes(key)) return;
  seen.push(key); try{ localStorage.setItem('fw-roleseen', JSON.stringify(seen.slice(-60))); }catch(e){}
  const m = modal(`<h2 data-keep>${esc(p.name)}: your secret role</h2><p>Before you play, read your role. It changes how you score at the end, so keep it in mind all game, and keep it secret. It stays next to your hand at the bottom of the screen.</p><div class="cards">${FW.roleCard(p.role)}${p.character?FW.charCard(p.character):''}</div><div class="choices"><button class="primary" data-close>Got it</button></div>`, {cls:'wide', nomin:true});
}
function renderDock0(s, pr, who){
  const d = $('#dock');
  if(app.draft && app.draft.ready){ const p = s.players[app.draft.seat]; app.dockOwner = app.draft.seat;
    d.innerHTML = `<div class="pass confirmbar" style="--pc:${colorHex(p)}">${FW.meeple(colorHex(p),34)}<div><b>${esc(p.name)}: end your turn?</b><small>${app.sending?'Sending…':(()=>{ const q = FW.prompt(s); return q.type!=='turn' && q.type!=='submit' && q.player!=null && q.player!==app.draft.seat ? `Look it over. Confirm sends it to ${esc(s.players[q.player].name)} for their decision; Undo takes back your last step.` : 'Look it over. Changed your mind? Tap a different space. Undo takes back your last step; Confirm ends your turn and passes play on.'; })()}</small></div><span class="dock-btns"><button class="ghost" id="b-dundo" ${app.sending?'disabled':''}>Undo</button><button class="primary" id="b-confirm" ${app.sending?'disabled':''}>Confirm</button></span></div>`;
    $('#b-dundo').onclick = undoDraft; $('#b-confirm').onclick = confirmTurn; return; }
  if(s.over){ d.innerHTML=''; return; }
  if(pr.type!=='turn' && pr.type!=='submit' && app.holdPrompts){
    const ev = app.revealing || (s.step==='actions' && app.seenReveal!==`${s.phase}.${s.round}`);
    d.innerHTML = `<div class="dock-head"><b>${ev?'Events this round':'Round summary'}</b><small>${ev?'See which events hit the station, then press Continue.':'Watch the end-of-round steps on the board, then press Continue.'}${pr.player!=null?` ${esc(s.players[pr.player].name)} has a decision next.`:''}</small></div>`;
    return;
  }
  if(pr.type!=='supplyPick') app.ahead = null;
  // (Dec 19: the unloading wish list / pick-ahead panel is gone; Shawna: it confused people. Old wish moves still replay.)
  if(remote(who)){
    const p = s.players[who]; const seat = (FW.net.game.seats||{})[who];
    const waitingOn = pr.type==='submit' ? pr.players.map(j=>`${esc(s.players[j].name)} ${presTag(j)}`).join(', ') : `${esc(p.name)} ${presTag(who)}`;
    d.innerHTML = `<div class="pass" style="--pc:${colorHex(p)}">${FW.meeple(colorHex(p),34)}<div><b>Waiting for ${waitingOn}</b><small>${seat?`Playing on another device. You’ll hear the chime when it’s your turn. You can close this page and come back with the game link.`:`Nobody has taken this seat yet. Share the game link, or take the seat here.`}</small></div>${seat?'':`<button class="primary" id="b-take">Play ${esc(p.name)} here</button>`}</div>`;
    const bt = $('#b-take'); if(bt) bt.onclick = () => FW.net.claim(who, s.players[who].name).catch(e=>toast('Could not take the seat: '+e.message,'bad'));
    return;
  }
  if(needPass(who)){
    const p = s.players[who];
    d.innerHTML = `<div class="pass" style="--pc:${colorHex(p)}">${FW.meeple(colorHex(p),34)}<div><b>Pass the device to ${esc(p.name)}</b><small>${pr.type==='submit'?'Time to secretly choose an event card.':pr.type==='turn'?'It’s your turn to place a token.':'You have a decision to make.'}</small></div><button class="primary" id="b-iam">I’m ${esc(p.name)}</button></div>`;
    $('#b-iam').onclick = () => { app.viewer = who; render(); };
    return;
  }
  const p = who!=null ? s.players[who] : null;
  const hideBtn = p && p.hand.length ? `<button class="ghost sm" id="b-hidehand">${app.settings.handHidden?'Show cards':'Hide cards'}</button>` : '';
  const mine = (p && !p.gcSeat ? `<button class="ghost sm" id="b-mine">My role${p.character?' & specialty':''}</button>` : '') + hideBtn;
  if(pr.type==='submit'){
    if(!p.hand.includes(app.pick)) app.pick = null;
    const n = FW.eventsPerRound(s);
    d.innerHTML = `<div class="dock-head"><b>${esc(p.name)}: pick an event card to submit face down</b><small>Hover a card to see it big. All submitted cards plus one from the deck are shuffled, and ${n} of them hit the station (Phase ${['I','II','III'][s.phase-1]}: ${n} events a round).</small>
      <span class="dock-btns">${mine}<button class="primary" id="b-submit" ${app.pick?'':'disabled'}>${app.pick?`Submit ${esc(H.ev(app.pick).title)}`:'Select a card'}</button></span></div>
      <div class="hand">${p.hand.map(id=>FW.eventCard(id,{cls:'pickable'+(id===app.pick?' sel':'')})).join('')}</div>`;
    $$('#dock .hand .card').forEach(c=>c.onclick=()=>{ const id=+c.dataset.card; app.pick = app.pick===id ? null : id; renderDock(s, pr, who); padForDock(); });
    $('#b-submit').onclick = () => { const id = app.pick; if(!id) return; app.pick = null; act({type:'submit', player:who, card:id}); if(app.settings.hideHands){ app.viewer=null; render(); } };
  } else if(pr.type==='turn'){
    const r = p.round, u = usedTokens(s, who), col = colorHex(p);
    const kinds = [['astro','Astronauts',r.astro,u.astro],['gc','Ground Control',r.gc,u.gc],['robot','Robot',r.robot,u.robot],['air','In the Airlock',r.air,0]].filter(k=>k[2]+k[3]>0);
    const live = kinds.filter(k=>k[2]>0).map(k=>k[0]);
    if(!app.token || !live.includes(app.token)) app.token = live[0]||null;
    const icon = (k, on) => k==='gc' ? FW.gcToken(gcHex(p), 20, p.name) : k==='robot' ? FW.robotIcon(22) : k==='air' ? `<span class="airtok">${FW.meeple(col,18,p.name)}</span>` : FW.meeple(col, 20, p.name);
    const groups = kinds.map(([k,lab,left,used])=>`<button class="tokgrp ${app.token===k?'on':''} ${left?'':'spent'}" data-tok="${k}" ${left?'':'disabled'} title="${lab}: ${left} left${used?`, ${used} used`:''}">
      <span class="tkicons">${Array.from({length:left},()=>`<span class="tki">${icon(k)}</span>`).join('')}${Array.from({length:used},()=>`<span class="tki used">${icon(k)}</span>`).join('')}</span><small>${lab} · ${left} left</small></button>`).join('');
    d.innerHTML = `<div class="dock-head"><b style="color:${col}">${esc(p.name)}’s turn</b><small>Pick a token, then tap a glowing space. Hover a dark space to see why it is closed.</small>${mine}</div>
      <div class="tokrow">${groups}
      ${app.token==='air'?'<button class="primary" id="b-walk">Spacewalk</button><button class="ghost" id="b-exit">Leave the airlock</button>':''}
      ${(s.patchCards[who]>0 && Object.values(s.holes).some(x=>x))?'<button class="ghost" id="b-patch">Use Patch card</button>':''}
      <button class="ghost" id="b-pass">Pass</button></div>
      <div class="hand">${p.hand.map(id=>FW.eventCard(id)).join('')}</div>`;
    $$('[data-tok]').forEach(b=>b.onclick=()=>{ app.token=b.dataset.tok; render(); snapTo(app.token); });
    $('#b-pass').onclick = () => confirmBox('Pass for the rest of the round?', 'All your remaining tokens go unused this round.', ()=>act({type:'pass', player:who}));
    const bw = $('#b-walk'); if(bw) bw.onclick = () => spacewalkModal(who);
    const be = $('#b-exit'); if(be) be.onclick = () => exitModal(who);
    const bp = $('#b-patch'); if(bp) bp.onclick = () => { const open=[1,2,3,4].filter(n=>s.holes[n]); const m = modal(`<h2>Use your Patch card</h2><p>Seal one hole for free. This is not an action.</p><div class="choices">${open.map(n=>`<button class="ghost" data-h="${n}">Hole ${n}</button>`).join('')}</div>${okRow()}`); pickConfirm(m,'h',v=>`Seal hole ${v}`, v=>{ closeModal(); act({type:'usePatch', player:who, hole:+v}); }); };
  } else {
    app.dockOwner = who;
    d.innerHTML = `<div class="dock-head"><b>${esc(p.name)}: ${esc(pr.why||'decide')}</b>${mine}</div>`;
    promptModal(s, pr);
  }
  d.classList.toggle('handhidden', !!app.settings.handHidden);
  d.classList.toggle('turnstack', pr.type==='turn');
  const bh = $('#b-hidehand'); if(bh) bh.onclick = () => { app.settings.handHidden = !app.settings.handHidden; save(); renderDock(app.s, FW.prompt(app.s), actor()); padForDock(); };
  const bm = $('#b-mine'); if(bm) bm.onclick = () => modal(`<h2>${esc(p.name)}’s secret cards</h2><div class="cards">${FW.roleCard(p.role)}${p.character?FW.charCard(p.character):''}</div><p class="fine">Keep your role secret. It changes how you score.</p>`, {cls:'wide'});
}
function confirmBox(title, body, yes){
  const m = modal(`<h2>${title}</h2><div class="cbody">${body}</div><div class="choices"><button class="primary" id="c-yes">Confirm</button><button class="ghost" data-close>Cancel</button></div>`, {nomin:true});
  $('#c-yes', m).onclick = () => { closeModal(); yes(); };
}

// ---------- prompts (queue) ----------
function stepperRow(prefix, max, label, p){ return RES.filter(r=>max(r)>0).map(r=>stepper(prefix+r, 0, 0, max(r), FW.cube(r,18))).join(''); }
const UNLOAD = 3;
function promptModal(s, q){
  const p = s.players[q.player];
  const send = extra => { closeModal(); act(Object.assign({type:'answer', player:q.player}, extra)); };
  const W = wallet(p);
  if(q.type==='gainCube'){ const m = modal(`<h2>${esc(p.name)}: take a cube</h2><p>${esc(q.why)}</p>${W}${cubePicker('c')}${okRow()}`, {closable:false}); pickConfirm(m,'cube',c=>`Take 1 ${c}`, c=>send({cube:c})); }
  else if(q.type==='loseCube'){ const m = modal(`<h2>${esc(p.name)}: lose a cube</h2><p>${esc(q.why)}</p>${W}${cubePicker('c',{disabled:r=>!p.res[r], count:r=>`you have ${p.res[r]}`})}${okRow()}`, {closable:false}); pickConfirm(m,'cube',c=>`Lose 1 ${c}`, c=>send({cube:c})); }
  else if(q.type==='supplyPick'){
    const order = q.order.map(j=>esc(s.players[j].name)).join(' → ');
    const max = Math.min(q.left, H.rocketLoad(s)); const picks = [];
    // cubes already taken for this pick from the saved list (Shawna: looked like "it only let me take one")
    const got = []; for(let k=s.log.length-1; k>=0 && got.length<UNLOAD; k--){ const mt = /^(.*) takes 1 (\w+) from the rocket \(picked ahead\)\.$/.exec(s.log[k].text||''); if(!mt || mt[1]!==p.name) break; got.unshift(mt[2]); }
    const aheadNote = got.length && q.left<UNLOAD ? `<p class="ahnote">Your saved picks already took ${got.map(c=>FW.cube(c,16)).join(' ')}. ${max<q.left?'':`The rest of your list has run out on the rocket, so choose your last ${max}.`}</p>` : '';
    const m = modal(`<div class="pickwho" style="--pc:${colorHex(p)}">${FW.meeple(colorHex(p),30,p.name)}<b>${esc(p.name)}</b><small>is picking</small></div><h2>${esc(p.name)}: take ${max} ${got.length&&q.left<UNLOAD?'more ':''}cube${max>1?'s':''} from the rocket</h2>${aheadNote}<p>Tap ${max>1?`up to ${max} cubes (tap the same color twice for two)`:'a cube'}, then Confirm once. Picks go round 3 at a time until the rocket is empty (${order}). ${H.rocketLoad(s)} cubes on board.</p>${W}${cubePicker('c',{count:r=>`${s.rocket.cargo[r]||0} on board`})}<div class="wishlist" id="pk"></div>${okRow('Confirm')}`, {closable:false});
    const left = r => (s.rocket.cargo[r]||0) - picks.filter(x=>x===r).length;
    const draw = () => { $('#pk',m).innerHTML = picks.length ? picks.map((c,k)=>`<button class="wchip" data-k="${k}" title="Remove">${FW.cube(c,20)} ${c} ✕</button>`).join('') : '<span class="fine">Nothing picked yet.</span>';
      $$('#pk [data-k]',m).forEach(b=>b.onclick=()=>{ picks.splice(+b.dataset.k,1); draw(); });
      $$('.cp',m).forEach(b=>{ b.disabled = left(b.dataset.cube)<=0 || picks.length>=max; const sm = b.querySelector('small'); if(sm) sm.textContent = `${left(b.dataset.cube)} on board`; });
      const ok = $('#pc-ok',m); ok.disabled = picks.length!==max; ok.textContent = picks.length===max ? `Take ${picks.join(', ')}` : `Pick ${max-picks.length} more`; };
    $$('.cp',m).forEach(b=>b.onclick=()=>{ if(picks.length<max && left(b.dataset.cube)>0){ picks.push(b.dataset.cube); draw(); } });
    $('#pc-ok',m).onclick = () => { if(picks.length===max) send({cubes:picks.slice()}); };
    draw(); }
  else if(q.type==='keepOne'){ const m = modal(`<h2>${esc(p.name)}: keep one card</h2><p>The others are discarded.</p><div class="cards">${q.cards.map(id=>FW.eventCard(id,{cls:'pickable sm'})).join('')}</div>${okRow()}`, {closable:false, cls:'wide'}); pickConfirm(m,'card',id=>`Keep ${H.ev(+id).title}`, id=>send({card:+id})); }
  else if(q.type==='discard' || q.type==='phaseDiscard'){
    const need = q.type==='discard' ? Math.min(q.count,p.hand.length) : p.hand.length-3; const sel = new Set();
    const m = modal(`<h2>${esc(p.name)}: discard ${need} card(s)</h2><p>${esc(q.why)}</p><div class="cards">${p.hand.map(id=>FW.eventCard(id,{cls:'pickable sm'})).join('')}</div><div class="choices"><button class="primary" id="d-ok" disabled>Discard</button></div>`, {closable:false, cls:'wide'});
    $$('.card',m).forEach(c=>c.onclick=()=>{ const id=+c.dataset.card; sel.has(id)?sel.delete(id):sel.add(id); c.classList.toggle('sel'); $('#d-ok',m).disabled = sel.size!==need; });
    $('#d-ok',m).onclick = () => send({cards:[...sel]});
  }
  else if(q.type==='innovate'){ const m = modal(`<h2>${esc(p.name)}: Innovative Solution</h2><p>Discard one active event card.</p><div class="cards">${H.activeCards(s).map(id=>FW.eventCard(id,{cls:'pickable sm'})).join('')}</div>${okRow('Confirm','<button class="ghost" id="i-no">Keep them all</button>')}`, {closable:false, cls:'wide'}); pickConfirm(m,'card',id=>`Discard ${H.ev(+id).title}`, id=>send({card:+id})); $('#i-no',m).onclick=()=>send({card:null}); }
  else if(q.type==='capsuleLock'){ const m = modal(`<h2>${esc(p.name)}: lock someone in the Brig?</h2><p>Their token cannot act and is sent home at the end of the phase (−2 points for them).</p><div class="choices">${q.targets.map(t=>`<button class="ghost" data-t="${t}">${esc(s.players[t].name)}</button>`).join('')}<button class="ghost" data-t="none">Nobody</button></div>${okRow()}`, {closable:false}); pickConfirm(m,'t',t=>t==='none'?'Lock nobody':`Lock ${s.players[+t].name}`, t=>send({target: t==='none'?null:+t})); }
  else if(q.type==='tradeOffer'){
    const a = s.players[q.from], give = q.give, take = q.take;
    const list = (x, who) => { const parts = RES.filter(r=>x[r]).map(r=>`${FW.cube(r,18)}×${x[r]}`); if(x.R) parts.push(`${FW.tokenIcon('R',16)}×${x.R}`); if(x.P) parts.push(`${FW.tokenIcon('P',16)}×${x.P}`); return parts.join(' '); };
    const sel = new Set(); const nC = take.cards||0;
    const m = modal(`<h2>${esc(p.name)}: trade offer from ${esc(a.name)}</h2>${W}
      <div class="two"><div><h3>You get</h3><p>${list(give)||'nothing'}${give.cards&&give.cards.length?`<br>${give.cards.length} card(s):`:''}</p>${give.cards&&give.cards.length?`<div class="cards">${give.cards.map(id=>FW.eventCard(id,{cls:'sm'})).join('')}</div>`:''}</div>
      <div><h3>You give</h3><p>${list(take)||'nothing'}${nC?`<br>plus ${nC} card(s) of your choice:`:''}</p>${nC?`<div class="cards">${p.hand.map(id=>FW.eventCard(id,{cls:'pickable sm'})).join('')}</div>`:''}</div></div>
      <div class="choices"><button class="ghost" id="t-no">Decline</button><button class="primary" id="t-yes" ${nC?'disabled':''}>Accept trade</button></div>`, {closable:false, cls:'wide'});
    $$('.card.pickable',m).forEach(c=>c.onclick=()=>{ const id=+c.dataset.card; if(sel.has(id)) sel.delete(id); else if(sel.size<nC) sel.add(id); c.classList.toggle('sel', sel.has(id)); $('#t-yes',m).disabled = sel.size!==nC; });
    $('#t-no',m).onclick = () => send({accept:false});
    $('#t-yes',m).onclick = () => send({accept:true, cards:[...sel]});
  }
  else if(q.type==='walkRepair'){
    const Wk = s.walk || {walkers:[q.player]}; const partner = Wk.walkers.find(j=>j!==q.player); const pp = partner!=null ? s.players[partner] : null;
    const asks = (Wk.asks||[]); const cards = s.stacks.solar.filter(id=>!asks.some(a=>a.card===id));
    const asked = asks.length ? `<p class="fine">Waiting for ${pp?esc(pp.name):'your partner'}: ${asks.map(a=>esc(H.ev(a.card).title)).join(', ')}.</p>` : '';
    const m = modal(`<h2>${esc(p.name)}: spacewalk repairs</h2><p>Choose a broken solar card, then how much you will pay toward fixing it. Do all your repairs now; when you press ${cards.length?'Done':'Done'}, ${pp?`${esc(pp.name)} takes their cube and decides, in one go, whether to pay the rest of each card you asked about. If they refuse one, it stays broken and you get those cubes back.`:'the spacewalk ends.'} Paying it all yourself scores the full repair; a shared fix scores each of you half (rounded up).</p>${asked}
      ${W}${pp?wallet(pp):''}
      <div class="cards">${cards.map(id=>`<div class="fixpick pickwrap" data-card="${id}">${FW.eventCard(id,{cls:'sm pickable'})}<span>Needs ${needHTML(p,H.fixCost(p,H.ev(id).fix))}</span></div>`).join('')}</div>
      <div id="contrib"></div>
      <div class="choices"><button class="ghost" id="w-done">${pp&&asks.length?`Done, pass to ${esc(pp.name)}`:'Done repairing'}</button><button class="primary" id="pc-ok" disabled>Choose a card</button></div>`, {closable:false, cls:'wide'});
    let card = null;
    const draw = () => { const cost = H.fixCost(p, H.ev(card).fix);
      $('#contrib',m).innerHTML = `<h3>How much will you contribute to fixing ${esc(H.ev(card).title)}?</h3><div class="row">${RES.filter(r=>cost[r]).map(r=>stepper('g'+r, Math.min(cost[r],p.res[r]), 0, Math.min(cost[r],p.res[r]), `${FW.cube(r,18)} of ${cost[r]}`)).join('')}</div><p class="fine" id="restmsg"></p>`;
      wireSteppers(m);
      const upd = () => { const rest = RES.filter(r=>(cost[r]||0) - num(m,'g'+r) > 0).map(r=>`${(cost[r]||0)-num(m,'g'+r)} ${r}`).join(', ');
        $('#restmsg',m).textContent = rest ? (pp ? `${pp.name} will be asked for the rest (${rest}) when you are done.` : `You must pay it all: ${rest} still missing.`) : 'You pay it all and score the whole repair.';
        $('#pc-ok',m).disabled = !!rest && !pp; $('#pc-ok',m).textContent = rest ? `Pay my part, ask ${pp?pp.name:'partner'} later` : 'Pay and fix'; };
      $$('input',$('#contrib',m)).forEach(i=>i.oninput=upd); upd(); };
    $$('[data-card]',m).forEach(el=>el.onclick=()=>{ card = +el.dataset.card; $$('[data-card] .card',m).forEach(c=>c.classList.toggle('sel', c.closest('[data-card]')===el)); draw(); });
    $('#w-done',m).onclick = () => send({done:true});
    $('#pc-ok',m).onclick = () => { if(card==null) return; const give={}; RES.forEach(r=>{ const v=num(m,'g'+r); if(v) give[r]=v; }); send({card, give}); };
  }
  else if(q.type==='walkContribute' && !q.asks){   // games started before the one-hand-off spacewalk
    const a = s.players[q.from], e = H.ev(q.card);
    const paid = RES.filter(r=>q.give[r]).map(r=>`${q.give[r]} ${r}`).join(', ');
    const m = modal(`<h2>${esc(p.name)}: chip in to fix ${esc(e.title)}?</h2><p>${esc(a.name)} pays ${paid||'nothing'}. The rest is up to you: if you pay, you both score half the repair (rounded up); if you refuse, it stays broken and ${esc(a.name)} keeps their cubes.</p>
      ${W}<div class="row">${FW.eventCard(q.card,{cls:'sm'})}<div><h3>You would pay</h3>${needHTML(p,q.rest)}</div></div>
      <div class="choices"><button class="ghost" id="c-no">Refuse</button><button class="primary" id="c-yes" ${H.hasCubes(p,q.rest)?'':'disabled'}>Pay the rest</button></div>`, {closable:false, cls:'wide'});
    $('#c-no',m).onclick = () => send({accept:false});
    $('#c-yes',m).onclick = () => send({accept:true});
  }
  else if(q.type==='walkPartner'){
    // Shawna (Dec 16): the partner's ONE window: their cube, chip in on what the lead asked, and fix anything the lead left
    const a = s.players[q.from]; const open = s.stacks.solar.filter(id=>!q.asks.some(x=>x.card===id));
    const st = {cube:null, yes:new Set(q.asks.map(x=>x.card)), fix:new Set()};
    const m = modal(`<h2>${esc(p.name)}: your side of the spacewalk</h2><p>You’re out with ${esc(a.name)}. Take your cube${q.asks.length?`, then decide whether to pay the rest of what ${esc(a.name)} asked you about (a shared fix scores you both half, rounded up; any you skip stays broken and ${esc(a.name)} gets those cubes back)`:''}${open.length?`${q.asks.length?'. You can also':', then you can'} fix any solar damage ${esc(a.name)} left, paying it all yourself`:''}.</p>
      <div id="sw-wallet"></div><h3>Your cube</h3>${cubePicker('swc')}
      ${q.asks.length?`<h3>${esc(a.name)} asks you to chip in</h3><div class="asks">${q.asks.map(x=>`<label class="askrow"><input type="checkbox" data-ask="${x.card}" checked>${FW.eventCard(x.card,{cls:'sm'})}<span><small>${esc(a.name)} paid</small> ${Object.values(x.give).some(v=>v)?FW.costHTML(x.give,16):'<small>nothing</small>'}<br><small>You pay</small> <span class="need" data-need="${x.card}"></span></span></label>`).join('')}</div>`:''}
      ${open.length?`<h3>Left broken: fix it yourself?</h3><div class="asks">${open.map(id=>`<label class="askrow"><input type="checkbox" data-fix="${id}">${FW.eventCard(id,{cls:'sm'})}<span><small>You pay it all</small> <span class="need" data-need="${id}"></span></span></label>`).join('')}</div>`:''}
      ${!q.asks.length&&!open.length?'<p class="fine">No solar damage to fix.</p>':''}
      <p class="fine" id="sw-msg"></p><div class="choices"><button class="primary" id="pc-ok" disabled>Pick your cube</button></div>`, {closable:false, cls:'wide'});
    const res = () => { const r = Object.assign({}, p.res); if(st.cube) r[st.cube]++; return r; };
    const draw = () => { const r = res(), pr = Object.assign({}, p, {res:r}); const need = {};
      q.asks.forEach(x=>{ if(st.yes.has(x.card)) RES.forEach(k=>need[k]=(need[k]||0)+(x.rest[k]||0)); const el = $(`[data-need="${x.card}"]`,m); if(el) el.innerHTML = needHTML(pr, x.rest); });
      open.forEach(id=>{ const c = H.fixCost(p, H.ev(id).fix); if(st.fix.has(id)) RES.forEach(k=>need[k]=(need[k]||0)+(c[k]||0)); const el = $(`[data-need="${id}"]`,m); if(el) el.innerHTML = needHTML(pr, c); });
      $('#sw-wallet',m).innerHTML = wallet(pr, `${esc(p.name)} will have`);
      const ok = !!st.cube && H.hasCubes(pr, need);
      $('#sw-msg',m).textContent = st.cube && !ok ? 'You don’t have enough cubes for everything ticked.' : '';
      const nY = st.yes.size, nF = st.fix.size, b = $('#pc-ok',m); b.disabled = !ok;
      b.textContent = !st.cube ? 'Pick your cube' : `Take ${st.cube}${nY?`, chip in on ${nY}`:''}${nF?`, fix ${nF}`:''}${!nY&&!nF?', fix nothing':''}`; };
    $$('[data-name=swc] .cp',m).forEach(b=>b.onclick=()=>{ st.cube = b.dataset.cube; $$('[data-name=swc] .cp',m).forEach(x=>x.classList.toggle('on',x===b)); draw(); });
    $$('[data-ask]',m).forEach(c=>c.onchange=()=>{ c.checked ? st.yes.add(+c.dataset.ask) : st.yes.delete(+c.dataset.ask); draw(); });
    $$('[data-fix]',m).forEach(c=>c.onchange=()=>{ c.checked ? st.fix.add(+c.dataset.fix) : st.fix.delete(+c.dataset.fix); draw(); });
    $('#pc-ok',m).onclick = () => { if(st.cube) send({cube:st.cube, cards:[...st.yes], fixes:[...st.fix]}); };
    draw();
  }
  else if(q.type==='walkContribute'){
    const a = s.players[q.from];
    const m = modal(`<h2>${esc(p.name)}: chip in on the spacewalk repairs?</h2><p>${esc(a.name)} asks you to help fix ${q.asks.length===1?'this card':'these cards'}. Tick the ones you will pay the rest of: each one you pay is fixed and you both score half the repair (rounded up). Any you leave stay broken and ${esc(a.name)} gets those cubes back.</p>
      ${W}<div class="asks">${q.asks.map(x=>`<label class="askrow"><input type="checkbox" data-ask="${x.card}" ${H.hasCubes(p,x.rest)?'checked':'disabled'}>${FW.eventCard(x.card,{cls:'sm'})}<span><small>${esc(a.name)} paid</small> ${Object.values(x.give).some(v=>v)?FW.costHTML(x.give,16):'<small>nothing</small>'}<br><small>You pay</small> ${needHTML(p,x.rest)}</span></label>`).join('')}</div>
      <p class="fine" id="askmsg"></p>
      <div class="choices"><button class="ghost" id="c-no">Pay none</button><button class="primary" id="c-yes">Confirm</button></div>`, {closable:false, cls:'wide'});
    const sel = () => $$('[data-ask]',m).filter(c=>c.checked).map(c=>+c.dataset.ask);
    const upd = () => { const ids = sel(); const need = {}; q.asks.filter(x=>ids.includes(x.card)).forEach(x=>RES.forEach(r=>need[r]=(need[r]||0)+(x.rest[r]||0)));
      const ok = H.hasCubes(p, need); $('#c-yes',m).disabled = !ok; $('#c-yes',m).textContent = ids.length ? `Pay for ${ids.length} and fix` : 'Confirm: pay none';
      $('#askmsg',m).textContent = ok ? '' : 'You don’t have enough cubes for all of those together.'; };
    $$('[data-ask]',m).forEach(c=>c.onchange=upd); upd();
    $('#c-no',m).onclick = () => send({cards:[]});
    $('#c-yes',m).onclick = () => send({cards:sel()});
  }
}

// ---------- action spaces with choices ----------
function chooseSpace(sp){
  const s = app.s, i = actor(), p = s.players[i], tok = app.token;
  const go = params => { closeModal(); act({type:'place', player:i, token:tok, space:sp, params:params||{}}); };
  const W = wallet(p);
  const simple = {lab:1, med:1, kitchen:1, camera:1, cabin2:1, cabin4:1, supply:1, capsule:1, lobby:1, food:1, robot:1, draw1:1, launch:1};
  if(sp.startsWith('res_') && s.upgrades.includes('supplychain') && !s.rules.C3){
    const t1 = sp.slice(4);
    const m = modal(`<h2>Load ${t1}</h2><p>Streamlined Supply Chains: you may also load a second element.</p><div class="choices">${RES.filter(r=>r!==t1).map(r=>`<button class="ghost" data-sec="${r}">${FW.cube(r,20)} + ${r}</button>`).join('')}<button class="ghost" data-sec="none">Only ${t1}</button></div>${okRow()}`);
    pickConfirm(m,'sec',v=>v==='none'?`Load ${t1}`:`Load ${t1} and ${v}`, v=>go(v==='none'?{}:{second:v})); return;
  }
  if(simple[sp] || sp.startsWith('res_')) return go({});
  if(sp.startsWith('hole')){ const n=+sp.slice(4); const c=H.fixCost(p,FW.HOLES[n].cost);
    const m = modal(`<h2>Patch hole ${n}</h2><p>Seal the breach (−${FW.HOLES[n].loss} O₂ every round) and score a repair.</p>${W}<p>Costs ${needHTML(p,c)}</p><div class="choices"><button class="primary" id="ok" ${H.hasCubes(p,c)?'':'disabled'}>Pay and patch</button></div>`);
    $('#ok',m).onclick = () => go({}); return; }
  if(sp==='load'){
    const sel = new Set(); const room = H.capacity(s) - H.rocketLoad(s);
    const m = modal(`<h2>Load</h2><p>Choose which face-up orders go on the rocket. Room for ${room} more cube${room===1?'':'s'}; cards you don’t choose stay in the Orders pile.</p>
      <div class="cards">${s.orders.map(id=>FW.eventCard(id,{cls:'pickable sm'})).join('')}</div><p class="fine" id="lmsg">0 cubes chosen.</p><div class="choices"><button class="primary" id="ok" disabled>Load</button></div>`, {cls:'wide'});
    const upd = () => { const n = [...sel].reduce((a,id)=>a+H.sumVals(H.ev(id).value),0); $('#lmsg',m).textContent = `${n} cube${n===1?'':'s'} chosen of ${room} room.`; $('#lmsg',m).classList.toggle('warn', n>room); $('#ok',m).disabled = !sel.size || n>room; };
    $$('.card',m).forEach(c=>c.onclick=()=>{ const id=+c.dataset.card; sel.has(id)?sel.delete(id):sel.add(id); c.classList.toggle('sel'); upd(); });
    $('#ok',m).onclick = () => go({cards:[...sel]}); return;
  }
  if(sp==='comm'){
    const sel = new Set();
    const m = modal(`<h2>Comm Link</h2><p>Send cards to Ground Control as orders (face up in the Orders pile). Each card ships the cubes on its strip once loaded. You can also send Research and Publicity to the Lobby tray.</p>${W}
      <div class="cards">${p.hand.map(id=>FW.eventCard(id,{cls:'pickable sm'})).join('')}</div>
      <div class="row">${stepper('R',0,0,p.R,'Research')}${stepper('P',0,0,p.P,'Publicity')}</div><div class="choices"><button class="primary" id="ok">Send</button></div>`, {cls:'wide'});
    wireSteppers(m); $$('.card',m).forEach(c=>c.onclick=()=>{ const id=+c.dataset.card; sel.has(id)?sel.delete(id):sel.add(id); c.classList.toggle('sel'); });
    $('#ok',m).onclick = () => go({cards:[...sel], R:num(m,'R'), P:num(m,'P')});
    return;
  }
  if(sp==='library'){
    if(p.character==='liaison'){ const m = modal(`<h2>Library</h2><p>Each paper costs 2 tokens; as Scientific Liaison any mix works.</p>${W}${stepper('R',0,0,p.R,'Research')}${stepper('P',0,0,p.P,'Publicity')}<div class="choices"><button class="primary" id="ok">Publish</button></div>`); wireSteppers(m); $('#ok',m).onclick=()=>{ const R=num(m,'R'),P=num(m,'P'); go({pairs:Math.floor((R+P)/2), R:R-(R+P)%2, P}); }; return; }
    const mx = Math.min(p.R,p.P);
    const m = modal(`<h2>Library</h2><p>Trade Research + Publicity pairs for published papers.</p>${W}${stepper('n',mx,0,mx,'Papers')}<div class="choices"><button class="primary" id="ok">Publish</button></div>`); wireSteppers(m); $('#ok',m).onclick=()=>go({pairs:num(m,'n')}); return;
  }
  if(sp==='o2' || sp==='h2o'){
    const T = sp==='o2' ? 'O₂' : 'H₂O', per = sp==='o2' ? {O:2} : {H:2, O:1};
    const stack = s.stacks[sp];
    const m = modal(`<h2>${FW.SPACE_INFO[sp].name}</h2><p>You can do either or both of these, then press Confirm.</p>${W}
      <h3>1 · Fix broken parts ${stack.length?`<small>(${stack.length} draining ${T} every round)</small>`:''}</h3>
      ${stack.length?`<p class="fine">Tick a card to fix it: you pay the cubes shown, the card is thrown away, its drain stops, and you score 1 repair. Fix as many as you can pay for.</p>
      <div class="cards regfix">${stack.map(id=>{ const e=H.ev(id), c=H.fixCost(p,e.fix); const ok=H.hasCubes(p,c); return `<label class="fixpick ${ok?'':'cant'}">${FW.eventCard(id,{cls:'sm'})}<span class="fxl"><input type="checkbox" value="${id}" ${ok?'':'disabled'}> <b>Fix it</b> (stops −${e.loss} ${T})</span><span>Pay ${needHTML(p,c)}</span></label>`; }).join('')}</div>`:'<p class="fine">Nothing is broken here right now.</p>'}
      <h3>2 · Top up ${T}</h3><p class="fine">Each time: pay ${FW.costHTML(per,14)} and ${T} goes up 3.</p>
      ${stepper('conv',0,0,6,'Times')}
      <p class="regsum" id="regsum"></p><div class="choices"><button class="primary" id="ok">Confirm</button></div>`, {cls:'wide'});
    wireSteppers(m);
    const sum = () => { const ids = $$('input[type=checkbox]:checked',m).map(c=>+c.value), n = num(m,'conv'); const pay = {};
      ids.forEach(id=>{ const c = H.fixCost(p,H.ev(id).fix); RES.forEach(r=>pay[r]=(pay[r]||0)+(c[r]||0)); });
      RES.forEach(r=>pay[r]=(pay[r]||0)+(per[r]||0)*n);
      const ok = H.hasCubes(p, pay), any = ids.length || n;
      $('#regsum',m).innerHTML = any ? `You pay ${FW.costHTML(pay,14)}: ${ids.length?`fix ${ids.length} card${ids.length>1?'s':''} (+${ids.length} repair${ids.length>1?'s':''})`:''}${ids.length&&n?', and ':''}${n?`${T} +${3*n}`:''}.${ok?'':' <b class="bad">Not enough cubes for all of that.</b>'}` : 'Nothing chosen yet.';
      $('#ok',m).disabled = !ok; };
    $$('input',m).forEach(x=>x.addEventListener('input',sum)); $$('input[type=checkbox]',m).forEach(x=>x.addEventListener('change',sum)); m.addEventListener('click',()=>setTimeout(sum,0)); sum();
    $('#ok',m).onclick=()=>go({fixes:$$('input[type=checkbox]:checked',m).map(c=>+c.value), convert:num(m,'conv')}); return;
  }
  if(sp==='reactor'){
    // any number of trades, each for any element (Shawna, Dec 16: trade for several different cubes in one visit)
    const rate = (s.upgrades.includes('reactor')||p.character==='chemist')?2:3;
    const m = modal(`<h2>Nuclear Reactor</h2><p>Every ${rate} cubes you give become 1 cube of your choice. Trade as many times as you like: set what you give, then what you get.</p>${W}
      <h3>Give</h3><div class="row">${RES.map(r=>stepper('g'+r,0,0,p.res[r],FW.cube(r,20))).join('')}</div>
      <h3>Get</h3><div class="row">${RES.map(r=>stepper('t'+r,0,0,20,FW.cube(r,20))).join('')}</div>
      <p class="fine" id="rmsg"></p><div class="choices"><button class="primary" id="pc-ok" disabled>Trade</button></div>`, {cls:'wide'});
    wireSteppers(m);
    const upd = () => { const gv = RES.reduce((a,r)=>a+num(m,'g'+r),0), gt = RES.reduce((a,r)=>a+num(m,'t'+r),0);
      const ok = gt>0 && gv===gt*rate; $('#pc-ok',m).disabled = !ok;
      $('#pc-ok',m).textContent = ok ? `Trade ${gv} cubes for ${gt}` : 'Trade';
      $('#rmsg',m).textContent = ok ? '' : gt ? `To get ${gt} cube${gt>1?'s':''}, give exactly ${gt*rate} (you set ${gv}).` : `Give a multiple of ${rate} cubes, then choose what you get.`; };
    $$('input',m).forEach(x=>x.addEventListener('input',upd)); m.addEventListener('click',()=>setTimeout(upd,0)); upd();
    $('#pc-ok',m).onclick = () => { const pool=[], gets=[]; RES.forEach(r=>{ for(let k=0;k<num(m,'g'+r);k++) pool.push(r); for(let k=0;k<num(m,'t'+r);k++) gets.push(r); });
      if(!gets.length || pool.length!==gets.length*rate) return;
      const trades = gets.map(c=>{ const g={}; pool.splice(0,rate).forEach(r=>g[r]=(g[r]||0)+1); return {give:g, get:c}; }); go({trades}); };
    return;
  }
  if(sp==='control'){
    const handAct = p.hand.slice();   // rulebook: activate any event card from your hand (it takes effect now)
    const m = modal(`<h2>Control Panel</h2><p>Build one upgrade, or activate one card from your hand.</p>${W}
      <div class="cards">${s.upgradeRow.map((id,k)=>`<div class="pickwrap" data-pick="b${k}">${FW.upgradeCard(id,s,p,{cls:'sm pickable'})}</div>`).join('')}</div>
      ${p.character==='engineer'?`<p>Engineer discount: skip one cube of ${cubePicker('omit')}</p>`:''}
      ${handAct.length?`<h3>Activate a card from your hand</h3><p class="fine">A hand card gives you its bonus. Any other event card takes effect right now, exactly as if it had been revealed.</p><div class="cards">${handAct.map(id=>`<div class="pickwrap" data-pick="a${id}">${FW.eventCard(id,{cls:'sm pickable'})}</div>`).join('')}</div>`:''}${okRow()}`, {cls:'wide'});
    let omit = null; $$('[data-name=omit] .cp',m).forEach(b=>b.onclick=()=>{ omit=b.dataset.cube; $$('[data-name=omit] .cp',m).forEach(x=>x.classList.toggle('on',x===b)); });
    pickConfirm(m,'pick',v=>v[0]==='b'?`Build ${H.upg(s.upgradeRow[+v.slice(1)]).name}`:`Activate ${H.ev(+v.slice(1)).title}`, v=>{
      if(v[0]==='b') return go({build:+v.slice(1), omit});
      const id=+v.slice(1);
      if(H.ev(id).hand==='flu'){ const others=s.players.map((q,j)=>j).filter(j=>j!==i && H.tokensOwned(s,s.players[j])>0); const m2 = modal(`<h2>Who catches the space flu?</h2><div class="choices">${others.map(j=>`<button class="ghost" data-t="${j}">${esc(s.players[j].name)}</button>`).join('')}</div>${okRow()}`); pickConfirm(m2,'t',t=>`Give it to ${s.players[+t].name}`, t=>go({activate:id, target:+t})); }
      else go({activate:id}); });
    $$('.pickwrap .card',m).forEach(c=>c.addEventListener('click',()=>{ $$('.pickwrap .card',m).forEach(x=>x.classList.toggle('sel', x===c)); }));
    return;
  }
  if(sp==='rec'){
    const others = s.players.map((q,j)=>j).filter(j=>j!==i && H.tokensOwned(s,s.players[j])>0);
    const m = modal(`<h2>Rec Room</h2><p>Offer a trade to one player: resources, Research, Publicity and cards. They see your offer and accept or decline.</p>${W}
      <div class="choices">${others.map(j=>`<button class="ghost" data-w="${j}">${esc(s.players[j].name)}</button>`).join('')}</div><div id="tr"></div>`, {cls:'wide'});
    $$('[data-w]',m).forEach(b=>b.onclick=()=>{ const j=+b.dataset.w, q=s.players[j]; $$('[data-w]',m).forEach(x=>x.classList.toggle('on',x===b));
      const gsel = new Set();
      $('#tr',m).innerHTML = `${wallet(q)}<div class="two"><div><h3>You give</h3>${RES.map(r=>stepper('g'+r,0,0,p.res[r],FW.cube(r,18))).join('')}${stepper('gR',0,0,p.R,'Research')}${stepper('gP',0,0,p.P,'Publicity')}
          ${p.hand.length?`<p>Cards from your hand:</p><div class="cards">${p.hand.map(id=>FW.eventCard(id,{cls:'pickable xs'})).join('')}</div>`:''}</div>
        <div><h3>You ask ${esc(q.name)} for</h3>${RES.map(r=>stepper('t'+r,0,0,q.res[r],FW.cube(r,18))).join('')}${stepper('tR',0,0,q.R,'Research')}${stepper('tP',0,0,q.P,'Publicity')}${stepper('tC',0,0,q.hand.length,'Cards (they choose)')}</div></div>
        <div class="choices"><button class="primary" id="ok">Send offer to ${esc(q.name)}</button></div>`;
      wireSteppers(m);
      $$('#tr .card',m).forEach(c=>c.onclick=()=>{ const id=+c.dataset.card; gsel.has(id)?gsel.delete(id):gsel.add(id); c.classList.toggle('sel'); });
      $('#ok',m).onclick=()=>{ const give={R:num(m,'gR'),P:num(m,'gP'),cards:[...gsel]}, take={R:num(m,'tR'),P:num(m,'tP'),cards:num(m,'tC')}; RES.forEach(r=>{give[r]=num(m,'g'+r); take[r]=num(m,'t'+r);}); go({with:j, give, take}); }; });
    return;
  }
  if(sp==='airlock'){
    const partners = FW.airlockPartners(s,i);
    const m = modal(`<h2>Airlock</h2><p>Bring a partner in (their free astronaut joins you). Next round either of you may spacewalk together.</p><div class="choices">${partners.map(j=>`<button class="ghost" data-pt="${j}">${esc(s.players[j].name)}</button>`).join('')}${p.character==='pilot'?'<button class="ghost" data-pt="alone">Go alone (Pilot)</button>':''}</div>${okRow()}`);
    pickConfirm(m,'pt',v=>v==='alone'?'Go alone':`Bring ${s.players[+v].name}`, v=>go({partner: v==='alone'?null:+v})); return;
  }
  toast('That space has no action yet.');
}
function spacewalkModal(i){
  const s = app.s, p = s.players[i]; const now = `${s.phase}.${s.round}`;
  const walkers = [...new Set(s.airlock.filter(a=>a.since!==now).map(a=>a.player))];
  if(!(s.walkV>=2)){   // games still on the old flow
    const m = modal(`<h2>Spacewalk</h2><p>Everyone waiting in the airlock goes out: ${walkers.map(j=>esc(s.players[j].name)).join(' and ')}. First each takes 1 Research, 1 Publicity and a cube. Then you fix solar arrays.</p>${walkers.map(j=>wallet(s.players[j])).join('')}<p>Your cube:</p>${cubePicker('cube')}${okRow('Choose a cube')}`, {cls:'wide'});
    pickConfirm(m,'cube',c=>`Go out and take 1 ${c}`, c=>{ closeModal(); act({type:'place', player:i, token:'air', space:'spacewalk', params:{cube:c}}); });
    return;
  }
  // ONE window (Shawna, Dec 16): take your cube and settle every repair here; your partner answers once afterwards
  const partner = walkers.find(j=>j!==i); const pp = partner!=null ? s.players[partner] : null;
  const share = walkers.length ? Math.floor(s.accrue.walk/walkers.length) : 0;
  const cards = s.stacks.solar; const st = {cube:null, mode:{}, give:{}};
  const m = modal(`<h2>${esc(p.name)}: spacewalk</h2>
    <ol class="swsteps"><li><b>You go outside${pp?` with ${esc(pp.name)}`:''}.</b> Each of you gets a reward: 1 Research, 1 Publicity and 1 free cube of your choice${share?`, plus ${share} H from the Wind Turbine`:''}. It also counts as a spacewalk for your score.</li>
      <li><b>Pick your free cube</b> below.</li>
      <li><b>Fix broken solar panels (optional).</b> ${cards.length?`Each card below drains Power every round. Fixing one stops the drain and scores a repair. For each card choose: leave it, fix it and pay it all yourself, or ${pp?`pay part and ask ${esc(pp.name)} to pay the rest (you both score half)`:'leave it'}.`:'Nothing is broken right now, so there is nothing to fix.'}</li>
      ${pp?`<li><b>Then ${esc(pp.name)} takes their turn outside:</b> they pick their cube and say yes or no to what you asked${s.walkV>=3?', and can fix anything you left':''}.</li>`:''}</ol>
    <div id="sw-wallet"></div><h3>Step 2 · Your free cube</h3>${cubePicker('swc')}
    ${cards.length?`<h3>Step 3 · Broken solar panels</h3><div class="swcards">${cards.map(id=>`<div class="swrow" data-card="${id}">${FW.eventCard(id,{cls:'sm'})}<div class="swctl"><div class="seg">${['leave','all'].concat(pp?['ask']:[]).map(md=>`<button type="button" data-md="${md}">${md==='leave'?(pp&&s.walkV>=3?'Leave it (or for '+esc(pp.name)+')':'Leave it broken'):md==='all'?'Fix it: I pay it all':'Split it: ask '+esc(pp.name)+' for the rest'}</button>`).join('')}</div><div class="swneed"></div><div class="swgive"></div></div></div>`).join('')}</div>`:'<p class="fine">No solar damage right now.</p>'}
    <p class="fine" id="sw-msg"></p><div class="choices"><button class="primary" id="pc-ok" disabled>Pick your cube</button></div>`, {cls:'wide'});
  const res = () => { const r = Object.assign({}, p.res); if(st.cube) r[st.cube]++; r.H += share; return r; };
  const draw = () => { const r = res(); const used = {}; let ok = !!st.cube;
    $('#sw-wallet',m).innerHTML = wallet(Object.assign({}, p, {res:r, R:p.R+1, P:p.P+1}), `${esc(p.name)} will have`);
    $$('.swrow',m).forEach(row=>{ const id = +row.dataset.card, cost = H.fixCost(p, H.ev(id).fix), md = st.mode[id]||'leave';
      $$('[data-md]',row).forEach(b=>b.classList.toggle('on', b.dataset.md===md));
      $('.swneed',row).innerHTML = `Needs ${needHTML(Object.assign({},p,{res:r}), cost)}`;
      const g = st.give[id] = md==='all' ? Object.assign({}, cost) : md==='ask' ? (st.give[id]||{}) : {};
      $('.swgive',row).innerHTML = md==='ask' ? `<small>You pay:</small> ${RES.filter(x=>cost[x]).map(x=>stepper(`g${id}${x}`, Math.min(g[x]||0,cost[x]), 0, cost[x], FW.cube(x,16))).join('')}` : '';
      RES.forEach(x=>used[x]=(used[x]||0)+(g[x]||0)); });
    wireSteppers(m); $$('.swgive input',m).forEach(inp=>inp.oninput=()=>{ const row = inp.closest('.swrow'), id = +row.dataset.card; RES.forEach(x=>{ const e = $(`[name="g${id}${x}"]`,row); if(e) st.give[id][x] = +e.value||0; }); draw(); });
    const short = RES.filter(x=>(used[x]||0) > (r[x]||0));
    if(short.length) ok = false;
    $('#sw-msg',m).textContent = !st.cube ? '' : short.length ? `Not enough cubes: ${short.map(x=>`${used[x]} ${x} needed, you’ll have ${r[x]}`).join('; ')}.` : '';
    const nAll = Object.values(st.mode).filter(x=>x==='all').length, nAsk = Object.values(st.mode).filter(x=>x==='ask').length;
    const b = $('#pc-ok',m); b.disabled = !ok;
    b.textContent = !st.cube ? 'Step 2: pick your free cube first' : `Go out: take ${st.cube}${nAll?`, fix ${nAll}`:''}${nAsk?`, ask ${pp.name} about ${nAsk}`:''}${!nAll&&!nAsk&&cards.length?', fix nothing':''}`; };
  $$('[data-name=swc] .cp',m).forEach(b=>b.onclick=()=>{ st.cube = b.dataset.cube; $$('[data-name=swc] .cp',m).forEach(x=>x.classList.toggle('on',x===b)); draw(); });
  $$('.swrow [data-md]',m).forEach(b=>b.onclick=()=>{ const id = +b.closest('.swrow').dataset.card; st.mode[id] = b.dataset.md; if(b.dataset.md==='ask') st.give[id] = {}; draw(); });
  $('#pc-ok',m).onclick = () => { if(!st.cube) return;
    const repairs = cards.filter(id=>(st.mode[id]||'leave')!=='leave').map(id=>({card:id, give:st.give[id]||{}}));
    closeModal(); act({type:'place', player:i, token:'air', space:'spacewalk', params:{cube:st.cube, repairs}}); };
  draw();
}
function exitModal(i){
  const s = app.s; const opts = ['lab','med','kitchen','camera','cabin2','cabin4','capsule'].filter(sp=>!s.flags.closed[sp] && H.occupants(s,sp).length < H.slotsFor(s,sp) && !(sp==='capsule' && s.rules.C2));
  const m = modal(`<h2>Leave the airlock</h2><p>Use this token somewhere else instead.</p><div class="choices">${opts.map(sp=>`<button class="ghost" data-sp="${sp}">${FW.SPACE_INFO[sp].name}</button>`).join('')}</div>${okRow()}`);
  pickConfirm(m,'sp',v=>`Go to ${FW.SPACE_INFO[v].name}`, v=>{ closeModal(); act({type:'place', player:i, token:'air', space:'exit', params:{space:v, params:{}}}); });
}

// ---------- game record export ----------
function gameRecord(){
  const s = app.s, r = app.record; if(!r) return null;
  const out = {format:r.format, v:r.v, build:r.build, started:r.started, exported:new Date().toISOString(), durationMin:Math.round((Date.now()-r.t0)/60000),
    opts:r.opts, undos:r.undos, moves:r.moves,
    summary:{phase:s.phase, round:s.round, over:s.over?{kind:s.over.kind, text:s.over.text, scores:s.over.scores}:null,
      tracks:s.tracks, funding:s.funding, upgrades:s.upgrades, players:s.players.map(p=>({name:p.name, color:p.color, role:p.role, character:p.character||null, health:p.health, dead:p.dead, sentHome:p.sentHome}))}};
  return JSON.stringify(out);
}
function showRecord(){
  const txt = gameRecord();
  if(!txt){ modal(`<h2>No game record</h2><p>This game was started before recording was added, or was loaded from a save code. Games started from now on are recorded.</p>`); return; }
  const m = modal(`<h2>Game record</h2><p>Every move of this game, so it can be replayed and analyzed. Copy it and paste it into your Farewell project chat.</p>
    <textarea readonly rows="7" id="rec-text">${esc(txt)}</textarea>
    <div class="choices"><button class="primary" id="rec-copy">Copy game record</button><span class="fine" id="rec-msg">${(txt.length/1024).toFixed(0)} KB • ${app.record.moves.length} moves</span></div>`, {cls:'wide'});
  $('#rec-copy',m).onclick = () => { const ta = $('#rec-text',m); ta.focus(); ta.select();
    const ok = () => { $('#rec-msg',m).textContent = 'Copied. Paste it into the project chat.'; };
    try{ navigator.clipboard.writeText(txt).then(ok, ()=>{ try{ document.execCommand('copy'); ok(); }catch(e){ $('#rec-msg',m).textContent = 'Select the text above and copy it.'; } }); }
    catch(e){ try{ document.execCommand('copy'); ok(); }catch(e2){ $('#rec-msg',m).textContent = 'Select the text above and copy it.'; } } };
}
FW.gameRecord = gameRecord;

// ---------- reveal, end, rules, help, menu ----------
// Submitted event cards land face down on the station, then all flip together once collected.
const PILE = FW.BOARD8 ? {x:800, y:419} : {x:700, y:395};          // centre of the station (on the truss), board coordinates
function pileCard(i, n, cls, extra=''){
  const off = (i-(n-1)/2)*26, rot = (i-(n-1)/2)*5;
  return `<div class="scard ${cls}" style="left:${PILE.x-55+off}px;top:${PILE.y-77}px;--r:${rot}deg${extra}">${FW.cardBack()}</div>`;
}
function submitPile(s){
  if(s.step!=='events') { app.pileSeen = null; return ''; }
  const subs = Object.keys(s.submissions).filter(k=>s.submissions[k]);
  const key = `${s.phase}.${s.round}`;
  if(!app.pileSeen || app.pileSeen.key!==key) app.pileSeen = {key, n:0};
  const seen = app.pileSeen.n; app.pileSeen.n = subs.length;
  const waiting = FW.prompt(s).players ? FW.prompt(s).players.length : 0;
  const cards = subs.map((k,i)=>pileCard(i, Math.max(subs.length,1), i>=seen && !reduceMotion() ? 'fly' : '', `;--pc:${colorHex(s.players[+k])}`)).join('');
  if(!subs.length) return '';
  return `<div class="subpile"><div class="pilehalo" style="left:${PILE.x-130}px;top:${PILE.y-118}px"></div>${cards}
    <div class="pilecap" style="left:${PILE.x-210}px;top:${PILE.y+92}px">${subs.length} event card${subs.length>1?'s':''} face down${waiting?` · waiting for ${waiting} more`:''}</div></div>`;
}
function reduceMotion(){ return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
function revealOnBoard(s){
  const host = $('#boardsizer'); if(!host){ return showReveal(s); }
  const old = $('#evlayer'); if(old) old.remove();
  const shown = s.revealed.slice();
  const subs = Object.values(s.submissions).filter(x=>x).length;
  const P = subs + 1, n = shown.length;            // pool = submissions + 1 from the deck
  const W = 240, Hh = 336, gap = 18;
  const rowX = i => PILE.x - (n*W + (n-1)*gap)/2 + i*(W+gap);
  const lay = document.createElement('div'); lay.id = 'evlayer';
  // pool cards: first n become the revealed events, the rest go to the discard face down
  const cards = [];
  for(let i=0;i<P;i++){
    const face = i<n ? `<div class="face front">${FW.eventCard(shown[i])}</div>` : '';
    cards.push(`<div class="rcard" data-i="${i}"><div class="flip"><div class="face backf">${FW.cardBack()}</div>${face}</div></div>`);
  }
  lay.innerHTML = `<div class="evstage"><div class="evdim"></div>
    <div class="evtitle"><b>Events this round</b><span id="evcap">${subs} card${subs===1?'':'s'} collected, plus 1 from the deck${s.rules.C9?' (always revealed)':''}</span></div>
    ${cards.join('')}
    <div class="evdeck" style="left:${PILE.x+480}px;top:${PILE.y-77}px">${FW.cardBack()}<small>Event deck</small></div>
    <div class="evdisc" style="left:70px;top:${PILE.y-77}px"><small>Discard</small></div>
    <div class="evbtns"><button class="ghost" id="ev-skip">Skip</button><button class="primary" id="ev-go" hidden>Continue</button></div></div>`;
  host.appendChild(lay); syncLayer();
  const els = [...lay.querySelectorAll('.rcard')];
  const place = (el, x, y, r=0, sc=1) => { el.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${sc})`; };
  const S = 110/W; const mid = (el, cx, cy, r=0) => place(el, cx-W/2, cy-Hh/2, r, S);   // small card centred on a point
  const DECK = PILE.x+535, DISC = 125;
  // start: submissions in the pile on the station, deck card on the deck
  els.forEach((el,i)=>{ const off=(i-(subs-1)/2)*26; if(i<subs) mid(el, PILE.x+off, PILE.y, (i-(subs-1)/2)*5); else mid(el, DECK, PILE.y); });
  const T = [];
  const at = (ms, f) => T.push(setTimeout(f, ms));
  // Shawna (Dec 19): the board keeps its before-the-events look until the cards are face up; then each card
  // resolves in turn, small in a row at the top, and the board shows its effect (track grows and ticks, like upkeep)
  const fx = s.evfx && s.evfx.key===`${s.phase}.${s.round}` && s.evfx.steps.length===n ? s.evfx : null;
  const RS = .45, rx = i => PILE.x + (i-(n-1)/2)*(W*RS+14);
  const toRow = () => { lay.classList.add('res'); els.forEach((el,i)=>{ if(i<n){ place(el, rx(i)-W/2, 112-Hh/2, 0, RS); el.classList.add('up'); } else { mid(el, DISC, PILE.y); el.classList.add('gone'); } }); };
  const done = () => {
    T.forEach(clearTimeout); T.length = 0; lay.classList.add('done');
    if(app.ev) app.ev.i = n-1;
    if(fx){ render(); els.forEach(el=>{ el.classList.add('noanim'); el.classList.remove('now','past'); }); toRow(); }
    else els.forEach((el,i)=>{ el.classList.add('noanim'); if(i<n){ place(el, rowX(i), 250); el.classList.add('up'); } else { mid(el, DISC, PILE.y); el.classList.add('gone'); } });
    $('#evcap').textContent = `${n} event${n>1?'s':''} hit the station${P>n?`; ${P-n} card${P-n>1?'s':''} discarded unseen`:''}. ${fx?'Every effect is now on the board. ':''}Hover a card to read it.`;
    $('#ev-skip').hidden = true; const go = $('#ev-go'); go.hidden = false; go.focus();
  };
  const step = k => {
    if(k>=n) return done();
    const st = fx.steps[k], prev = k ? fx.steps[k-1].snap : fx.pre, e = H.ev(st.id);
    els.forEach((el,i)=>{ if(i<n){ el.classList.toggle('now', i===k); el.classList.toggle('past', i<k); } });
    const ongoing = e.kind==='ongoing' || e.kind==='hole';
    $('#evcap').innerHTML = `<b>${k+1} of ${n} · ${esc(e.title)}</b><span>${esc(st.text || ((e.text||'')+' That choice comes after you press Continue.'))}${ongoing?' It drains at the end of every round, starting this one, until someone fixes it.':''}</span>`;
    app.ev.i = k; render();
    const dur = evTicks(prev, st.snap, e, T);
    T.push(setTimeout(()=>step(k+1), dur));
  };
  $('#ev-skip').onclick = done;
  app.revealing = true;
  $('#ev-go').onclick = () => { lay.classList.add('out'); setTimeout(()=>lay.remove(), 250); app.revealing = false; app.ev = null; render(); };
  if(reduceMotion()) return done();
  // 1. deck card joins the pile
  at(350, ()=>{ FW.sound.fx('card'); mid(els[P-1], PILE.x+(subs/2)*26, PILE.y, 8); });
  // 2. shuffle: gather, jiggle, spread
  at(1000, ()=>{ $('#evcap').textContent = 'Shuffling…'; els.forEach((el,i)=>mid(el, PILE.x + (i%2?16:-16), PILE.y, (i%2?7:-7))); });
  at(1350, ()=>{ els.forEach((el,i)=>mid(el, PILE.x + (i%2?-14:14), PILE.y, (i%2?-5:5))); });
  at(1700, ()=>{ els.forEach((el,i)=>mid(el, PILE.x, PILE.y, 0)); });
  // 3. deal: events to the row, leftovers to the discard face down
  at(2150, ()=>{ $('#evcap').textContent = `Drawing ${n} event${n>1?'s':''}…`; els.forEach((el,i)=>{ if(i<n) place(el, rowX(i), 250); else { mid(el, DISC, PILE.y); el.classList.add('gone'); } }); });
  // 4. flip them all together
  at(2900, ()=>{ FW.sound.fx('reveal'); els.forEach((el,i)=>{ if(i<n) el.classList.add('up'); }); });
  at(3700, ()=>{ if(!fx) return done(); toRow(); $('#ev-skip').textContent = 'Skip to the end'; T.push(setTimeout(()=>step(0), 700)); });
}
// the board as it was before this round's events (k = -1) or right after card k; display only
function evView(s){
  const E = app.ev; if(!E || !s.evfx || s.evfx.key!==E.key) return s;
  const n = s.evfx.steps.length; if(E.i>=n-1) return s;
  const S = E.i<0 ? s.evfx.pre : s.evfx.steps[E.i].snap;
  return Object.assign({}, s, {tracks:S.tracks, funding:S.funding, holes:S.holes, stacks:S.stacks, robot:S.robot, upgradeRow:S.upgradeRow,
    flags:Object.assign({}, s.flags, {closed:S.closed}), players:s.players.map((p,k)=>Object.assign({}, p, S.players[k]))});
}
// show one card's effect: tracks start at their old value and tick to the new one with the symbol grown; returns ms
function evTicks(a, b, e, T){
  $$('.tcolumn.focus, .tcolumn.hit').forEach(el=>el.classList.remove('focus','hit'));
  let ms = 1500, sound = null;
  const sys = e.kind==='ongoing' ? (e.system==='solar'?'power':e.system) : e.kind==='hole' ? 'o2' : null;
  ['food','power','o2','h2o'].forEach(k=>{ const x = a.tracks[k], y = b.tracks[k]; const c = $(`.tcolumn[data-track="${k}"]`);
    if(x===y){ if(k===sys && c) c.classList.add('focus','hit'); return; }
    setTrackCol(k, x); if(c){ c.classList.add('focus'); if(y<x) c.classList.add('hit'); }
    const d = Math.abs(y-x), dir = Math.sign(y-x); sound = dir<0?'bad':'good';
    for(let j=1;j<=d;j++) T.push(setTimeout(()=>{ if(app.revealing){ setTrackCol(k, x+dir*j); FW.sound.fx(dir<0?'place':'good'); } }, 500 + j*220));
    ms = Math.max(ms, 1300 + d*220); });
  if(e.kind==='ongoing'){ const lc = $(`.lcard[data-card="${e.id}"]`); if(lc) lc.classList.add('clfocus','hurt'); }
  if(sys) sound = 'bad';
  if(e.kind==='hole'){ const h = $(`.hatch.open[data-space="hole${e.hole}"]`); if(h) h.classList.add('clfocus','hurt'); }
  const pl = $('#players');
  if(pl) a.players.forEach((p,k)=>{ const q = b.players[k], el = pl.children[k]; if(!el) return;
    if(q.health!==p.health || q.R!==p.R || q.P!==p.P){ const good = q.health>p.health || q.R>p.R || q.P>p.P; el.classList.add('clfocus', good?'heal':'hurt'); sound = sound || (good?'good':'bad'); } });
  if(a.funding!==b.funding){ const m = $('#gc .mainscr') || $('#topbar'); if(m) m.classList.add('clfocus', b.funding>a.funding?'heal':'hurt'); sound = sound || (b.funding>a.funding?'good':'bad'); }
  if(sound) FW.sound.fx(sound);
  return ms + (sys ? 800 : 0);
}
// ---------- end-of-round walkthrough: a written list of the cleanup steps, the current one highlighted,
// while the board shows each change (track symbol grows, marker slides; players' health drops; rocket moves).
const CL_GROUPS = {start:'Actions are over', food:'Food: crew eats, then zone check', power:'Power: reactor runs, then zone check', o2:'O₂: leaks drain, then zone check', h2o:'H₂O: leaks drain, then zone check', produce:'Upgrades, Video Camera, Doctor', rocket:'Rocket moves', tokens:'Tokens come home, first player passes', phase:'End of phase: funding check'};
function playCleanup(s){
  const steps = s.cleanup.steps; if(!steps.length) return;
  stopCleanup();
  app.cl = {s, i:0, timers:[]};
  const groups = []; steps.forEach(st=>{ if(!groups.includes(st.g)) groups.push(st.g); });
  const box = document.createElement('div'); box.id = 'cleanup'; box.setAttribute('role','status');
  const [ph, rd] = s.cleanup.key.split('.');
  box.innerHTML = `<div class="clhead"><b>End of round ${rd}</b><small>Phase ${['I','II','III'][ph-1]}</small></div>
    <ol class="cllist">${groups.map(g=>`<li data-g="${g}">${esc(CL_GROUPS[g]||g)}</li>`).join('')}</ol>
    <div class="clnow"><b id="cltitle"></b><span id="cltext"></span></div>
    <div class="clbtns"><button class="ghost sm" id="cl-skip">Skip</button><button class="ghost sm" id="cl-replay" hidden>Replay</button><button class="primary sm" id="cl-done" hidden>Continue</button></div>`;
  ($('#boardwrap')||document.body).appendChild(box);
  $('#cl-skip').onclick = () => finishCleanup();
  $('#cl-done').onclick = () => stopCleanup();
  $('#cl-replay').onclick = () => playCleanup(s);
  const bw = $('#boardwrap'); if(bw) bw.scrollIntoView({behavior: reduceMotion()?'auto':'smooth', block:'start'});
  if(reduceMotion()) return finishCleanup();
  applyCleanup(0, true);
  let t = 900;
  for(let i=1;i<steps.length;i++){
    const prev = steps[i-1].snap, st = steps[i];
    const moves = Object.keys(st.snap.tracks).map(k=>Math.abs(st.snap.tracks[k]-prev.tracks[k]));
    const dur = 700 + Math.min(1800, Math.max(...moves)*170) + (st.k==='zone'&&!st.hurt&&!st.also?0:500);
    app.cl.timers.push(setTimeout(()=>applyCleanup(i,false), t));
    t += dur;
  }
  app.cl.timers.push(setTimeout(finishCleanup, t));
}
function finishCleanup(){
  if(!app.cl) return; app.cl.timers.forEach(clearTimeout); app.cl.timers = [];
  applyCleanup(app.cl.s.cleanup.steps.length-1, true);
  $$('#cleanup .cllist li').forEach(li=>{ li.classList.remove('now'); li.classList.add('done'); });
  $('#cltitle').textContent = 'Round cleanup done'; $('#cltext').textContent = 'Every change is now on the board. The next round starts with events.';
  $('#cl-skip').hidden = true; $('#cl-replay').hidden = false; $('#cl-done').hidden = false;
  app.cl.over = true;
}
function stopCleanup(){
  if(app.cl){ app.cl.timers.forEach(clearTimeout); app.cl = null; }
  const b = $('#cleanup'); if(b) b.remove();
  // after the summary, private prompts (hands) always ask "I'm X" again, whoever is holding the device
  if(app.settings.hideHands) app.viewer = null;
  if(app.s) render();
}
// show the board as it was right after step i (animated when instant is false)
function applyCleanup(i, instant){
  const C = app.cl; if(!C) return; const s = C.s, steps = s.cleanup.steps, st = steps[i]; if(!st) return;
  C.i = i;
  const prev = i>0 ? steps[i-1].snap : st.snap;
  // list highlight + caption
  const gi = st.g;
  let seenNow = false;
  $$('#cleanup .cllist li').forEach(li=>{ const now = li.dataset.g===gi; li.classList.toggle('now', now && !C.over); if(now) seenNow = true; li.classList.toggle('done', !seenNow && !now); });
  if(!C.over){ const tt = $('#cltitle'), tx = $('#cltext'); if(tt){ tt.textContent = st.title; tx.textContent = st.text; } }
  // clear old highlights
  $$('.tcolumn.focus, .tcolumn.hit').forEach(el=>el.classList.remove('focus','hit'));
  $$('.clfocus').forEach(el=>el.classList.remove('clfocus'));
  // tracks: start from the previous values and slide to the new ones
  const ks = ['food','power','o2','h2o'];
  ks.forEach(k=>setTrackCol(k, instant ? st.snap.tracks[k] : prev.tracks[k]));
  const focus = [st.t, ...(st.also||[]), ...(st.ts||[])].filter(Boolean);
  focus.forEach(k=>{ const c = $(`.tcolumn[data-track="${k}"]`); if(c) c.classList.add('focus'); });
  ks.forEach(k=>{ const a = instant ? st.snap.tracks[k] : prev.tracks[k], b = st.snap.tracks[k]; if(a===b) return;
    const c = $(`.tcolumn[data-track="${k}"]`); if(c){ c.classList.add('focus'); if(b<a) c.classList.add('hit'); }
    const n = Math.abs(b-a), dir = Math.sign(b-a);
    for(let j=1;j<=n;j++) C.timers.push(setTimeout(()=>{ if(app.cl===C) { setTrackCol(k, a+dir*j); if(j===1) FW.sound.fx(dir<0?'place':'good'); } }, 380 + j*160));
  });
  // players' health at this point
  const shownHealth = st.snap.health;
  const pl = $('#players');
  if(pl){
    const s2 = Object.assign({}, s, {players: s.players.map((p,k)=>Object.assign({}, p, {health: shownHealth[k]}))});
    pl.innerHTML = s2.players.map((p,k)=>playerCard(s2,p,k,actor())).join('');
    (st.hurt||[]).forEach(k=>{ const el = pl.children[k]; if(el) el.classList.add('clfocus', st.heal?'heal':'hurt'); });
    if(st.hurt && !instant) FW.sound.fx(st.heal?'good':'bad');
  }
  setRocketPad(instant || st.k!=='rocket' ? st.snap.rocket : prev.rocket);
  if(st.k==='rocket'){
    const mark = () => { const h = $('.board .pad .ring.here'); if(h) h.parentElement.classList.add('clfocus'); const b = $('.board .berth.here'); if(b) b.classList.add('clfocus'); };
    mark(); if(!instant && prev.rocket!==st.snap.rocket){ C.timers.push(setTimeout(()=>{ if(app.cl!==C) return; $$('.clfocus').forEach(el=>el.classList.toggle('clfocus', false)); setRocketPad(st.snap.rocket); mark(); FW.sound.fx('rocket'); }, 700)); } }
  if(st.k==='produce'){ const v = $('.tile[data-space="camera"]') || $('[data-space="camera"]'); if(v) v.classList.add('clfocus'); }
  if(st.k==='funding'){ const m = $('#gc .mainscr'); if(m) m.classList.add('clfocus'); }
}
function setRocketPad(pos){
  $$('.board .pad .ring').forEach((r,k)=>{ const here = pos===k+1; if(here===r.classList.contains('here')) return; r.classList.toggle('here', here); r.innerHTML = here ? FW.rocketSmallSVG() : String(k+1); });
  const b = $('.board .berth'); if(b){ const here = pos===3; if(here!==b.classList.contains('here')){ b.classList.toggle('here', here); b.innerHTML = here ? FW.rocketSmallSVG() : '<b>3</b><small>ROCKET<br>BERTH</small>'; } }
}
function setTrackCol(k, v){
  const c = $(`.tcolumn[data-track="${k}"]`); if(!c) return;
  const cells = [...c.querySelectorAll('.tc')];
  cells.forEach((el,idx)=>{ const val = idx<20 ? 20-idx : 0; const on = val===Math.max(0,v);
    if(on===el.classList.contains('on')) return;
    el.classList.toggle('on', on); el.innerHTML = on && val>0 ? `<span class="mark">${val}</span>` : (val>0 ? String(val) : '☠'); });
}
function syncLayer(){ const sc = $('#boardwrap .scaler'), st = $('#evstage') || $('#evlayer .evstage'); if(sc && st) st.style.transform = sc.style.transform; }
function showReveal(s){
  FW.sound.fx('reveal');
  modal(`<h2>Events this round</h2><p>${s.revealed.length} card(s) were drawn from the submissions.</p><div class="cards">${s.revealed.map(id=>FW.eventCard(id)).join('')}</div><div class="choices"><button class="primary" data-close>Continue</button></div>`, {cls:'wide'});
}
function showEnd(s){
  if(app.endSound!==s){ app.endSound = s; FW.sound.fx(s.over.kind==='survived'?'win':'lose'); }
  const sc = s.over.scores;
  const rows = sc.slice().sort((a,b)=>b.total-a.total).map(x=>{ const p=s.players[x.player];
    if(x.gc) return `<tr class="${x.won?'won':''}"><td>${FW.gcToken(gcHex(p),20)} ${esc(p.name)}</td><td>Ground Control</td><td colspan="4"><small>Mission card: funding +${x.parts.funding}, docks +${x.parts.docks}</small></td><td>${x.parts.lost}</td><td>${x.parts.funding+x.parts.docks}</td><td><b>${x.total}</b></td><td>${x.won?'★ Winner':''}</td></tr>`;
    const r=FW.ROLES.find(r=>r.id===p.role); return `<tr class="${x.won?'won':''}"><td>${FW.meeple(colorHex(p),20)} ${esc(p.name)}</td><td>${esc(r.name)}</td><td>${x.parts.upgrades}</td><td>${x.parts.repairs}</td><td>${x.parts.papers}</td><td>${x.parts.spacewalks}</td><td>${x.parts.lost}</td><td>${x.parts.role}</td><td><b>${x.total}</b></td><td>${x.won?'★ Winner':''}</td></tr>`; }).join('');
  modal(`<h2>${s.over.kind==='survived'?'Mission accomplished':'Mission failed'}</h2><p>${esc(s.over.text)}</p>
    <table class="score"><thead><tr><th>Player</th><th>Role</th><th>Upgr.</th><th>Repairs</th><th>Papers</th><th>Walks</th><th>Lost</th><th>Role</th><th>Total</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="fine">Scoring follows the rulebook table and is marked Deferred in the rules draft.</p>
    <div class="choices"><button class="primary" id="again">New game</button><button class="ghost" id="end-rec">Copy game record</button><button class="ghost" data-close>Look at the board</button></div>`, {cls:'wide'});
  $('#end-rec').onclick = showRecord;
  $('#again').onclick = () => { closeModal(); app.s=null; localStorage.removeItem(SAVE_KEY); render(); };
}
function showSettings(){
  const s = app.s;
  modal(`<h2>Game settings</h2><div class="diffbox"><span>Difficulty</span><b>${FW.DIFFICULTY[s.difficulty].name}</b><small>${FW.DIFFICULTY[s.difficulty].label} This game: ${[1,2,3].map(p=>FW.eventsPerRound(s,p)).join(' / ')} events per round in Phases I / II / III.</small></div>
    <ul class="rl">${FW.RULES.map(r=>`<li class="${s.rules[r.id]?'on':'off'}"><b>${r.id} ${r.name}: ${s.rules[r.id]?'on':'off'}</b><small>${r.desc}</small></li>`).join('')}</ul>
    <h3>Round</h3><ol><li><b>Events</b>: draw 1, secretly submit 1; phase + ${FW.DIFFICULTY[s.difficulty].eventsExtra}${(()=>{const n=s.players.length-(s.gcSeat!=null?1:0), d=FW.PLAYER_EVENTS[n]; return s.rules.C8&&d?` ${d>0?'+':'−'} ${Math.abs(d)} (${n} astronauts)`:'';})()} are revealed (this game: ${[1,2,3].map(p=>FW.eventsPerRound(s,p)).join(' / ')} by phase).</li><li><b>Actions</b>: place tokens one at a time, starting with the first player.</li><li><b>Upkeep</b>: Food −players, Power +1, ongoing events and holes drain, then each track’s color zone hurts.</li><li><b>Reset</b>: rocket moves, tokens return, first player passes. After the last round of a phase${s.rules.C11?' (round 2 in Phase I)':''}: funding check, ${s.rules.C2?'':'Brig token sent home, '}hands to 3 (not at the end of the game).</li></ol>`, {cls:'wide'});
}
// ---------- table chat for online games (Shawna, Dec 16) ----------
const chatUI = {open:false, seen:0, unread:0, as:null};
function chatSeat(){ const ms = FW.net.mySeats||[]; if(chatUI.as!=null && ms.includes(chatUI.as)) return chatUI.as; return ms.length ? ms[0] : -1; }
function chatColor(m){ const s = FW.net.state || app.s; const pl = s && m.p>=0 ? s.players[m.p] : null; return pl ? colorHex(pl) : '#8FA1BF'; }
function chatName(m){ const s = FW.net.state || app.s; const pl = s && m.p>=0 ? s.players[m.p] : null; return pl ? pl.name : (m.p===-1 ? 'Watcher' : 'Crew'); }
function chatList(){
  const L = FW.net.chat||[];
  if(!L.length) return `<p class="cempty">No messages yet. Say hi to your crew.</p>`;
  return L.map(m=>{ const t = new Date(m.t||0); const hm = isNaN(t) ? '' : t.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'}); const me = m.uid===FW.net.uid;
    return `<div class="cmsg ${me?'me':''}"><span class="cwho" style="color:${chatColor(m)}">${esc(chatName(m))}</span><span class="ctime">${hm}</span><div class="ctext">${esc(m.text)}</div></div>`; }).join('');
}
function drawChat(){
  let el = $('#chat');
  if(!FW.net.on){ if(el) el.remove(); return; }
  const L = FW.net.chat||[];
  if(chatUI.open) chatUI.seen = L.length;
  const fresh = L.slice(chatUI.seen).filter(m=>m.uid!==FW.net.uid).length;
  if(fresh>chatUI.unread && !chatUI.open){ try{ FW.sound.fx('card'); }catch(e){} }
  chatUI.unread = chatUI.open ? 0 : fresh;
  const btn = $('#b-chat'); if(btn){ btn.innerHTML = `Chat${chatUI.unread?`<span class="cbadge">${chatUI.unread}</span>`:''}`; btn.setAttribute('aria-pressed', chatUI.open?'true':'false'); }
  if(!chatUI.open){ if(el) el.hidden = true; return; }
  if(!el){
    el = document.createElement('div'); el.id = 'chat'; el.setAttribute('role','dialog'); el.setAttribute('aria-label','Table chat');
    el.innerHTML = `<div class="chead"><b>Table chat</b><small>Everyone in this game sees it</small><button class="x" id="c-x" aria-label="Close chat">×</button></div><div class="clist" aria-live="polite"></div><div class="cerr" hidden></div><form class="cform"><span class="cas"></span><input id="c-in" maxlength="500" placeholder="Message the crew" autocomplete="off"><button class="primary sm" type="submit">Send</button></form>`;
    document.body.appendChild(el);
    $('#c-x', el).onclick = () => toggleChat(false);
    $('.cform', el).onsubmit = async e => { e.preventDefault(); const inp = $('#c-in', el); const v = inp.value; if(!v.trim()) return; inp.value = ''; const ok = await FW.net.say(v, chatSeat()); if(!ok){ inp.value = v; drawChat(); } };
  }
  el.hidden = false;
  const ms = FW.net.mySeats||[], st = FW.net.state || app.s;
  const as = $('.cas', el);
  as.innerHTML = ms.length>1 ? `<select id="c-as" aria-label="Send as">${ms.map(i=>`<option value="${i}" ${i===chatSeat()?'selected':''}>${esc(st.players[i].name)}</option>`).join('')}</select>` : '';
  const sel = $('#c-as', el); if(sel) sel.onchange = () => { chatUI.as = +sel.value; };
  const list = $('.clist', el); const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 40;
  list.innerHTML = chatList(); if(atBottom || !list.dataset.init){ list.scrollTop = list.scrollHeight; list.dataset.init = '1'; }
  const er = $('.cerr', el); const denied = FW.net.chatErr && /permission|insufficient/i.test(String(FW.net.chatErr.message||FW.net.chatErr.code||FW.net.chatErr));
  er.hidden = !FW.net.chatErr; er.textContent = denied ? 'Chat is waiting for the game server’s updated security rules.' : 'Chat could not reach the server. Try again in a moment.';
}
function toggleChat(force){ chatUI.open = force==null ? !chatUI.open : force; drawChat(); if(chatUI.open){ const i = $('#c-in'); if(i && matchMedia('(pointer:fine)').matches) i.focus(); } }
FW.net.onChat = () => drawChat();
FW.chatUI = chatUI;

function showRules(){
  const m = modal(`<h2>Farewell rulebook</h2>${FW.rulebookHTML(document.body.classList.contains('setup-mode') ? null : app.s)}`, {cls:'wide rbmodal', nomin:true});
  m.querySelectorAll('[data-rb]').forEach(a=>a.onclick = e => { e.preventDefault(); const t = m.querySelector('#rb-'+a.dataset.rb); if(t) t.scrollIntoView({behavior:'smooth', block:'start'}); });
}
FW.showRules = showRules;
function showHelp(){
  modal(`<h2>How to play (quick)</h2>
  <ol class="help"><li>Each round everyone secretly submits an event card. A few are drawn at random and hit the station.</li>
  <li>Then you take turns placing your tokens on the board. Astronaut tokens use station spaces; your Ground Control token uses the Ground Control panel.</li>
  <li>Keep Food, Power, O₂ and H₂O out of the orange and red zones, or everyone loses health.</li>
  <li>Get resources by sending cards through the Comm Link: the cubes on a card’s strip arrive on the rocket, which you unload at the Docking Bay.</li>
  <li>Fix ongoing events at the regulators (O₂, H₂O) or on a spacewalk (Power). Fixes score repairs.</li>
  <li>Send Research and Publicity to Ground Control and Lobby Congress to reach each phase’s funding goal, or the mission ends.</li>
  <li>Score points with upgrades, repairs, papers and spacewalks, plus your secret role.</li></ol>
  <div class="choices"><button class="primary" id="h-tut">Start the guided tour</button><button class="ghost" id="h-rb">Read the full rulebook</button></div>`, {cls:'wide'});
  $('#h-tut').onclick = () => { closeModal(); startTutorial(); }; $('#h-rb').onclick = () => showRules();
}
function showMenu(){
  const m = modal(`<h2>Menu</h2><div class="choices col"><label class="sw"><input type="checkbox" id="m-hide" ${app.settings.hideHands?'checked':''}><span><b>Pass-and-play privacy</b></span></label>
    <h3>Sound</h3>
    <label class="sw"><input type="checkbox" id="m-son" ${app.settings.sound.on?'checked':''}><span><b>Sound on</b></span></label>
    <label class="slider"><span>Volume</span><input type="range" id="m-vol" min="0" max="1" step="0.05" value="${app.settings.sound.vol}"></label>
    <label class="slider"><span>Your-turn chime</span><select id="m-chime">${Object.entries(FW.sound.CHIMES).map(([k,v])=>`<option value="${k}" ${app.settings.sound.chime===k?'selected':''}>${v.name}</option>`).join('')}</select><button type="button" class="ghost sm" id="m-try">Play</button></label>
    <label class="sw"><input type="checkbox" id="m-fx" ${app.settings.sound.fx?'checked':''}><span><b>Sound effects</b><small>Token placed, card played, good and bad news, rocket, event reveal, mission end.</small></span></label>
    <h3>Game</h3>
    <button class="ghost" id="m-rec">Copy game record (for analysis)</button>
    <button class="ghost" id="m-export">Copy save code</button><button class="ghost" id="m-import">Load save code</button><button class="ghost" id="m-new">Quit to setup</button></div>`);
  const ss = app.settings.sound;
  $('#m-son',m).onchange = e => { ss.on = e.target.checked; save(); render(); };
  $('#m-vol',m).oninput = e => { ss.vol = +e.target.value; save(); };
  $('#m-vol',m).onchange = () => FW.sound.fx('good');
  $('#m-chime',m).onchange = e => { ss.chime = e.target.value; save(); FW.sound.chime(); };
  $('#m-try',m).onclick = () => FW.sound.chime();
  $('#m-fx',m).onchange = e => { ss.fx = e.target.checked; save(); if(ss.fx) FW.sound.fx('place'); };
  $('#m-rec',m).onclick = showRecord;
  $('#m-hide',m).onchange = e => { app.settings.hideHands = e.target.checked; save(); render(); };
  $('#m-export',m).onclick = () => { const code = btoa(unescape(encodeURIComponent(JSON.stringify(app.s)))); try{ navigator.clipboard.writeText(code).catch(()=>{}); }catch(e){} modal(`<h2>Save code</h2><textarea readonly rows="6">${code}</textarea><p class="fine">Copy this code (it may already be on your clipboard). Paste it into "Load save code" on any device to continue.</p>`); };
  $('#m-import',m).onclick = () => { const mm = modal(`<h2>Load save code</h2><textarea id="code" rows="6"></textarea><div class="choices"><button class="primary" id="ld">Load</button></div>`); $('#ld',mm).onclick=()=>{ try{ app.s = JSON.parse(decodeURIComponent(escape(atob($('#code').value.trim())))); app.undo=[]; closeModal(); save(); render(); }catch(e){ toast('That code did not work.','bad'); } }; };
  $('#m-new',m).onclick = () => { closeModal(); app.s=null; render(); };
}

// ---------- guided tour ----------
const TOUR = [
 {sel:'#topbar', text:'Welcome to Farewell. The top bar shows the phase, round, what is happening now, and how close the crew is to this phase’s funding goal.'},
 {sel:'.tracks', text:'Life support. Food, Power, O₂ and H₂O drop every round. In orange (6–12) everyone loses 1 health each round; in red, 2. Power that runs low drains O₂ and H₂O too.'},
 {sel:'.mainscr', text:'Ground Control’s main screen shows the three phases and their rounds and the crew’s shared funding. At the end of each phase funding must reach the gold goal, or the mission is cancelled.'},
 {sel:'#dock', text:'Each round starts with events: everyone secretly submits one card from their hand, and a few are drawn at random. Some hurt the station; some help.'},
 {sel:'[data-space="o2"]', text:'Ongoing breakdowns stack next to the system they hit, like this O₂ Regulator. Pay the cubes shown on a card to fix it and score a repair.'},
 {sel:'#gc', text:'Ground Control. Each player has one Ground Control token per round: lobby Congress for funding, order food, take the robot or draw an order card. The rocket brings your orders.'},
 {sel:'[data-space="comm"]', text:'Cards are also resources. Send them through the Comm Link and the cubes on each card’s left strip ship on the rocket. Unload it at the Docking Bay.'},
 {sel:'#upgrades', text:'Upgrades make the station stronger and score points. Build them at the Control Panel with Research and cubes.'},
 {sel:'#players', text:'Your crew. Each player has a secret role that changes how they score, so balance your own goals with keeping everyone alive.'},
 {sel:'#b-undo', text:'Made a mistake? Undo takes back the last move. That’s it: submit your first event card to begin!'}
];
function startTutorial(){ app.tutorial = {i:0}; render(); }
function tutorialStep(){
  $$('.tour').forEach(e=>e.remove()); $$('.tour-hl').forEach(e=>e.classList.remove('tour-hl'));
  const t = app.tutorial; if(!t) return; const st = TOUR[t.i]; if(!st){ app.tutorial=null; return; }
  const el = $(st.sel); if(el){ el.classList.add('tour-hl'); el.scrollIntoView({block:'center', behavior:'smooth'}); }
  const box = document.createElement('div'); box.className='tour';
  box.innerHTML = `<p>${st.text}</p><div class="choices"><span class="fine">${t.i+1} / ${TOUR.length}</span><button class="ghost sm" id="t-skip">Skip tour</button><button class="primary sm" id="t-next">${t.i===TOUR.length-1?'Play':'Next'}</button></div>`;
  document.body.appendChild(box);
  $('#t-next').onclick = () => { t.i++; if(t.i>=TOUR.length){ app.tutorial=null; $$('.tour').forEach(e=>e.remove()); $$('.tour-hl').forEach(e=>e.classList.remove('tour-hl')); } else tutorialStep(); };
  $('#t-skip').onclick = () => { app.tutorial=null; $$('.tour').forEach(e=>e.remove()); $$('.tour-hl').forEach(e=>e.classList.remove('tour-hl')); };
}


// ---------- hover / press-and-hold preview ----------
function peekHTML(el){
  const lc = el.closest('.lcard[data-card]');
  if(lc) return FW.eventCard(+lc.dataset.card);
  const os = el.closest('.ordslot');
  if(os && app.s) return `<div class="peekbox"><h3>Orders pile (${app.s.orders.length})</h3><p class="fine">Face up. Loaded onto the rocket at Ground Control.</p>${app.s.orders.length?`<div class="peekcards">${app.s.orders.map(id=>FW.eventCard(id,{cls:'sm'})).join('')}</div>`:'<p>No orders yet.</p>'}</div>`;
  const card = el.closest('.card');
  if(card){
    if(card.getBoundingClientRect().width >= 260) return '';
    const k = card.cloneNode(true); k.classList.remove('sm','xs','pickable','sel'); k.style.cssText=''; return k.outerHTML;
  }
  const s = app.s; if(!s) return '';
  const ug = el.closest('[data-upgrade]');
  if(ug){ const id = ug.dataset.upgrade; const built = s.upgrades.includes(id); return `<div class="peekbox"><h3>${esc(H.upg(id).name)}</h3><p class="${built?'good':'fine'}">${built?'Built: its card sits on this room and the effect is active.':'Not built yet. This is the card: when someone builds it, it covers its room (or joins its lane) on the board.'}</p></div>${FW.upgradeCard(id,s,meP(s,actor()),{})}`; }
  const spEl = el.closest('.tile, .hatch, .gcs, .gcb2, .lspot, .loadc3b'); if(!spEl) return '';
  const inner = el.closest('.lspot'); const sp = (inner && inner.dataset.space) || spEl.dataset.space || (spEl.classList.contains('tile') ? 'walk' : '');
  if(!sp) return '';
  const why = spaceReason(sp); const whyH = why ? `<p class="why">${esc(why)}</p>` : '';
  const info = FW.SPACE_INFO[sp] || (sp==='walk'?{name:'Space Walk', text:'Reached from the Airlock: tokens that entered last round may spacewalk to fix solar arrays and each take 1 Research, 1 Publicity and a cube.'}:null);
  if(!info) return '';
  const occ = sp==='walk' ? (s.board.walk||[]) : sp==='airlock' ? s.airlock : H.occupants(s, sp);
  const who = occ.map(o=>o.kind==='robot'?'Robot':esc(s.players[o.player].name)).join(', ');
  // Shawna (Dec 19): make it obvious when someone is already on an action (the meeples can be hard to see)
  const cap = sp==='walk' ? 2 : sp==='airlock' ? 99 : sp==='rec' ? 99 : H.slotsFor(s, sp);
  const takenH = occ.length ? `<div class="takenby ${occ.length>=cap?'full':''}"><span class="tkm">${occ.map(o=>{ const q = s.players[o.player]; return o.kind==='robot'?FW.robotIcon(30):FW.meeple(colorHex(q),30,q.name); }).join('')}</span><span><b>${occ.length>=cap?'Taken: ':'Here now: '}${who}</b><small>${occ.length>=cap?'No free spot left this round.':`${cap>=99?'Room for more.':`${cap-occ.length} of ${cap} spot${cap>1?'s':''} still free.`}`}</small></span></div>` : '';
  const sys = sp==='walk'?'solar':(sp==='o2'||sp==='h2o')?sp:null;
  // regulators and the Space Walk roll up everything stacked there (Shawna, Dec 19): one line per card, the fix price, total loss
  const holes = sys==='o2' ? [1,2,3,4].filter(n=>s.holes[n]) : [];
  const fixRow = (title, loss, cost, where) => `<div class="rurow"><b>${esc(title)}</b><span class="rl">−${loss}</span><span class="rf">${where} ${FW.costHTML(cost,14)}</span></div>`;
  const roll = sys && (s.stacks[sys].length || holes.length) ? `<div class="rollup"><div class="ruhead">Everything wearing it down: −${H.trackLoss(s, sys==='solar'?'power':sys)} ${sys==='solar'?'Power':sys==='o2'?'O₂':'H₂O'} every round</div>
      ${s.stacks[sys].map(id=>{ const e = H.ev(id); return fixRow(e.title, e.loss, H.fixCost(meP(s,actor())||s.players[0], e.fix), 'fix here'); }).join('')}
      ${holes.map(n=>fixRow(`Breach ${n} (hull hole)`, FW.HOLES[n].loss, FW.HOLES[n].cost, 'patch at the hole')).join('')}
      <div class="rufoot">${sp==='walk'?'Spacewalkers pay a card’s cubes to fix it; each fix scores a repair.':'Take this room and pay a card’s cubes to fix it (as many cards as you can pay for); each fix scores a repair.'}</div></div>` : '';
  const cards = sys && s.stacks[sys].length ? `<div class="peekcards">${s.stacks[sys].map(id=>FW.eventCard(id,{cls:'sm'})).join('')}</div>` : '';
  const closed = s.flags.closed && s.flags.closed[sp] ? '<p class="warn">Closed this round.</p>' : '';
  const b7 = ((FW.BOARD7||{}).spaces||{})[sp];
  // station rooms: colour + label = what the room gives (BoardISS8 groups), not the old who-it-helps colours
  const g8 = FW.BOARD8 && FW.BOARD8.spaces[sp]; const GL = {vitals:'Vitals', resources:'Resources', points:'Points', cards:'Cards'};
  const pc = g8 ? g8.color : b7 && b7.color, pt = g8 ? 'Gives: '+(GL[g8.group]||g8.group) : b7 && b7.purpose;
  const purpose = pt ? `<div class="purpose" style="color:${pc}"><i style="background:${pc}"></i>${esc(pt)}</div>` : '';
  const ups = g8 ? (FW.UPG_AT[sp]||[]).filter(u=>s.upgrades.includes(u)) : [];
  const fm = g8 && FW.upFormulaFor ? FW.upFormulaFor(ups, b7&&b7.formula) : b7&&b7.formula;
  // piles that collect on a room each round: say how many are there now (Shawna: Video Camera publicity)
  const ACC = {camera:['Publicity',s.camera,true], o2:['C',s.accrue.o2,s.upgrades.includes('scrubbers')], kitchen:['O',s.accrue.kitchen.O,s.upgrades.includes('plants')], walk:['H',s.accrue.walk,s.upgrades.includes('wind')], supply:['Al',s.accrue.supply,s.upgrades.includes('recycler')]}[sp];
  const accH = ACC && ACC[2] ? `<p class="accnow"><b>${ACC[1]||0} ${ACC[0]==='Publicity'?'Publicity':FW.RES_INFO[ACC[0]].name}</b> waiting here now (+1 each round). Whoever takes this room takes them all.</p>` : '';
  return `<div class="peekbox"><h3 data-nosym>${esc(info.name)}</h3>${takenH}${whyH}${purpose}${accH}<p>${esc(info.text)}</p>${fm?`<div class="formula">${fm}</div>`:''}${closed}${sys?(roll||'<p class="fine">No ongoing events here.</p>'):''}${cards}</div>`;
}
function showPeek(el, x, y){
  const html = peekHTML(el); const pk = $('#peek');
  if(!html){ pk.hidden = true; return; }
  if(pk.dataset.src !== html){ pk.innerHTML = html; pk.dataset.src = html; pk.style.transform = ''; }
  pk.hidden = false;
  // keep the whole preview on screen: shrink it when it is taller (or wider) than the window
  pk.style.transform = ''; let r = pk.getBoundingClientRect(); const W = innerWidth, Hh = innerHeight;
  const k = Math.min(1, (Hh-16)/r.height, (W-16)/r.width);
  if(k<1){ pk.style.transformOrigin = 'top left'; pk.style.transform = `scale(${k})`; r = {width:r.width*k, height:r.height*k}; }
  let left = x + 18; if(left + r.width > W - 8) left = Math.max(8, x - r.width - 18);
  let top = Math.min(Math.max(8, y - r.height/2), Hh - r.height - 8);
  pk.style.left = left+'px'; pk.style.top = Math.max(8,top)+'px';
}
function hidePeek(){ const pk = $('#peek'); if(pk) pk.hidden = true; }

// Shawna (Dec 16): wherever the text says O₂, H₂O, Power, Food, Research or Publicity, show its symbol instead.
// Works on text nodes after anything renders (board, cards, logs, modals); the word stays as title/aria-label.
// Exception (Shawna, Dec 16): "O₂ Regulator" / "H₂O Regulator" stay written out.
const SYM_RE = /(^|[^\w])(H₂O|H2O|O₂|O2|Power|Food|Research|Publicity)(?![\w₂])(?!\s+[Rr]egulator)/g;
function symHTML(w){
  const B = (FW.BOARD7||{}).sym||{}; const k = w==='H2O'?'H₂O':w==='O2'?'O₂':w;
  const svg = k==='Research' ? FW.tokenIcon('R',15) : k==='Publicity' ? FW.tokenIcon('P',15) : B[k];
  return svg ? `<span class="sym" title="${k}" role="img" aria-label="${k}">${svg}</span>` : null;
}
function symify(root){
  if(!root || app.settings.noSym) return;
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => {
    const p = n.parentElement; if(!p) return NodeFilter.FILTER_REJECT;
    if(p.closest('svg, script, style, textarea, input, select, option, .sym, [data-nosym], title')) return NodeFilter.FILTER_REJECT;
    SYM_RE.lastIndex = 0; return SYM_RE.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } });
  const list = []; while(tw.nextNode()) list.push(tw.currentNode);
  for(const n of list){
    const html = n.nodeValue.replace(/[&<>]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(SYM_RE, (m, pre, w) => { const h = symHTML(w); return h ? pre + h : m; });
    const t = document.createElement('template'); t.innerHTML = html; n.replaceWith(t.content);
  }
}
FW.symify = symify;
function wireSym(){
  if(wireSym.on) return; wireSym.on = true;
  let queued = false; const pend = new Set();
  const mo = new MutationObserver(ms => { for(const m of ms){ m.addedNodes.forEach(x=>{ if(x.nodeType===1 && !x.classList.contains('sym')) pend.add(x); else if(x.nodeType===3 && x.parentElement) pend.add(x.parentElement); }); if(m.type==='characterData' && m.target.parentElement) pend.add(m.target.parentElement); }
    if(!queued && pend.size){ queued = true; requestAnimationFrame(()=>{ queued = false; const xs=[...pend]; pend.clear(); xs.forEach(x=>{ if(x.isConnected) symify(x); }); }); } });
  mo.observe(document.body, {childList:true, subtree:true, characterData:true});
  symify(document.body);
}
const PEEK_SEL = '[data-upgrade], .lspot, .card, .lcard[data-card], .ordslot, .tile, .hatch, .gcs, .gcb2, .loadc3b';
function wirePeek(){
  if($('#peek')) return;
  const pk = document.createElement('div'); pk.id='peek'; pk.hidden = true; pk.setAttribute('aria-hidden','true'); document.body.appendChild(pk);
  document.addEventListener('pointermove', e=>{ if(e.pointerType!=='mouse') return; const t = e.target.closest && e.target.closest(PEEK_SEL); if(t && !t.closest('#peek')) showPeek(t, e.clientX, e.clientY); else hidePeek(); }, {passive:true});
  document.addEventListener('scroll', hidePeek, {passive:true, capture:true});
  // Phones: hold a card or space ~0.4 s to open its preview; it stays open after you lift your finger, and the next tap closes it.
  let timer = null, held = false, x0 = 0, y0 = 0;
  const TOUCH_SEL = PEEK_SEL;
  let swallow = false;
  document.addEventListener('touchstart', e=>{ clearTimeout(timer); const pk0 = $('#peek'); if(pk0 && !pk0.hidden && !e.target.closest('#peek')){ hidePeek(); swallow = true; return; } const t = e.target.closest && e.target.closest(TOUCH_SEL); if(!t || t.closest('#peek') || e.touches.length>1) return; const p = e.touches[0]; x0 = p.clientX; y0 = p.clientY;
    timer = setTimeout(()=>{ held = true; showPeek(t, x0, y0); if(navigator.vibrate) try{ navigator.vibrate(10); }catch(_){} }, 400); }, {passive:true});
  document.addEventListener('touchmove', e=>{ const p = e.touches[0]; if(p && Math.hypot(p.clientX-x0, p.clientY-y0) > 12) clearTimeout(timer); }, {passive:true});
  document.addEventListener('touchend', e=>{ clearTimeout(timer); if(held){ held = false; if(e.cancelable) e.preventDefault(); } }, {passive:false});
  document.addEventListener('touchcancel', ()=>{ clearTimeout(timer); held = false; });
  document.addEventListener('contextmenu', e=>{ if(e.target.closest && e.target.closest(TOUCH_SEL)) e.preventDefault(); });
  document.addEventListener('click', e=>{ if(swallow){ swallow = false; e.preventDefault(); e.stopPropagation(); } hidePeek(); }, true);
}

// ---------- turn alerts by Web Push (Shawna, Dec 16: chime on iPad while in another app, like Board Game Arena) ----------
// iPad/iPhone: only for the site added to the Home Screen (iOS 16.4+). The device that makes a move pings whoever is up next.
function pushReady(){ return !!(FW.PUSH && FW.PUSH.worker && FW.PUSH.vapid && 'serviceWorker' in navigator && 'PushManager' in window && globalThis.Notification); }
function waitingOn(st){ const q = FW.prompt(st); if(q.type==='submit') return q.players||[]; return q.player!=null ? [q.player] : []; }
function pingNext(after, before){
  if(!FW.PUSH || !FW.PUSH.worker || !after || !after.pushEp) return;
  const was = new Set(before ? waitingOn(before) : []);
  waitingOn(after).filter(j=>!was.has(j) && !FW.net.mySeats.includes(j) && after.pushEp[j]).forEach(j=>{
    fetch(FW.PUSH.worker, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({endpoint:after.pushEp[j]})}).catch(()=>{}); });
}
const b64uToBytes = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from(r, c=>c.charCodeAt(0)); };
async function enableAlerts(){
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if(ios && !standalone) return modal(`<h2>Turn alerts on iPad / iPhone</h2><ol><li>In Safari, tap the Share button, then <b>Add to Home Screen</b>.</li><li>Open Farewell from that new Home Screen icon and open your game.</li><li>Tap <b>Turn alerts</b> again and allow notifications.</li></ol><p class="fine">Apple only lets Home Screen web apps get alerts while you are in another app.</p>`);
  if(!pushReady()) return toast('Turn alerts aren’t set up on this site yet.', 'bad');
  try{
    const perm = await Notification.requestPermission(); if(perm!=='granted') return toast('Notifications are blocked for this site. Allow them in Settings to get turn alerts.', 'bad');
    const reg = await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if(!sub) sub = await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64uToBytes(FW.PUSH.vapid)});
    FW.net.mySeats.forEach(i=>act({type:'alerts', player:i, ep:sub.endpoint}));
    try{ localStorage.setItem('fw-alerts', '1'); }catch(e){}
    toast('Turn alerts are on for this device. You’ll get a notification when it’s your turn.');
  }catch(e){ toast('Could not turn on alerts: '+e.message, 'bad'); }
}
// remember the last online game so a notification tap (or Home Screen icon) can reopen it
function rememberGame(code){ try{ localStorage.setItem('fw-lastgame', code); }catch(e){} }

// ---------- background tabs (Shawna, Dec 16): chime + notification when it's your turn, clean catch-up on return ----------
function bgNotify(s, pr, who){
  const p = s.players[who]; const txt = pr.type==='submit' ? 'Choose your event card.' : 'It’s your turn to place a token.';
  try{ if(globalThis.Notification && Notification.permission==='granted'){ const n = new Notification(`Farewell: ${p.name}, your turn`, {body:txt, tag:'farewell-turn', renotify:true}); n.onclick = () => { window.focus(); n.close(); }; } }catch(e){}
  // blink the tab title until they come back
  clearInterval(app.blink); let k = 0; app.blink = setInterval(()=>{ if(!document.hidden){ clearInterval(app.blink); document.title = '● Your turn · Farewell'; return; } document.title = (k++%2) ? '● Your turn · Farewell' : '🔔 YOUR TURN'; }, 1000);
}
function askNotify(){
  if(!globalThis.Notification || Notification.permission!=='default') return;
  try{ Notification.requestPermission().then(()=>{ if(app.s) render(); }); }catch(e){}
}
document.addEventListener('visibilitychange', () => {
  if(document.hidden){ if(FW.sound.keepAlive) FW.sound.keepAlive(true); return; }
  if(FW.sound.keepAlive) FW.sound.keepAlive(false);
  clearInterval(app.blink);
  if(!app.s) return;
  // finish anything that was half-played while away, then make sure the online game is up to date
  const sk = $('#ev-skip'); if(sk && !sk.hidden) sk.click();
  const cs = $('#cl-skip'); if(cs && !cs.hidden) cs.click();
  if(FW.net.on && FW.net.resync) FW.net.resync();
  if(app.missed){ toast(app.missed==='cleanup' ? 'A round ended while you were away. The board is up to date (Menu has the game log).' : 'New events hit the station while you were away. The board is up to date.'); app.missed = null; }
  render();
});

// ---------- boot ----------
FW.boot = function(){
  const saved = load();
  if(saved && saved.settings) app.settings = saved.settings;
  app.settings.sound = Object.assign({on:true, vol:0.6, chime:'bell', fx:true}, app.settings.sound||{}); FW.sound.settings = app.settings.sound;
  document.addEventListener('pointerdown', FW.sound.unlock, {passive:true});
  document.addEventListener('pointerdown', () => { if(FW.net.on && FW.net.mySeats.length) askNotify(); }, {passive:true});
  wirePeek(); wireSym();
  const g = (location.hash.match(/g=([A-Z0-9]{5})/i)||[])[1];
  if(!g && /[?&]resume=1/.test(location.search)){ let last = null; try{ last = localStorage.getItem('fw-lastgame'); }catch(e){} if(last && FW.net.available()){ location.hash = 'g='+last; return openOnline(last, false); } }
  if(g && FW.net.available()) return openOnline(g.toUpperCase(), false);
  setupScreen();
};
FW.app = app; FW.ui = {render, act, chooseSpace, showReveal, showEnd, confirmTurn, undo};
})();
