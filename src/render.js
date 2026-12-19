// Visual components: cubes, cards (CardCD template), board (ISS2 layout), rocket, hole tiles.
(function(){
const FW = globalThis.FW, R = FW.RES_INFO;
const H = () => FW.helpers;
const esc = t => String(t).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
FW.esc = esc;

// ---------- cube ----------
function cube(r, size=26){
  const c = R[r]; if(!c) return '';
  return `<svg class="cube" width="${size}" height="${size}" viewBox="0 0 40 40" aria-label="${c.name}"><path d="M20 3 L36 11 L20 19 L4 11 Z" fill="${c.top}"/><path d="M4 11 L20 19 L20 37 L4 29 Z" fill="${c.front}"/><path d="M36 11 L20 19 L20 37 L36 29 Z" fill="${c.side}"/><text x="12" y="29" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="12" fill="${c.ink}">${c.letter}</text></svg>`;
}
FW.cube = cube;
// Research = flask, Publicity = star: the same icons as the board tiles (icons.py), on a colored token disc.
const ICON_PATH = { R:'<path d="M9 3h6"></path><path d="M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"></path><path d="M7.5 15h9"></path>',
  P:'<path d="M12 3l2.6 5.6 6 .6-4.5 4 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.5-4 6-.6z"></path>' };
function token(kind, size=22){
  const bg = kind==='R' ? '#7B61C9' : '#E0B320', ink = kind==='R' ? '#FFFFFF' : '#2A2000';
  return `<svg class="tok" width="${size}" height="${size}" viewBox="0 0 24 24" aria-label="${kind==='R'?'Research':'Publicity'}"><circle cx="12" cy="12" r="11.5" fill="${bg}"/><g transform="translate(4.2 4.2) scale(0.65)" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${ICON_PATH[kind]}</g></svg>`;
}
FW.tokenIcon = token;
FW.costHTML = function(cost, size=20){
  const out = [];
  if(cost.R) for(let k=0;k<cost.R;k++) out.push(token('R',size));
  FW.RES.forEach(r => { const n = (cost[r]||0) + (cost.set||0); for(let k=0;k<n;k++) out.push(cube(r,size)); });
  return `<span class="cost">${out.join('')}</span>`;
};
// Wooden animal meeples (design thread meeples.json): dark under-copy outline, tinted fill, clipped grain + light gradient.
const MALIAS = {'red squirrel':'squirrel', monkey:'macaque'};   // meeples.json keeps the 'macaque' key for the monkey
let meepleDefsDone = false;
function meepleDefs(){
  if(meepleDefsDone || typeof document==='undefined' || !FW.MEEPLES) return; meepleDefsDone = true;
  const P = FW.MEEPLES.paths; let lines='';
  for(let i=0;i<9;i++){ const y=8+i*10.5, a=2.2+(i%3); lines += `<path d="M-5 ${y.toFixed(1)} C 20 ${(y-a).toFixed(1)}, 35 ${(y+a).toFixed(1)}, 55 ${y.toFixed(1)} S 85 ${(y-a).toFixed(1)}, 105 ${(y+a*.6).toFixed(1)}" stroke="#000" stroke-opacity="${(0.10+0.05*(i%2)).toFixed(2)}" stroke-width="${(1.1+0.5*(i%3)).toFixed(1)}" fill="none"/>`; }
  const d = document.createElementNS('http://www.w3.org/2000/svg','svg'); d.setAttribute('width','0'); d.setAttribute('height','0'); d.setAttribute('aria-hidden','true'); d.style.position='absolute';
  d.innerHTML = `<defs><linearGradient id="mgW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.22"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.22"/></linearGradient>
    <g id="mgrain">${lines}<rect width="100" height="100" fill="url(#mgW)"/></g>${Object.entries(P).map(([k,p])=>`<clipPath id="mc-${k}"><path d="${p}"/></clipPath>`).join('')}</defs>`;
  document.body.appendChild(d);
}
function meepleAnimal(color, animal){
  if(animal) return MALIAS[animal.toLowerCase()]||animal.toLowerCase();
  const c = FW.COLORS.find(x=>x.hex===color); return c ? (MALIAS[c.animal.toLowerCase()]||c.animal.toLowerCase()) : null;
}
function meeple(color, size=22, label='', animal){
  const a = meepleAnimal(color, animal); const d = a && FW.MEEPLES && FW.MEEPLES.paths[a];
  if(!d) return `<svg class="meeple" width="${size}" height="${size}" viewBox="0 0 24 24" aria-label="${esc(label)}"><path d="M12 2 a4 4 0 1 1 0 8 a4 4 0 1 1 0-8 Z M5 22 L7 12 Q12 9 17 12 L19 22 Z" fill="${color}" stroke="#0A1426" stroke-width="1.5"/></svg>`;
  meepleDefs();
  return `<svg class="meeple" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${esc(label)}"><path d="${d}" fill="#000" fill-opacity="0.4" stroke="#000" stroke-opacity="0.4" stroke-width="3" stroke-linejoin="round"/><path d="${d}" fill="${color}"/><g clip-path="url(#mc-${a})"><use href="#mgrain"/></g></svg>`;
}
// Ground Control token (Shawna's pick Dec 17, design gfx_gcmeeple.py option A): a wooden headset on a stand, player colour,
// same grain as the meeples. At 6 players the Ground Control player's tokens are silver (ui.js gcHex).
const GCH = c => `<path d="M26 100 L30 90 L70 90 L74 100 Z" fill="${c}"/><rect x="45" y="34" width="10" height="58" fill="${c}"/><path d="M24 52 A26 26 0 0 1 76 52" fill="none" stroke="${c}" stroke-width="10"/><rect x="14" y="46" width="20" height="32" rx="8" fill="${c}"/><rect x="66" y="46" width="20" height="32" rx="8" fill="${c}"/><path d="M24 74 Q26 90 40 88" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round"/>`;
let gchDefs = false;
function gcToken(color, size=22, label=''){
  meepleDefs();
  if(!gchDefs && typeof document!=='undefined'){ gchDefs = true; const d = document.createElementNS('http://www.w3.org/2000/svg','svg'); d.setAttribute('width','0'); d.setAttribute('height','0'); d.setAttribute('aria-hidden','true'); d.style.position='absolute'; d.innerHTML = `<defs><mask id="gch-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">${GCH('#fff')}</mask></defs>`; document.body.appendChild(d); }
  return `<span class="gctok" style="--pc:${color};width:${size}px;height:${size}px" title="${esc(label||'Ground Control token')}"><svg width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="${esc(label||'Ground Control token')}"><g transform="translate(1.5 1.5)" opacity="0.45">${GCH('#000')}</g>${GCH(color)}<g mask="url(#gch-mask)"><use href="#mgrain"/></g></svg></span>`;
}
FW.gcToken = gcToken;
FW.meeple = meeple;

// ---------- art ----------
function art(kind, key){
  const A = FW.ART || {};
  if(kind==='event'){ const sc = (A.byEvent||{})[key]; return (A.scenes||{})[sc] || ''; }
  return ((A[kind]||{})[key]) || '';
}

// ---------- event card (CardCD template: art + left resource strip) ----------
const SYS = {o2:{label:'O₂', where:'O₂ Regulator'}, h2o:{label:'H₂O', where:'H₂O Regulator'}, solar:{label:'Power', where:'a spacewalk'}};
function strip(value){
  const keys = FW.RES.filter(r=>value[r]);
  const segs = keys.map((k,ix)=>({k, n:value[k], first:ix===0}));
  const single = segs.length===1;
  return `<div class="strip">${segs.map(sg=>{ const c=R[sg.k]; return `<div class="seg" style="background:${c.spine};color:${c.spineInk};${sg.first?'':'border-top:3px solid #F4EFE6'}">
    ${cube(sg.k,34)}<span class="cnt">${sg.n}</span><span class="vname">${c.name.toUpperCase()}</span>
    ${single?`<div class="mirror">${cube(sg.k,34)}<span class="cnt">${sg.n}</span></div>`:''}</div>`; }).join('')}</div>`;
}
FW.eventCard = function(id, opts={}){
  const e = H().ev(id);
  let body = '';
  if(e.kind==='ongoing'){
    const sys = SYS[e.system];
    body = `<div class="bars"><div class="bar loss"><span>Every round</span><b>−${e.loss} ${sys.label}</b></div>
      <div class="bar fix"><span>Fix at<br>${sys.where}</span><span class="fixcost">${FW.RES.map(r=>Array(e.fix[r]||0).fill(cube(r,24)).join('')).join('')}</span></div></div>`;
  } else if(e.kind==='hole'){
    const h = FW.HOLES[e.hole];
    body = `<div class="bars"><div class="bar loss"><span>Opens hole ${e.hole}</span><b>−${h.loss} O₂ / round</b></div>
      <div class="bar fix"><span>Patch at<br>hole ${e.hole}</span><span class="fixcost">${FW.RES.map(r=>Array(h.cost[r]||0).fill(cube(r,22)).join('')).join('')}</span></div></div>`;
  } else {
    body = `<div class="effect">${esc(e.text)}</div>${e.hand==='nobel'?'<div class="handtag">Or trade in at the Control Panel</div>':e.hand?'<div class="handtag">Hand card • Control Panel</div>':''}`;
  }
  return `<div class="card event ${opts.cls||''}" data-card="${id}" style="${opts.style||''}">${strip(e.value)}
    <div class="main"><div class="art">${art('event', id)}</div>
      <div class="titles"><h3>${esc(e.title)}</h3>${e.flavor?`<p class="flavor">${esc(e.flavor)}</p>`:''}</div>
      ${body}</div></div>`;
};
FW.cardBack = function(opts={}){
  return `<div class="card back ${opts.cls||''}"><div class="backin"><span>FAREWELL</span><small>event</small></div></div>`;
};
FW.upgradeCard = function(id, s, p, opts={}){
  const u = H().upg(id); const c = H().upgradeCost(s,u,p);
  const text = (s.rules.C3 && u.textC3) ? u.textC3 : u.text;
  // cost icons, each marked as owned or still needed by the player being shown
  const need = {}; let have = 0, total = 0; const icons = [];
  const add = (kind, n, own) => { for(let k=0;k<n;k++){ const got = p ? k < own : true; total++; if(got) have++; else need[kind]=(need[kind]||0)+1;
    icons.push(`<span class="ci ${got?'':'need'}" title="${got?'Have':'Need'} ${kind==='R'?'Research':FW.RES_INFO[kind].name}">${kind==='R'?token('R',20):cube(kind,20)}</span>`); } };
  add('R', c.R, p ? p.R : 0);
  FW.RES.forEach(r => add(r, c.cubes[r]||0, p ? p.res[r] : 0));
  const ok = p ? have===total : false;
  const needTxt = Object.entries(need).map(([k,n])=>`${n} ${k==='R'?'Research':FW.RES_INFO[k].name}`).join(', ');
  const status = p ? `<div class="have ${ok?'ok':''}">${ok?`${esc(p.name)} can build this`:`${esc(p.name)} has ${have} of ${total} · needs ${needTxt}`}</div>` : '';
  // the real card face on top (Shawna, Dec 16: show what it actually looks like), then the full text and have/need
  // just the card itself (action tile + cost banner), shown big, with a have/need line under it (Shawna, Dec 16)
  return `<div class="card upgrade uface-card ${opts.cls||''} ${ok?'afford':''}" data-upg="${id}" title="${esc(u.name)}: ${esc(text)}">
    <div class="ufbig">${FW.upgFace(s, id)}</div>${status}</div>`;
};
FW.roleCard = function(id){
  const r = FW.ROLES.find(x=>x.id===id) || FW.ALIEN;
  // Hoarder (Shawna, Dec 19): picture the set, one of each element, labelled
  const eff = id==='hoarder' ? `<div class="effect hoard"><span>Collect sets. One set is one of each element:</span>
      <span class="hset">${FW.RES.map(x=>`<span class="hc">${cube(x,20)}<small>${esc(FW.RES_INFO[x].name)}</small></span>`).join('')}<b class="heq">= 1 set</b></span>
      <span class="hpts"><span>1 set <b>1 pt</b></span><span>2 sets <b>3 pts</b></span><span>3+ sets <b>5 pts</b></span></span><small>Scored at the end of the game.</small></div>` : `<div class="effect">${esc(r.text)}</div>`;
  return `<div class="card role" data-role="${esc(id)}"><div class="main"><div class="art">${art('roles', id)}</div><div class="kicker">Secret role</div><div class="titles"><h3>${esc(r.name)}</h3></div>${eff}</div></div>`;
};
FW.charCard = function(id){
  const r = FW.CHARACTERS.find(x=>x.id===id); if(!r) return '';
  return `<div class="card char"><div class="main"><div class="art">${art('chars', id)}</div><div class="kicker">Specialty</div><div class="titles"><h3>${esc(r.name)}</h3></div><div class="effect">${esc(r.text)}</div></div></div>`;
};

// ---------- board (port of iss2.py) ----------
const ZC = {life:'#2BB3A8', crew:'#F08A3C', sci:'#A08CF2', ops:'#6B97F7', ext:'#B4BDCB'};
const SP = {
 comm:['Comm Link','Send cards to Ground Control','ops'], cabin2:['Crew Cabin','Draw 2 event cards','crew'], cabin4:['Crew Cabin','Draw 4, keep 1','crew'],
 kitchen:['Kitchen','+3 Food','crew'], med:['Medical Center','+3 Health','crew'], rec:['Rec Room','Trade with one player','crew'],
 capsule:['Crew Capsule','Two crew lock a third in the Brig','ops'], o2:['O₂ Regulator','2 O → +3 O₂ · fix O₂ events','life'],
 h2o:['H₂O Regulator','2 H + 1 O → +3 H₂O · fix H₂O events','life'], reactor:['Nuclear Reactor','Trade any 3 cubes → 1 cube','life'],
 lab:['Laboratory','+1 Research','sci'], library:['Library','Research + Publicity → Paper','sci'], camera:['Video Camera','Take all Publicity here','sci'],
 control:['Control Panel','Build an upgrade or play a card','ops'], airlock:['Airlock','Bring a partner, spacewalk next round','ext'],
 walk:['Space Walk','Fix solar arrays · +1 Research, Publicity, cube','ext'], supply:['Docking Bay','Unload the docked rocket','ops']
};
const UPG_AT = {o2:['o2reg','scrubbers'], h2o:['h2oreg'], walk:['solar','wind'], supply:['efficiency','recycler'], reactor:['reactor'], lab:['lab'], kitchen:['plants'], airlock:['airlock'], cabin2:['staffing']};
FW.UPG_AT = UPG_AT;
function minis(s, key){
  const list = (UPG_AT[key]||[]).filter(u=>s.upgrades.includes(u)); if(!list.length) return '';   // only built upgrades get a mark (Shawna, Dec 16)
  const B7 = FW.BOARD7||{}; return `<div class="minis">${list.map(u=>{ const built = s.upgrades.includes(u); const U = H().upg(u); return `<span class="mini7 ${built?'built':''}" data-upgrade="${u}" title="${esc(U?U.name:u)}${built?' (built)':''}">${(built?B7.upBuilt:B7.up)||''}</span>`; }).join('')}</div>`;
}
const LAYOUT = { capsule:[645,112], lab:[645,232], control:[645,352], cabin2:[645,560], cabin4:[645,680], supply:[585,835,225],
  library:[475,232], camera:[475,352], med:[815,232], comm:[815,352], airlock:[985,352], walk:[985,560,220,'solar'],
  o2:[405,560,220,'o2'], h2o:[405,690,220,'h2o'], kitchen:[815,560], rec:[815,680], reactor:[815,800] };
const HATCH = {1:[600,220], 2:[940,220], 3:[940,690], 4:[770,782]};
FW.LAYOUT = LAYOUT;

function stars(){ let o=''; for(let i=1;i<70;i++) o+=`<circle cx="${(i*137)%1400}" cy="${(i*311)%1000}" r="${0.8+(i%3)*0.4}" fill="#6F86AD"/>`; return o; }
function arr(x,y,w,h){ let l=''; for(let i=1;i<8;i++) l+=`<line x1="${x}" y1="${y+i*h/8}" x2="${x+w}" y2="${y+i*h/8}" stroke="#3E5F94" stroke-width="1"/>`; return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#1D3A66"/>${l}<line x1="${x+w/2}" y1="${y}" x2="${x+w/2}" y2="${y+h}" stroke="#3E5F94" stroke-width="1"/>`; }
const BOARD_SVG = `<svg class="bg" width="1400" height="1000" viewBox="0 0 1400 1000" aria-hidden="true">${stars()}<!-- iss7 -->
<circle cx="700" cy="2400" r="1520" fill="#0F2A4A"/><circle cx="700" cy="2400" r="1520" fill="none" stroke="#2E6DB0" stroke-width="3" opacity="0.7"/>
${arr(205,300,70,195)}${arr(290,300,70,195)}${arr(205,541,70,195)}${arr(290,541,70,195)}${arr(1230,300,70,195)}${arr(1315,300,70,195)}${arr(1230,541,70,195)}${arr(1315,541,70,195)}
<rect x="460" y="262" width="520" height="36" rx="18" fill="#26385A"/><rect x="400" y="607" width="580" height="36" rx="18" fill="#26385A"/>
<rect x="698" y="104" width="44" height="790" rx="22" fill="#26385A"/><rect x="190" y="509" width="1200" height="18" rx="4" fill="#3A4A66"/>
</svg>`;

function slotHTML(s, sp, kindColor){
  if(sp==='rec'){
    const occ = H().occupants(s, 'rec');
    return `<div class="recoval" style="border-color:${kindColor}">${occ.length?occ.map(o=>{ const p=s.players[o.player]; return o.kind==='robot'?robotIcon(24):meeple(FW.COLORS.find(c=>c.id===p.color).hex,20,p.name); }).join(''):'<span>any number of crew</span>'}</div>`;
  }
  const occ = sp==='walk' ? (s.board.walk||[]) : sp==='airlock' ? s.airlock : H().occupants(s, sp);
  const n = sp==='walk' ? 2 : sp==='airlock' ? Math.max(2, occ.length) : H().slotsFor(s, sp);
  let out = '';
  for(let k=0;k<n;k++){
    const o = occ[k];
    if(o){ const p = s.players[o.player]; const col = FW.COLORS.find(c=>c.id===p.color).hex;
      const al = '';
      out += `<div class="slot filled ${al?'al':''}" title="${esc(p.name)}" style="--oc:${o.kind==='robot'?'#9AA0A8':col}">${o.kind==='robot'?robotIcon(24):meeple(col,20,p.name)}${al}</div>`; }
    else { const extra = (sp==='lab'||sp==='med'||sp==='library') && k>=1 && !(sp==='lab'&&k===1&&s.players.length<4&&s.upgrades.includes('lab')) ; out += `<div class="slot" style="border-color:${kindColor}"></div>`; }
  }
  // Airlock (Shawna, Dec 19): say whether its tokens went in this round (they wait) or last round (they can spacewalk now)
  if(sp==='airlock' && occ.length){ const now = `${s.phase}.${s.round}`, newN = occ.filter(o=>o.since===now).length, oldN = occ.length-newN;
    out += `<span class="alnote">${oldN?`<i class="altag ready" title="Entered last round: can spacewalk now">${newN?oldN+' ':''}ready to walk</i>`:''}${newN?`<i class="altag wait" title="Entered this round: spacewalk next round">${oldN?newN+' ':''}in this round</i>`:''}</span>`; }
  return out;
}
// Robot meeple (Shawna, Dec 16): cool robot shape, but WOODEN like the animal meeples (one chunky cuttable
// silhouette, natural wood with grain, details burned in rather than painted)
const RR = (x,y,w,h,r) => `M${x+r} ${y}H${x+w-r}A${r} ${r} 0 0 1 ${x+w} ${y+r}V${y+h-r}A${r} ${r} 0 0 1 ${x+w-r} ${y+h}H${x+r}A${r} ${r} 0 0 1 ${x} ${y+h-r}V${y+r}A${r} ${r} 0 0 1 ${x+r} ${y}Z`;
const ROBOT_D = [`M50 3a7 7 0 1 1 0 14a7 7 0 1 1 0-14Z`, RR(45,13,10,12,2), RR(25,22,50,29,10), RR(17,29,11,15,4), RR(72,29,11,15,4),
  RR(21,52,58,30,8), RR(9,55,15,23,6), RR(76,55,15,23,6), RR(15,81,70,17,8)].join(' ');
let robotDefs = false;
function robotIcon(size){
  if(!robotDefs && typeof document!=='undefined'){ robotDefs = true; meepleDefs();
    const d = document.createElementNS('http://www.w3.org/2000/svg','svg'); d.setAttribute('width','0'); d.setAttribute('height','0'); d.setAttribute('aria-hidden','true'); d.style.position='absolute';
    d.innerHTML = `<defs><clipPath id="mc-robot"><path d="${ROBOT_D}"/></clipPath></defs>`; document.body.appendChild(d); }
  const burn = '#2A2E35';
  return `<svg class="meeple robotmp" width="${size}" height="${size}" viewBox="0 0 100 100" role="img" aria-label="Robot"><path d="${ROBOT_D}" fill="#000" fill-opacity="0.4" stroke="#000" stroke-opacity="0.4" stroke-width="3" stroke-linejoin="round"/><path d="${ROBOT_D}" fill="#9AA0A8"/><g clip-path="url(#mc-robot)"><use href="#mgrain"/></g>
    <g fill="none" stroke="${burn}" stroke-opacity=".75" stroke-width="2.6" stroke-linecap="round"><path d="${RR(33,30,34,13,6)}"/><path d="${RR(34,59,32,15,4)}"/><path d="M27 89.5H73"/></g>
    <g fill="${burn}" fill-opacity=".8"><circle cx="43" cy="36.5" r="3.6"/><circle cx="57" cy="36.5" r="3.6"/><circle cx="42" cy="66.5" r="3"/><circle cx="50" cy="66.5" r="3"/><circle cx="58" cy="66.5" r="3"/><circle cx="50" cy="10" r="2.6"/></g></svg>`; }
FW.robotIcon = robotIcon;

function stackHTML(s, sys, color){
  const cards = s.stacks[sys];
  if(!cards.length) return `<div class="stack empty" style="border-color:${color};color:${color}">ONGOING<br>EVENTS</div>`;
  const total = cards.reduce((a,id)=>a+H().ev(id).loss,0);
  return `<div class="stack" data-stack="${sys}" title="Tap to see">${cards.slice(-3).map((id,k)=>`<div class="mini" style="top:${k*7}px">−${H().ev(id).loss}</div>`).join('')}<span class="stot">−${total}/rd</span></div>`;
}
function tile(s, key, x, y, w, stack){
  const B = (FW.BOARD7||{}).spaces||{}; const b = B[key];
  const isSpace = true;
  const closed = s.flags && s.flags.closed && s.flags.closed[key];
  const now = `${s.phase}.${s.round}`;
  const extra = '';   // Dec 19: each airlock token now carries its own "in this round" / "ready to walk" tag
  const acc = key==='o2' && s.accrue.o2 ? ` +${s.accrue.o2}C waiting` : key==='kitchen' && s.accrue.kitchen.O ? ` +${s.accrue.kitchen.O}O waiting` : key==='walk' && s.accrue.walk ? ` +${s.accrue.walk}H waiting` : key==='supply' && s.accrue.supply ? ` +${s.accrue.supply}Al waiting` : key==='camera' ? ` ${s.camera} Publicity here` : '';
  if(!b){
    const [name, eff, z] = SP[key]; const c = ZC[z];
    return `<div class="tile ${isSpace?'space':''} ${closed?'closed':''}" data-space="${isSpace?key:''}" style="left:${x}px;top:${y}px;width:${w||150}px">
    <div class="band" style="background:${c}"></div>
    <div class="tin"><div class="tcol"><span class="tname">${name}</span><span class="teff">${eff}${acc?`<b class="acc">${acc}</b>`:''}</span>
    <div class="slots">${slotHTML(s,key,c)}</div>${extra}</div>${stack?stackHTML(s,stack,c):''}</div>${closed?'<div class="closedtag">Closed this round</div>':''}</div>`;
  }
  const c = b.color;
  const expOff = key==='capsule' && s.rules && s.rules.C2;
  const D = key==='supply' && (FW.BOARD7||{}).dock;
  const dockStyle = D ? `;height:${D.h}px;clip-path:path('${D.d}');border:none;border-radius:0;--dockpad:${D.padL}px` : '';
  const dockEdge = D ? `<svg class="dockedge" width="${D.w}" height="${D.h}" style="position:absolute;left:${x}px;top:${y}px;overflow:visible;pointer-events:none" aria-hidden="true"><path d="${D.d}" fill="none" stroke="#2B3F63" stroke-width="2"/></svg>` : '';
  return `<div class="tile t7 ${isSpace?'space':''} ${closed?'closed':''} ${expOff?'expoff':''} ${D?'dock':''}" data-space="${isSpace?key:''}" data-tile="${key}" style="left:${x}px;top:${y}px;width:${w||150}px${dockStyle}"${D?` data-dock="nose-cutout"`:''}>${b.scene}
    <div class="band" style="background:${c}"></div>
    <div class="tin"><div class="tcol"><div class="thead"><span class="ticon" style="background:${c}">${b.icon}</span><span class="tname">${esc(b.name)}</span></div>
    <div class="formula">${b.formula}</div>${acc?`<b class="acc">${acc}</b>`:''}
    <div class="slots">${slotHTML(s,key,c)}${minis(s,key)}</div>${extra}</div>${stack?stackHTML(s,stack,c):''}</div>${closed?'<div class="closedtag">Closed this round</div>':''}${expOff?'<div class="closedtag exptag">Alien expansion only</div>':''}</div>` + dockEdge;
}
function tracks(s){
  const names = [['food','Food'],['power','Power'],['o2','O₂'],['h2o','H₂O']];
  return `<div class="tracks"><span class="lbl">LIFE SUPPORT</span><div class="tcols">${names.map(([k,nm])=>{
    let cells=''; for(let v=20;v>=1;v--){ const cls = v>12?'g':v>5?'o':'r'; cells += `<div class="tc ${cls} ${s.tracks[k]===v?'on':''}">${s.tracks[k]===v?`<span class="mark">${v}</span>`:v}</div>`; }
    return `<div class="tcolumn" data-track="${k}"><div class="th" title="${nm}">${(FW.BOARD7&&FW.BOARD7.tracks[k])||nm}</div>${cells}<div class="tc z ${s.tracks[k]===0?'on':''}">☠</div></div>`; }).join('')}</div>
    <div class="legend"><span><b class="o">6–12</b> −1 health each round</span><span><b class="r">1–5</b> −2 health each round</span></div></div>`;
}
function money(v){ return v<=0 ? '$0' : v>=10 ? `$${(v/10).toFixed(1).replace('.0','')}B` : `$${v*100}M`; }
FW.money = money;
FW.fundingTrack = function(s){
  const goals = FW.goals(s);
  const max = Math.max(12, goals[2]+1, s.funding+1);
  let fund=''; for(let v=0; v<=Math.min(max,15); v++){ const gi = goals.indexOf(v); const g = gi>=0;
    fund += `<div class="fc ${g?'goal':''} ${s.funding===v?'on':''} ${s.funding>v?'past':''}" title="${money(v)}${g?` (Phase ${['I','II','III'][gi]} goal)`:''}">${s.funding===v?'<span class="now">NOW</span>':''}${money(v)}${g?`<small>Goal ${['I','II','III'][gi]}</small>`:''}</div>`; }
  return `<div class="fund">${fund}</div><div class="fgoals">${[1,2,3].map(ph=>`<span class="${s.phase===ph?'now':''}">Phase ${['I','II','III'][ph-1]} goal <b>${money(goals[ph-1])}</b></span>`).join('')}</div>`;
};
FW.phasePips = s => timeline(s);
function timeline(s){
  const goals = FW.goals(s);
  const blocks = [1,2,3].map(ph=>`<div class="phase ${s.phase===ph?'now':''}"><span class="pn">Phase ${['I','II','III'][ph-1]}</span><span class="rl">Rounds</span><div class="pips">${[1,2,3].map(rd=>{ const done = ph<s.phase||(ph===s.phase&&rd<s.round), cur = ph===s.phase&&rd===s.round; return `<div class="pip ${done?'done':''} ${cur?'cur':''}" title="Phase ${ph}, round ${rd}${cur?' (now)':done?' (done)':''}">${rd}</div>`; }).join('')}</div></div>`).join('');
  const max = Math.max(12, goals[2]+1, s.funding+1);
  let fund=''; for(let v=0; v<=Math.min(max,15); v++){ const gi = goals.indexOf(v); const g = gi>=0;
    fund += `<div class="fc ${g?'goal':''} ${s.funding===v?'on':''} ${s.funding>v?'past':''}" title="${money(v)}${g?` (Phase ${['I','II','III'][gi]} goal)`:''}">${s.funding===v?'<span class="now">NOW</span>':''}${money(v)}${g?`<small>Goal ${['I','II','III'][gi]}</small>`:''}</div>`; }
  return `<div class="phases">${blocks}</div>`;
}
function rocketSmall(){ return `<svg width="26" height="49" viewBox="0 0 26 50" aria-label="Rocket"><path d="M13 1 Q22 10 22 22 L22 38 L4 38 L4 22 Q4 10 13 1 Z" fill="#F4F1EA"/><path d="M4 30 L0 44 L4 40 Z M22 30 L26 44 L22 40 Z" fill="#F08A3C"/><rect x="8" y="17" width="10" height="12" rx="2" fill="#1E2A44"/><path d="M9 38 L13 49 L17 38 Z" fill="#FFB45C"/></svg>`; }
FW.rocketSmallSVG = () => rocketSmall();
// The movable rocket piece (design icons.ROCKET, real size at 2 px/mm): nose up, 4x5 cargo slots, food well.
function rocketPiece(s, cls='', RR){
  const R0 = RR || (FW.BOARD7||{}).rocket; if(!R0) return '';
  // Improved Rocket built: the bigger piece (same footprint, 25 squares) replaces the standard one (Shawna, Dec 19)
  const R = H().capacity(s) > 20 && R0.big ? Object.assign({}, R0, R0.big) : R0;
  const cubes = []; FW.RES.forEach(r=>{ for(let k=0;k<(s.rocket.cargo[r]||0);k++) cubes.push(r); });
  const x0 = R.x0!=null ? R.x0 : R.W/2 - 2*R.slot;
  let slots = '';
  for(let i=0;i<R.cols*R.rows && i<cubes.length;i++){ const cx = x0 + (i%R.cols)*R.slot, cy = R.cargoTop + Math.floor(i/R.cols)*R.slot;
    slots += `<span class="rslot" style="left:${cx.toFixed(1)}px;top:${cy.toFixed(1)}px;width:${R.slot.toFixed(1)}px;height:${R.slot.toFixed(1)}px">${cube(cubes[i], Math.round(R.cube+2))}</span>`; }
  const food = s.rocket.food ? `<span class="rfood" style="left:${(R.W/2+2*(R0.slot||R.slot)-22).toFixed(1)}px;top:${(R.foodTop+R.food/2-8).toFixed(1)}px">×${s.rocket.food}</span>` : '';
  return `<div class="rpiece ${cls}" style="width:${R.W}px;height:${R.H}px" title="Rocket: ${H().rocketLoad(s)}/${H().capacity(s)} cubes${s.rocket.food?`, ${s.rocket.food} food`:''}">${R.art||''}${slots}${food}</div>`;
}
FW.rocketPiece = rocketPiece;
// Starting player marker (Shawna, Dec 19): a little astronaut token with a 1 on its chest, kept beside that player
FW.startToken = function(size=30){
  return `<svg class="starttok" width="${size}" height="${Math.round(size*1.2)}" viewBox="0 0 30 36" role="img" aria-label="Starting player"><title>Starting player</title>
    <path d="M7 35 V24 Q7 17 15 17 Q23 17 23 24 V35 Z" fill="#F4F1EA" stroke="#2A2140" stroke-width="1.6"/>
    <rect x="3.5" y="24" width="4.5" height="9" rx="2.2" fill="#F4F1EA" stroke="#2A2140" stroke-width="1.4"/><rect x="22" y="24" width="4.5" height="9" rx="2.2" fill="#F4F1EA" stroke="#2A2140" stroke-width="1.4"/>
    <circle cx="15" cy="10" r="8.6" fill="#F4F1EA" stroke="#2A2140" stroke-width="1.6"/><rect x="9" y="6.5" width="12" height="7" rx="3.5" fill="#2B3F63"/><path d="M11 8.2 h3" stroke="#8FB4FF" stroke-width="1.3" stroke-linecap="round"/>
    <circle cx="15" cy="27.5" r="5.6" fill="#F2C14E" stroke="#2A2140" stroke-width="1.2"/><text x="15" y="31.2" text-anchor="middle" font-family="Inter, sans-serif" font-weight="900" font-size="10" fill="#2A2140">1</text></svg>`;
};
function pads(s){
  // Spot 3 on the station: the rocket lies on its side, nose in the Docking Bay cutout. Spots 1 and 2 are on Ground Control.
  const D = (FW.BOARD7||{}).dock, R = (FW.BOARD7||{}).rocket; if(!D || !R) return '';
  const [x,y] = LAYOUT.supply, tx = x + D.L, ty = y + D.h/2;
  const tail = tx - R.H, fly = `<svg width="1400" height="1000" style="position:absolute;left:0;top:0;pointer-events:none" aria-hidden="true"><path d="M0 ${(ty-70).toFixed(0)} C${(tail*0.45).toFixed(0)} ${(ty-70).toFixed(0)} ${(tail-120).toFixed(0)} ${ty.toFixed(0)} ${(tail-10).toFixed(0)} ${ty.toFixed(0)}" fill="none" stroke="#6B97F7" stroke-width="2.5" stroke-dasharray="7 6"/><path d="M${(tail-18).toFixed(0)} ${(ty-6).toFixed(0)} L${(tail-6).toFixed(0)} ${ty.toFixed(0)} L${(tail-18).toFixed(0)} ${(ty+6).toFixed(0)} Z" fill="#6B97F7"/></svg><div class="flylabel" style="left:14px;top:${(ty-92).toFixed(0)}px">FROM GROUND CONTROL · LAUNCH PAD</div>`;
  if(s.rocket.pos===3) return fly + `<div class="rspot docked" data-rocket-spot="3" style="left:${(tx-R.H/2-R.W/2+(R.tip||0)).toFixed(1)}px;top:${(ty-R.H/2).toFixed(1)}px;transform:rotate(90deg)">${rocketPiece(s)}</div>`;
  return fly + `<div class="rspot" data-rocket-spot="3" style="left:${(tx-R.H).toFixed(1)}px;top:${(ty-R.W/2).toFixed(1)}px">${D.slot}</div>`;
}
function arrowDown(x,y,h,c='#7B61C9'){ return `<svg class="aarrow" width="24" height="${h}" style="position:absolute;left:${x-12}px;top:${y}px" aria-hidden="true"><line x1="12" y1="0" x2="12" y2="${h-10}" stroke="${c}" stroke-width="3" stroke-dasharray="6 4"/><path d="M4 ${h-12} L12 ${h} L20 ${h-12} Z" fill="${c}"/></svg>`; }
function hatch(s, n, x, y){
  const open = s.holes[n]; const occ = H().occupants(s,'hole'+n);
  if(!open) return `<div class="hatch closed" style="left:${x}px;top:${y}px" title="Hole ${n} (sealed)">${n}</div>`;
  const h = FW.HOLES[n];
  const dy = FW.BOARD8 ? ({1:-40,2:-40,3:-66,4:18})[n] : -34;   // keep the breach box off room names
  return `<div class="hatch open space" data-space="hole${n}" style="left:${x-36}px;top:${y+dy}px"><span class="bk">BREACH ${n}</span><b>−${h.loss} O₂</b><span class="every">every round</span><span class="fx">Fix ${Object.entries(h.cost).map(([k,v])=>v+' '+k).join(' + ')}</span>${occ.length?'<div class="hocc">patched</div>':''}</div>`;
}
function boardLegend(s){
  const B = FW.BOARD7; if(!B) return '';
  const alien = s && s.rules && !s.rules.C2;   // Brig symbol only with the Alien expansion
  return `<div class="b7legend" data-nosym><div class="lg-p">${B.purposes.map(p=>`<span><i style="background:${p.color}"></i>${esc(p.text)}</span>`).join('')}</div>
    <div class="lg-i">${B.legend.filter(l=>alien || !/brig/i.test(l.text)).map(l=>`<span>${l.icon}${esc(l.text)}</span>`).join('')}</div></div>`;
}
FW.boardHTML7 = function(s){
  let tiles = '';
  for(const [k,v] of Object.entries(LAYOUT)){ if(k==='capsule' && s.rules && s.rules.C2) continue;   // Crew Capsule + Brig only with the Alien expansion
    tiles += tile(s, k, v[0], v[1], v[2], v[3]); }
  const brig = s.brig ? `<div class="brig" style="left:802px;top:120px">Brig: ${meeple(FW.COLORS.find(c=>c.id===s.players[s.brig.player].color).hex,18)} ${esc(s.players[s.brig.player].name)}</div>` : '';
  const dead = s.players.reduce((a,p)=>a+p.dead,0), home = s.players.reduce((a,p)=>a+p.sentHome,0);
  return `<div class="board" style="width:1400px;height:1000px">${BOARD_SVG}
    <div class="brand"><span>FAREWELL</span><small>Space station</small></div>
    ${tracks(s)}${tiles}${arrowDown(1060,468,88)}${pads(s)}
    ${[1,2,3,4].map(n=>hatch(s,n,HATCH[n][0],HATCH[n][1])).join('')}${brig}
    ${boardLegend(s)}
    <div class="lost" style="left:1160px;top:905px"><div>Dead<b>${dead}</b></div><div>Sent home<b>${home}</b></div></div>
  </div>`;
};

// ---------- Station board BoardISS8 (Shawna picked it Dec 16): every room is one card, colored by what it gives ----------
const LANE_UPG = {o2:['o2reg','scrubbers'], h2o:['h2oreg'], walk:['solar','wind']};
const UPG_BONUS = {o2reg:'+2 O₂', h2oreg:'+2 H₂O', solar:'+3 Power', scrubbers:'+1 C', wind:'+1 H'};
const LANE_OF = {o2:['o2','O₂'], h2o:['h2o','H₂O'], walk:['solar','Power']};
// upgraded action text (design upf): 'set' replaces the room's formula, 'add' prints a bonus line under it
FW.upFormulaFor = (u,b)=>upFormula(u,b);
function upFormula(ups, base){ const U = FW.BOARD8.upf||{}; const set = ups.map(u=>(U[u]||{}).set).find(Boolean); return set || base || ''; }
function upAdds(ups){ const U = FW.BOARD8.upf||{}; const a = ups.map(u=>(U[u]||{}).add).filter(Boolean); return a.length ? `<div class="upadd">${a.join('')}</div>` : ''; }
const ROOM_OF_UPG = {}; Object.entries(UPG_AT).forEach(([k,l])=>{ if(!LANE_UPG[k]) l.forEach(u=>ROOM_OF_UPG[u]=k); });
const GC_UPG = {advert:'lobby', supplychain:null};
const ACC_UPG = {plants:'O', recycler:'Al', scrubbers:'C', wind:'H'};
// The ONE face of an upgrade card (Shawna, Dec 16): a picture of the action tile it becomes, plus a cost banner.
// Room upgrades = the room tile as upgraded (scene, name, upgraded action, worker spots); lane / Ground Control / hand
// upgrades = the card that lies in the lane. Real card size 89x63.5 mm = 178x127 here; everything fits inside it.
FW.upgFace = function(s, id, side='left'){
  const U = H().upg(id); if(!U) return '';
  const c = H().upgradeCost(s, U, null);
  const banner = `<div class="ufban"><span>Cost</span>${FW.costHTML(Object.assign({R:c.R}, c.cubes), 13)}</div>`;
  const room = ROOM_OF_UPG[id];
  // Improved Rocket (Shawna, Dec 19): the card is a new physical rocket, same footprint with 25 cargo squares; no Docking Bay text
  if(id==='rocket'){ const R = ((FW.BOARD8||{}).rocket||{}).big ? FW.BOARD8.rocket : null;
    const k = 62/R.W;   // lying on its side, about 115 x 62 px on the card
    const pic = R ? `<div class="ufrk" style="width:${(R.H*k).toFixed(1)}px;height:${(R.W*k).toFixed(1)}px"><div style="position:absolute;left:0;top:0;width:${R.W}px;height:${R.H}px;transform-origin:0 0;transform:translate(0,${(R.W*k).toFixed(1)}px) rotate(-90deg) scale(${k.toFixed(3)})">${R.big.art}</div></div>` : '';
    return `<div class="uface rocketup" data-upgrade="${id}" style="--rc:#9B86E0"><div class="ufband"></div>${pic}
      <div class="ltxt"><span class="ust">UPGRADE · NEW ROCKET</span><b>${esc(U.name)}</b><small>Swap in the big rocket: 25 squares, not 20.</small></div>${banner}</div>`; }
  if(room){ const B8 = FW.BOARD8, g = B8.spaces[room], b = ((FW.BOARD7||{}).spaces||{})[room]||{};
    const fake = Object.assign({}, s, {board:{}, airlock:[], upgrades:(s.upgrades||[]).concat(id)});
    const n = room==='airlock' ? 2 : H().slotsFor(fake, room);
    const acc = ACC_UPG[id] ? `<div class="ufacc">↻ +1 ${cube(ACC_UPG[id],12)} each round</div>` : '';
    return `<div class="uface room" data-upgrade="${id}" style="--rc:${g.color}"><div class="ufscn">${g.sceneUp||g.scene||''}</div><div class="ufband"></div>
      <div class="ufbody"><div class="ufhead"><span class="ufic">${b.icon||''}</span><b>${esc(U.name)}</b></div>
      <div class="formula">${upFormula([id], b.formula)}</div>${upAdds([id])}${acc}
      <div class="ufspots">${'<i></i>'.repeat(Math.max(1,n))}</div></div>${banner}</div>`; }
  const text = (s.rules && s.rules.C3 && U.textC3) ? U.textC3 : U.text;
  const bonus = UPG_BONUS[id] || {advert:'×2 ★', patch:'1 hole', supplychain:(s.rules&&s.rules.C3)?'Food ×3':'+1 color'}[id] || '';
  const laneKey = ['o2','h2o','walk'].find(k=>LANE_UPG[k].includes(id));
  const col = laneKey ? FW.BOARD8.lanes[laneKey].color : '#9B86E0';
  return `<div class="uface lane" data-upgrade="${id}" style="--rc:${col}"><div class="ufband"></div><div class="lstrip" style="${side}:5px"><div class="lb grn">${esc(bonus)}</div></div>
    <div class="ltxt" style="${side==='left'?'right':'left'}:8px"><span class="ust">${id==='patch'?'UPGRADE · KEEP IN HAND':'UPGRADE · STAYS'}</span><b>${esc(U.name)}</b><small>${esc(text)}</small></div>${banner}</div>`;
};
function tile8(s, key, r){
  const b = ((FW.BOARD7||{}).spaces||{})[key] || {}, g = FW.BOARD8.spaces[key]; const c = g.color;
  const closed = s.flags && s.flags.closed && s.flags.closed[key];
  const now = `${s.phase}.${s.round}`;
  const extra = '';   // Dec 19: each airlock token now carries its own "in this round" / "ready to walk" tag
  // things that pile up on a room every round get a clear "each round" chip (Shawna, Dec 16: Video Camera)
  const ACCR = {camera:['camera','P',s.camera], o2:['scrubbers','C',s.accrue.o2], kitchen:['plants','O',s.accrue.kitchen.O], walk:['wind','H',s.accrue.walk], supply:['recycler','Al',s.accrue.supply]}[key];
  const ar = ACCR && (ACCR[0]==='camera' || s.upgrades.includes(ACCR[0])) ? ACCR : null;
  const acc = '';
  // Shawna (Dec 19): what piles up is a big picture with ×N on it, so it's obvious at a glance
  const accr = ar ? `<div class="accbig" title="${ar[2]||0} ${ar[1]==='P'?'Publicity':ar[1]} waiting here. +1 collects at the end of every round; whoever takes this room takes them all"><span class="abig">${ar[1]==='P'?token('P',30):cube(ar[1],28)}<b>×${ar[2]||0}</b></span><small><span class="cyc" aria-hidden="true">↻</span> +1 each round</small></div>` : '';
  const expOff = key==='capsule' && s.rules && s.rules.C2;
  const D = key==='supply' && FW.BOARD8.dock; const pad = D ? D.padL : 0;
  // a built action upgrade is a violet card lying over its room (design BoardISS8): same action, plus its bonus
  const ups = LANE_UPG[key] ? [] : (UPG_AT[key]||[]).filter(u=>s.upgrades.includes(u));
  const upgd = ups.length>0;
  const merged = false;
  const upTag = upgd ? upAdds(ups) : '';

  const st = `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px` + (D ? `;clip-path:path('${D.d}');border:none;border-radius:0;--dockpad:${pad+8}px` : '');
  const edge = D ? `<svg class="dockedge" width="${r.w}" height="${r.h}" style="position:absolute;left:${r.x}px;top:${r.y}px;overflow:visible;pointer-events:none" aria-hidden="true"><path d="${D.d}" fill="none" stroke="#2B3F63" stroke-width="2"/></svg>` : '';
  return `<div class="tile t7 t8 space ${closed?'closed':''} ${expOff?'expoff':''} ${D?'dock':''} ${upgd?'upgd':''}" data-space="${key}" data-tile="${key}" style="${st}"${D?' data-dock="nose-cutout"':''}>
    <div class="scn" style="left:${pad}px">${upgd&&g.sceneUp?g.sceneUp:g.scene}</div><div class="band" style="background:${c}"></div>
    <div class="tin"><div class="tcol"><div class="thead"><span class="ticon" style="background:${upgd?'#7B61C9':c}">${b.icon||''}</span><span class="tname" ${upgd?`title="${ups.map(u=>esc(H().upg(u).name+': '+H().upg(u).text)).join(' / ')}"`:''}>${upgd?(ups.length>1?esc(b.name||key)+` <small class="upn">×${ups.length}</small>`:esc(H().upg(ups[0]).name)):esc(b.name||key)}</span></div>
    <div class="formula">${upFormula(ups, b.formula)}</div>${upTag}${extra}</div></div>
    <div class="spots8" style="left:${pad+8}px"><div class="slots">${slotHTML(s,key,c)}</div>${minis(s,key)}</div>${accr}
    ${closed?'<div class="closedtag">Closed this round</div>':''}${expOff?'<div class="closedtag exptag">Alien expansion only</div>':''}</div>` + edge;
}
function laneCard(x, y, z, strip, inner, cls){
  return `<div class="lcard ${cls}" style="left:${x.toFixed(1)}px;top:${y}px;z-index:${z}">${inner(strip)}</div>`;
}
function laneHTML(s, key){
  const B8 = FW.BOARD8, L = B8.lanes[key], r = B8.rooms[key], [sk, word] = LANE_OF[key];
  const left = L.dir==='left', col = L.color, CW = L.w, CH = L.h;
  const ups = (LANE_UPG[key]||[]).filter(u=>s.upgrades.includes(u));
  const items = ups.map(u=>({u})).concat(s.stacks[sk].map(id=>({id})));
  const n = items.length, avail = left ? L.first_x - 190 : (B8.W - 6) - (L.first_x + CW);
  const step = n>1 ? Math.min(L.step, avail/(n-1)) : L.step;
  const base = L.first_x, ss = left ? 'right' : 'left', far = left ? 'left' : 'right', near = left ? 'right' : 'left';
  const tx = left ? base + CW - L.length : base;
  let out = `<div class="lanebed" style="left:${tx}px;top:${L.y}px;width:${L.length}px;height:${CH}px;border-color:${col};border-${far}:none;border-top-${near}-radius:8px;border-bottom-${near}-radius:8px;-webkit-mask-image:linear-gradient(to ${far},#000 0,#000 37%,transparent 100%);mask-image:linear-gradient(to ${far},#000 0,#000 37%,transparent 100%)"></div>`;
  for(let i=0;i<3;i++){ const cx = left ? base-26-i*22 : base+CW+8+i*22; out += `<div class="chev" style="left:${cx}px;top:${L.y+CH/2-20}px;color:${col};opacity:${(0.8-0.25*i).toFixed(2)}">${left?'‹':'›'}</div>`; }
  const jx = left ? r.x-10 : r.x+r.w;
  out += `<div class="plug" style="left:${jx}px;top:${r.y+r.h/2-14}px;background:${col}"></div>`;
  let cards = '';
  items.forEach((it,i)=>{ const x = left ? base - i*step : base + i*step;
    if(it.u){ const U = H().upg(it.u);
      cards += `<div class="lplace" style="left:${x.toFixed(1)}px;top:${L.y}px;z-index:${2+i}">${FW.upgFace(s, it.u, ss)}</div>`;
    } else { const e = H().ev(it.id); const fx = Object.entries(e.fix||{}).flatMap(([k,v])=>Array(v).fill(k)).map(k=>cube(k,13)).join('');
      cards += `<div class="lcard ev" data-card="${it.id}" style="left:${x.toFixed(1)}px;top:${L.y}px;z-index:${2+i}"><div class="lstrip" style="${ss}:5px"><div class="lb loss">−${e.loss} ${word}</div><div class="lb fix">${fx}</div></div><div class="ltxt" style="${ss==='right'?'left':'right'}:10px"><b class="et">${esc(e.title)}</b></div></div>`; }
  });
  const loss = H().trackLoss(s, sk==='solar'?'power':sk);
  const tag = s.stacks[sk].length ? `<div class="lanetag" style="${left?`left:${base}px;text-align:right`:`left:${base}px`};top:${L.y+CH+5}px;width:${CW}px;color:${col}">${s.stacks[sk].length} ongoing · −${loss} ${word} each round</div>` : '';
  return `<div class="lane8" ${s.stacks[sk].length?`data-stack="${sk}" title="Tap to see the ongoing events"`:''}>${out}${cards}</div>${tag}`;
}
function moduleFrame(key){
  const r = FW.BOARD8.rooms[key], col = FW.BOARD8.lanes[key].color;
  return `<div class="mframe" style="left:${r.x-8}px;top:${r.y-8}px;width:${r.w+16}px;height:${r.h+16}px;border-color:${col}"></div>`;
}
function pads8(s){
  const B8 = FW.BOARD8, D = B8.dock, R = B8.rocket, r = B8.rooms.supply; if(!D || !R) return '';
  const tx = r.x + D.L, ty = r.y + r.h/2, tail = tx - R.H;
  const fly = `<svg width="${B8.W}" height="${B8.H}" style="position:absolute;left:0;top:0;pointer-events:none" aria-hidden="true"><path d="M0 ${(ty-50).toFixed(0)} C${(tail*0.45).toFixed(0)} ${(ty-50).toFixed(0)}, ${(tail-60).toFixed(0)} ${ty.toFixed(0)}, ${(tail-10).toFixed(0)} ${ty.toFixed(0)}" fill="none" stroke="#6B97F7" stroke-width="2.5" stroke-dasharray="7 6"/><path d="M${(tail-18).toFixed(0)} ${(ty-6).toFixed(0)} L${(tail-6).toFixed(0)} ${ty.toFixed(0)} L${(tail-18).toFixed(0)} ${(ty+6).toFixed(0)} Z" fill="#6B97F7"/></svg><div class="flylabel" style="left:14px;top:${(ty-34).toFixed(0)}px;width:170px">FROM GROUND CONTROL<br>LAUNCH PAD</div>`;
  if(s.rocket.pos===3) return fly + `<div class="rspot docked" data-rocket-spot="3" style="left:${(tx-R.H/2-R.W/2+(R.tip||0)).toFixed(1)}px;top:${(ty-R.H/2).toFixed(1)}px;transform:rotate(90deg)">${rocketPiece(s,'',R)}</div>`;
  return fly + `<div class="rspot" data-rocket-spot="3" style="left:${(tx-R.H).toFixed(1)}px;top:${(ty-R.W/2).toFixed(1)}px">${D.slot}</div>`;
}
function legend8(s){
  const B = FW.BOARD7, B8 = FW.BOARD8; if(!B) return '';
  const alien = s && s.rules && !s.rules.C2;
  return `<div class="b8legend" data-nosym><div class="lg-g"><span class="lgh">ROOMS BY WHAT THEY GIVE</span>${B8.groups.map(g=>`<span><i style="background:${g.color}">${g.icon}</i>${esc(g.text)}</span>`).join('')}</div></div>
    <div class="b8legend icons" data-nosym><div class="lg-e"><span class="lgh">ELEMENTS (CUBES)</span>${FW.RES.map(k=>`<span>${cube(k,18)}${esc(FW.RES_INFO[k].name)}</span>`).join('')}</div><div class="lg-i">${B.legend.filter(l=>alien || !/brig/i.test(l.text)).map(l=>`<span>${l.icon}${esc(l.text)}</span>`).join('')}</div></div>`;
}
FW.boardHTML = function(s){
  const B8 = FW.BOARD8; if(!B8) return FW.boardHTML7(s);
  const R = B8.rooms, alien = s.rules && !s.rules.C2;
  let rooms = '';
  for(const k of Object.keys(R)){ if(k==='airlock'||k==='walk'||k==='o2'||k==='h2o') continue; rooms += tile8(s, k, R[k]); }
  if(alien) rooms += tile8(s, 'capsule', {x:1126, y:643, w:R.lab.w, h:R.lab.h});
  const E = B8.eva, A = R.airlock, Wk = R.walk;
  const eva = `<div class="eva" style="left:${E.x}px;top:${E.y}px;width:${E.w}px;height:${E.h}px;background:${E.fill};border-color:${E.color}"></div>`
    + moduleFrame('walk') + `<div class="eva line" style="left:${E.x}px;top:${E.y}px;width:${E.w}px;height:${E.h}px;border-color:${E.color}"></div>`
    + tile8(s,'airlock',A) + tile8(s,'walk',Wk)
    + `<div class="evarrow" style="left:${A.x+A.w-4}px;top:${A.y+A.h/2-16}px;width:${Wk.x-A.x-A.w+8}px">${B8.arrow}</div>`
    + `<div class="evacap" style="left:${A.x}px;top:${A.y+A.h+10}px;width:${Wk.x+Wk.w-A.x}px">Airlock this round → Space Walk next round</div>`;
  const brig = s.brig ? `<div class="brig" style="left:1126px;top:778px">Brig: ${meeple(FW.COLORS.find(c=>c.id===s.players[s.brig.player].color).hex,18)} ${esc(s.players[s.brig.player].name)}</div>` : '';
  const dead = s.players.reduce((a,p)=>a+p.dead,0), home = s.players.reduce((a,p)=>a+p.sentHome,0);
  const hs = B8.hatches;
  return `<div class="board b8" style="width:${B8.W}px;height:${B8.H}px">${B8.bg}
    <div class="brand8" style="left:${R.comm.x}px">FAREWELL <small>Space station</small></div>
    ${tracks(s)}
    ${laneHTML(s,'o2')}${laneHTML(s,'h2o')}${laneHTML(s,'walk')}
    ${moduleFrame('o2')}${moduleFrame('h2o')}${tile8(s,'o2',R.o2)}${tile8(s,'h2o',R.h2o)}
    ${eva}${rooms}${pads8(s)}
    ${[1,2,3,4].map(n=>hatch(s,n,hs[n][0],hs[n][1])).join('')}${brig}
    ${legend8(s)}
    <div class="lost" style="left:${B8.W-20-208}px;top:${B8.H-18-64}px"><div>Dead<b>${dead}</b></div><div>Sent home<b>${home}</b></div></div>
  </div>`;
};
FW.boardSize = () => FW.BOARD8 ? [FW.BOARD8.W, FW.BOARD8.H] : [1400, 1000];

// ---------- rocket piece (RocketPiece2) ----------
FW.rocketHTML = function(s){
  const cap = H().capacity(s); const load = []; FW.RES.forEach(r=>{ for(let k=0;k<(s.rocket.cargo[r]||0);k++) load.push(r); });
  const cols = 4, rows = Math.ceil(cap/cols);
  let cells = '';
  for(let k=0;k<cap;k++){ const r=Math.floor(k/cols), c=k%cols; const x=62+c*34, y=190+r*34; const cubeR = load[k];
    cells += cubeR ? `<g transform="translate(${x},${y})"><rect width="28" height="28" rx="6" fill="${FW.RES_INFO[cubeR].front}" stroke="#1E2A44" stroke-width="2"/><text x="14" y="19" text-anchor="middle" font-family="Inter" font-weight="800" font-size="11" fill="${FW.RES_INFO[cubeR].ink}">${FW.RES_INFO[cubeR].letter}</text></g>` : `<rect x="${x}" y="${y}" width="28" height="28" rx="6" fill="#FFFFFF" stroke="#1E2A44" stroke-width="2"/>`; }
  const bayH = 8 + rows*34; const fy = 182+bayH+12;
  const h = fy + 90 + 90;
  return `<svg class="rocket" viewBox="0 0 260 ${h}" aria-label="Rocket: ${load.length} of ${cap} cubes, ${s.rocket.food} food">
<path d="M130 8 C 196 60, 214 130, 214 180 L46 180 C 46 130, 64 60, 130 8 Z" fill="#F4F1EA" stroke="#1E2A44" stroke-width="3"/>
<circle cx="130" cy="110" r="26" fill="#0F2A4A" stroke="#1E2A44" stroke-width="3"/><circle cx="130" cy="110" r="14" fill="#6B97F7"/>
<rect x="46" y="176" width="168" height="${fy+90-176+6}" fill="#F4F1EA" stroke="#1E2A44" stroke-width="3"/>
<rect x="54" y="182" width="152" height="${bayH}" rx="10" fill="#E4E9F2" stroke="#1E2A44" stroke-width="2"/>${cells}
<rect x="54" y="${fy}" width="152" height="80" rx="10" fill="#FCEBDD" stroke="#C8611F" stroke-width="2"/>
<text x="130" y="${fy+30}" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="16" fill="#6B300B">FOOD BAY ×${s.rocket.food}</text>
<text x="130" y="${fy+52}" text-anchor="middle" font-family="Inter, sans-serif" font-size="11" fill="#6B300B">each token = ${(s.rules.C3&&s.upgrades.includes('supplychain'))?3:2}× players</text>
<rect x="46" y="${fy+90}" width="168" height="10" fill="#F08A3C"/>
<path d="M46 ${fy+14} L6 ${fy+114} L6 ${fy+144} L46 ${fy+104} Z" fill="#F08A3C" stroke="#1E2A44" stroke-width="3"/>
<path d="M214 ${fy+14} L254 ${fy+114} L254 ${fy+144} L214 ${fy+104} Z" fill="#F08A3C" stroke="#1E2A44" stroke-width="3"/>
<path d="M90 ${fy+100} L170 ${fy+100} L156 ${fy+132} L104 ${fy+132} Z" fill="#3A4A66" stroke="#1E2A44" stroke-width="3"/>
<path d="M108 ${fy+134} L130 ${fy+176} L152 ${fy+134} Z" fill="#FFB45C"/></svg>`;
};
})();
