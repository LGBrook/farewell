// Farewell rules engine. Pure state machine: state is plain JSON, every move is a plain object.
// The same engine will drive the online / turn-by-turn version later.
(function(){
const FW = globalThis.FW;
const RES = FW.RES;
const TRACKS = ['food','power','o2','h2o'];
const TRACK_NAME = {food:'Food',power:'Power',o2:'O₂',h2o:'H₂O'};
const clone = o => JSON.parse(JSON.stringify(o));
const ev = id => FW.EVENTS[id-1];
const upg = id => FW.UPGRADES.find(u=>u.id===id);

// ---------- random (seeded, serializable) ----------
function rnd(s){ let t = s.rng = (s.rng + 0x6D2B79F5) >>> 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
function shuffle(s, a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(rnd(s)*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

// ---------- small helpers ----------
const sumVals = o => Object.values(o||{}).reduce((a,b)=>a+b,0);
function log(s, text, kind){ s.log.push({r:`${s.phase}.${s.round}`, text, kind:kind||'info'}); if(s.log.length>400) s.log.shift(); }
function rule(s, id){ return !!s.rules[id]; }
function alivePlayers(s){ return s.players.filter(p=>tokensOwned(s,p)>0); }
function tokensOwned(s,p){ if(p.gcSeat) return 0;   // C12: the Ground Control player has no crew tokens
  return Math.max(0, 2 + (s.upgrades.includes('staffing')?1:0) - p.dead - p.sentHome); }
function pname(s,i){ return s.players[i].name; }
function clampTrack(v){ return Math.max(0, Math.min(20, v)); }
function hasCubes(p, cost){ return RES.every(r => (p.res[r]||0) >= (cost[r]||0)); }
function payCubes(p, cost){ RES.forEach(r => p.res[r] -= (cost[r]||0)); }
function addCubes(p, gain){ RES.forEach(r => p.res[r] = (p.res[r]||0) + (gain[r]||0)); }
function cubeStr(c){ return Object.entries(c).filter(([k,v])=>v).map(([k,v])=>`${v} ${k}`).join(' + ') || 'nothing'; }
function drawCard(s){
  if(!s.deck.length){ s.deck = shuffle(s, s.discard.splice(0)); log(s,'The event deck was reshuffled.'); }
  return s.deck.pop();
}
const UNLOAD_PICK = 3;   // cubes per pick when unloading (rulebook: 2)
function capacity(s){ return 20 + (s.upgrades.includes('rocket')?5:0); }
function rocketLoad(s){ return sumVals(s.rocket.cargo); }
function goal(s, phase){ return FW.goals(s)[phase-1]; }
function engineerDiscountOk(p){ return p.character==='engineer'; }

// Cost of an upgrade for a player, with C4 and Engineer applied. Returns {R, cubes:{...}}
function upgradeCost(s, u, p, omit){
  const base = (rule(s,'C4') && u.costC4) ? u.costC4 : u.cost;
  const cubes = {}; RES.forEach(r=>cubes[r]=(base[r]||0) + (base.set||0));
  if(p && p.character==='engineer' && omit && cubes[omit]>0) cubes[omit]--;
  const R = rule(s,'C10') ? Math.max(1, (base.R||0)-1) : (base.R||0);   // C10 (Dec 17): 1 less Research, minimum 1
  return {R, cubes};
}

// ---------- spaces ----------
// Station spaces (astronaut or robot tokens) and Ground Control spaces (Ground Control token).
const STATION = ['capsule','lab','control','library','camera','med','comm','airlock','cabin2','cabin4','supply','kitchen','rec','reactor','o2','h2o','hole1','hole2','hole3','hole4'];
const NEIGHBORS = { // board adjacency, for Petty Squabbles
  capsule:['lab'], lab:['capsule','control','library','med'], control:['lab','camera','comm'], library:['lab','camera'],
  camera:['control','library'], med:['lab','comm'], comm:['control','med','airlock'], airlock:['comm'],
  cabin2:['cabin4','kitchen','o2'], cabin4:['cabin2','supply','rec','h2o'], supply:['cabin4','reactor'], kitchen:['cabin2','rec'],
  rec:['kitchen','cabin4','reactor'], reactor:['supply','rec'], o2:['h2o','cabin2'], h2o:['o2','cabin4'],
  hole1:[], hole2:[], hole3:[], hole4:[]
};
function gcSpaces(s){
  const a = ['lobby','food','robot','draw1','launch'];
  if(rule(s,'C3')) a.push('load'); else a.push('res_O','res_H','res_C','res_Al','res_Au');
  return a;
}
FW.SPACE_INFO = {
  capsule:{name:'Crew Capsule', text:'When two players are both here, the second may lock a third player’s token in the Brig. It is sent home at phase end.'},
  lab:{name:'Laboratory', text:'Take 1 Research.'},
  control:{name:'Control Panel', text:'Build a face-up upgrade, or activate an event card from your hand.'},
  library:{name:'Library', text:'Trade each Research + Publicity pair for 1 published paper.'},
  camera:{name:'Video Camera', text:'Take all Publicity collected here.'},
  med:{name:'Medical Center', text:'Gain 3 health.'},
  comm:{name:'Comm Link', text:'Send cards to Ground Control as orders, and Research or Publicity for lobbying.'},
  airlock:{name:'Airlock', text:'Bring a partner in. Next round either of you may spacewalk (or leave and act elsewhere).'},
  cabin2:{name:'Bunk Room', text:'Draw 2 event cards.'},
  cabin4:{name:'Private Quarters', text:'Draw 4 event cards, keep 1 and discard the rest.'},
  supply:{name:'Docking Bay', text:'Unload the docked rocket. You take 3 cubes, then everyone takes 3 in turn until it is empty.'},
  kitchen:{name:'Kitchen', text:'+3 Food.'},
  rec:{name:'Rec Room', text:'Offer a trade of cubes, Research, Publicity and cards to one other player. They accept or decline. Any number of players can use the Rec Room.'},
  reactor:{name:'Nuclear Reactor', text:'Trade any 3 cubes for 1 cube of any type, as often as you like.'},
  o2:{name:'O₂ Regulator', text:'Fix O₂ events by paying their cost, and/or pay 2 O for +3 O₂.'},
  h2o:{name:'H₂O Regulator', text:'Fix H₂O events by paying their cost, and/or pay 2 H + 1 O for +3 H₂O.'},
  hole1:{name:'Hole 1', text:'Patch it: 1 Al + 1 C.'}, hole2:{name:'Hole 2', text:'Patch it: 2 Al + 1 C.'},
  hole3:{name:'Hole 3', text:'Patch it: 3 Al + 2 C.'}, hole4:{name:'Hole 4', text:'Patch it: 3 Al + 1 C.'},
  lobby:{name:'Lobby Congress', text:'+$100M funding for each Research or Publicity sent to Ground Control.'},
  food:{name:'Food Shipment', text:'Put 1 food token on the rocket (worth 2 Food per player).'},
  robot:{name:'Robot Control', text:'Take the robot. From next round it is an extra station token for you until the phase ends.'},
  draw1:{name:'Draw 1 Card', text:'Draw 1 event card straight into the orders pile.'},
  launch:{name:'Launch', text:'Launch the loaded rocket to the launch pad. It docks at the Docking Bay at the end of the round.'},
  load:{name:'Load', text:'Choose which order cards to load onto the rocket (as many as fit).'},
  res_O:{name:'Load O', text:'Load every order card showing O onto the rocket (cards with two elements load whole).'},
  res_H:{name:'Load H', text:'Load every order card showing H onto the rocket (cards with two elements load whole).'},
  res_C:{name:'Load C', text:'Load every order card showing C onto the rocket (cards with two elements load whole).'},
  res_Al:{name:'Load Al', text:'Load every order card showing Al onto the rocket (cards with two elements load whole).'},
  res_Au:{name:'Load Au', text:'Load every order card showing Au onto the rocket (cards with two elements load whole).'}
};
function slotsFor(s, sp){
  const n = s.players.length;
  if(sp==='rec') return 99;   // no limit: shared lounge
  if(sp==='capsule' || sp==='airlock') return 2;
  if(sp==='lab') return (n>=4?2:1) + (s.upgrades.includes('lab')?1:0);
  if(sp==='med' || sp==='library') return n>=4?2:1;
  return 1;
}
function occupants(s, sp){ return s.board[sp] || []; }

// ---------- setup ----------
FW.newGame = function(opts){
  const rules = {}; FW.RULES.forEach(r => rules[r.id] = !!(opts.rules||{})[r.id]);
  rules.C1 = true; // base game always
  const s = {
    version:1, walkV: [2,3].includes(opts.walkV) ? opts.walkV : 1, fixV: opts.fixV===1 ? 1 : 0, rng:(opts.seed>>>0) || ((Date.now()*2654435761)>>>0), rules, difficulty: opts.difficulty||'normal',
    phase:1, round:1, step:'events', startPlayer:0, turn:0, log:[], over:null,
    tracks:{}, funding:0, deck:[], discard:[], orders:[], gcSupply:{R:0,P:0},
    upgradeDeck:[], upgradeRow:[], upgrades:[], patchCards:{},
    stacks:{o2:[],h2o:[],solar:[]}, holes:{1:false,2:false,3:false,4:false},
    rocket:{pos:1, cargo:{}, food:0, waitingFood:0}, board:{}, airlock:[], brig:null,
    robot:{holder:null, ready:false, usedThisRound:false, takenRound:null},
    camera:1, accrue:{o2:0, kitchen:{food:0,O:0}, walk:0, supply:0},
    flags:{}, submissions:{}, revealed:[], queue:[], players:[], history:0, wishes:{}, walk:null
  };
  const d = FW.DIFFICULTY[s.difficulty];
  TRACKS.forEach(t => s.tracks[t] = d.startTrack);
  s.deck = shuffle(s, FW.EVENTS.map(e=>e.id));
  s.upgradeDeck = shuffle(s, FW.UPGRADES.map(u=>u.id));
  s.upgradeRow = s.upgradeDeck.splice(0,4);
  const roles = shuffle(s, FW.ROLES.filter(r=>!(rules.C2 && r.id==='coward')).map(r=>r.id));
  const chars = shuffle(s, FW.CHARACTERS.map(c=>c.id));
  s.players = opts.players.map((pp,i)=>({
    name: pp.name, color: pp.color, role: roles[i % roles.length], character: rules.C7 ? chars[i] : null,
    res:{C:1,H:1,O:1,Al:1,Au:1}, R:1, P:1, papers:0, health:d.startHealth, maxHealth:d.startHealth,
    hand:[], dead:0, sentHome:0, upgradesBuilt:0, repairs:0, spacewalks:0,
    phaseBonus:0, fluNext:false, round:null
  }));
  // C12 (Dec 17): at 6 players the 6th seat is the Ground Control player
  if(rules.C12 && s.players.length===6){ s.gcSeat = 5; Object.assign(s.players[5], {gcSeat:true, role:null, character:null, res:{C:0,H:0,O:0,Al:0,Au:0}, R:0, P:0}); s.stats = {docks:0}; }
  s.players.forEach(p => { if(!p.gcSeat) for(let k=0;k<3;k++) p.hand.push(drawCard(s)); });
  s.startPlayer = Math.floor(rnd(s)*(s.players.length - (s.gcSeat!=null?1:0)));
  log(s, `New game: ${s.players.length} players, ${d.name} difficulty. ${pname(s,s.startPlayer)} starts.`);
  beginRound(s);
  return s;
};

// ---------- round flow ----------
function beginRound(s){
  s.step = 'events'; s.flags = {closed:{}}; s.submissions = {}; s.revealed = [];
  s.board = {};
  // draw
  s.players.forEach(p => { if(tokensOwned(s,p)>0){ const n = p.character==='physicist'?2:1; for(let k=0;k<n;k++) p.hand.push(drawCard(s)); } });
  log(s, `Phase ${s.phase}, round ${s.round} begins. Everyone draws.`, 'phase');
  checkSubmissionsDone(s);
}
function needsSubmission(s, i){ const p=s.players[i]; return tokensOwned(s,p)>0 && p.hand.length>0 && !(i in s.submissions); }
function checkSubmissionsDone(s){
  if(s.queue.length) return;
  if(s.step!=='events') return;
  if(s.players.some((p,i)=>needsSubmission(s,i))) return;
  revealEvents(s);
}
function revealEvents(s){
  const pool = Object.values(s.submissions).filter(x=>x);
  if(rule(s,'C9')){ shuffle(s, pool); pool.unshift(drawCard(s)); }   // C9: the deck card always comes up first (Dec 17)
  else { pool.push(drawCard(s)); shuffle(s, pool); }
  const n = FW.eventsPerRound(s);
  const shown = pool.slice(0, n), unused = pool.slice(n);
  s.discard.push(...unused);
  s.revealed = shown;
  s.flags.roundTokenDelta = 0;
  log(s, `Events revealed: ${shown.map(id=>ev(id).title).join(', ')}.`, 'event');
  // Shawna (Dec 19): the app shows the station as it was before the flip, then plays each card's effect in turn;
  // evfx keeps a small picture of the board before and after every card (display only, no effect on play)
  s.evfx = {key:`${s.phase}.${s.round}`, pre:evSnap(s), steps:[]};
  shown.forEach(id => { const L = s.log.length; resolveEvent(s, id); s.evfx.steps.push({id, text:s.log.slice(L).map(l=>l.text).join(' '), snap:evSnap(s)}); });
  s.step = 'actions';
  setupActions(s);
}
function evSnap(s){
  return {tracks:Object.assign({}, s.tracks), funding:s.funding, holes:Object.assign({}, s.holes),
    stacks:{o2:s.stacks.o2.slice(), h2o:s.stacks.h2o.slice(), solar:s.stacks.solar.slice()},
    closed:Object.assign({}, s.flags.closed), robot:Object.assign({}, s.robot), upgradeRow:s.upgradeRow.slice(),
    players:s.players.map(p=>({health:p.health, R:p.R, P:p.P}))};
}
function resolveEvent(s, id){
  const e = ev(id);
  if(e.kind==='ongoing'){ s.stacks[e.system].push(id); log(s, `${e.title}: ${TRACK_NAME[e.system==='solar'?'power':e.system]} -${e.loss} every round until fixed.`, 'bad'); return; }
  if(e.kind==='hole'){
    if(s.holes[e.hole]) log(s, `${e.title}: hole ${e.hole} is already open.`, 'bad');
    else { s.holes[e.hole] = true; log(s, `${e.title}: hole ${e.hole} opens (O₂ -${FW.HOLES[e.hole].loss} every round).`, 'bad'); }
    s.discard.push(id); return;
  }
  s.discard.push(id);
  const [kind, a, b] = e.effect.split(':');
  const alive = s.players.map((p,i)=>i).filter(i=>tokensOwned(s,s.players[i])>0);
  switch(kind){
    case 'close': s.flags.closed[a] = true; log(s, `${e.title}: ${FW.SPACE_INFO[a].name} is closed this round.`, 'bad'); break;
    case 'robotHome': s.robot = {holder:null, ready:false, usedThisRound:false, takenRound:null}; log(s, `${e.title}: the robot returns to its dock.`, 'bad'); break;
    case 'allExtraToken': s.flags.roundTokenDelta = (s.flags.roundTokenDelta||0)+1; log(s, `${e.title}: everyone gets an extra token this round.`, 'good'); break;
    case 'allLoseToken': s.flags.roundTokenDelta = (s.flags.roundTokenDelta||0)-1; log(s, `${e.title}: everyone loses a token this round.`, 'bad'); break;
    case 'funding': s.funding = Math.max(0, s.funding + (+a)); log(s, `${e.title}: funding ${+a>0?'+':''}${+a*100}M.`, +a>0?'good':'bad'); break;
    case 'rocketStuck': s.flags.rocketStuck = true; log(s, `${e.title}: the rocket will not move this round.`, 'bad'); break;
    case 'track': changeTrack(s, a, +b, e.title); break;
    case 'halve': { const v=s.tracks[a]; s.tracks[a] = Math.ceil(v/2); log(s, `${e.title}: ${TRACK_NAME[a]} ${v} → ${s.tracks[a]}.`, 'bad'); checkZero(s,a,v); break; }
    case 'eachHealth': alive.forEach(i => healthChange(s, i, +a)); log(s, `${e.title}: everyone ${+a>0?'gains':'loses'} ${Math.abs(+a)} health.`, +a>0?'good':'bad'); break;
    case 'eachResearch': alive.forEach(i => s.players[i].R++); log(s, `${e.title}: everyone takes 1 Research.`, 'good'); break;
    case 'eachLoseResearch': alive.forEach(i => s.players[i].R = Math.max(0, s.players[i].R-1)); log(s, `${e.title}: everyone loses 1 Research.`, 'bad'); break;
    case 'allPublicity': alive.forEach(i => s.players[i].P++); log(s, `${e.title}: everyone gets 1 Publicity.`, 'good'); break;
    case 'eachGainCube': alive.forEach(i => s.queue.push({type:'gainCube', player:i, why:e.title})); break;
    case 'eachLoseCube': alive.forEach(i => { if(sumVals(s.players[i].res)>0) s.queue.push({type:'loseCube', player:i, why:e.title}); }); break;
    case 'eachDiscard2': alive.forEach(i => { const p=s.players[i]; if(p.hand.length>2) s.queue.push({type:'discard', player:i, count:2, why:e.title, private:true}); else if(p.hand.length){ s.discard.push(...p.hand.splice(0)); } }); log(s, `${e.title}: everyone discards 2 cards.`, 'bad'); break;
    case 'squabbles': s.flags.squabbles = true; log(s, s.fixV>=1 ? `${e.title}: nobody may share an action space with another player this round.` : `${e.title}: no one may use a space next to another player’s token this round.`, 'bad'); break;
    case 'airlockBroken': s.flags.closed.airlock = true; s.flags.airlockBroken = true; if(s.airlock.length){ log(s, `${e.title}: everyone in the airlock is pulled out and loses that token this round.`, 'bad'); s.airlock = []; } else log(s, `${e.title}: the airlock is closed this round.`, 'bad'); break;
    case 'newUpgrades': { const fresh = s.upgradeDeck.splice(0,4); if(fresh.length){ s.upgradeDeck.push(...s.upgradeRow); s.upgradeRow = fresh; } log(s, `${e.title}: 4 new upgrades are on offer.`, 'good'); break; }
    case 'surge': s.flags.surgeFor = s.gcSeat!=null ? s.gcSeat : s.startPlayer; log(s, `${e.title}: ${pname(s,s.flags.surgeFor)} gets an extra Ground Control action this round.`, 'good'); break;
    case 'innovate': if(activeCards(s).length) s.queue.push({type:'innovate', player:s.gcSeat!=null ? s.gcSeat : s.startPlayer, why:e.title}); break;
  }
}
function activeCards(s){ return [...s.stacks.o2, ...s.stacks.h2o, ...s.stacks.solar]; }
function changeTrack(s, t, d, why){
  const before = s.tracks[t]; s.tracks[t] = clampTrack(before + d);
  if(why) log(s, `${why}: ${TRACK_NAME[t]} ${d>0?'+':''}${d} (${s.tracks[t]}).`, d>0?'good':'bad');
  checkZero(s, t, before);
}
function checkZero(s, t, before){
  if(before>0 && s.tracks[t]===0){
    log(s, `${TRACK_NAME[t]} has run out! Every player permanently loses a token.`, 'bad');
    s.players.forEach(p => { if(tokensOwned(s,p)>0){ p.dead++; p.health = p.maxHealth; } });
  }
}
function healthChange(s, i, d){
  const p = s.players[i]; if(tokensOwned(s,p)<=0) return;
  p.health = Math.min(p.maxHealth, p.health + d);
  if(p.health<=0){ p.dead++; p.health = p.maxHealth; log(s, `${p.name} has lost a crew member to poor health.`, 'bad'); }
}

function setupActions(s){
  const delta = s.flags.roundTokenDelta||0;
  s.players.forEach((p,i)=>{
    const owned = tokensOwned(s,p);
    const inAir = s.airlock.filter(a=>a.player===i && a.kind==='astro').length;
    const inBrig = (s.brig && s.brig.player===i) ? 1 : 0;
    let astro = owned - inAir - inBrig;
    if(owned>0){
      if(p.health<=1) astro -= 1; // paralyzed
      if(p.character==='commander' && s.round===1) astro += 1;
      astro += p.phaseBonus + delta;
    }
    astro = Math.max(0, astro);
    if(p.gcSeat){ p.round = {astro:0, gc:4 + (s.flags.surgeFor===i?1:0), robot:(s.robot.holder===i && s.robot.ready)?1:0, air:0, placedAny:false}; return; }
    p.round = {astro, gc: owned>0 && s.gcSeat==null ? 1 : 0, robot: (s.robot.holder===i && s.robot.ready) ? 1 : 0, air: inAir, placedAny:false};
    if(s.flags.surgeFor===i && owned>0) p.round.gc++;
    if(p.fluNext && astro>0){ p.round.astro--; p.fluNext=false; occupy(s,'med',i,'astro'); healthChange(s,i,3); log(s, `${p.name} spends a token in the Medical Center with space flu (+3 health).`); }
  });
  if(s.robot.holder!=null && s.robot.ready) s.robot.usedThisRound = false;
  s.turn = s.startPlayer;
  advanceTurnIfNeeded(s, true);
}
function tokensLeft(s,i){ const r=s.players[i].round; return r ? r.astro + r.gc + r.robot + r.air : 0; }
function advanceTurnIfNeeded(s, initial){
  if(s.queue.length) return;
  if(s.step!=='actions') return;
  const n = s.players.length;
  if(!initial && s.extraTurn==null) s.turn = (s.turn+1)%n;
  if(s.extraTurn!=null){ s.turn = s.extraTurn; s.extraTurn = null; if(tokensLeft(s,s.turn)>0) return; }
  for(let k=0;k<n;k++){ const i=(s.turn+k)%n; if(tokensLeft(s,i)>0){ s.turn=i; pruneTokens(s,i); if(tokensLeft(s,i)>0) return; } }
  endActions(s);
}

// A token with no open space is returned automatically, so the game never waits on it.
function pruneTokens(s, i){
  const r = s.players[i].round; if(!r) return;
  const names = {gc:'Ground Control token', astro:'astronaut', robot:'robot'};
  ['gc','astro','robot'].forEach(k=>{ if(r[k]>0 && !FW.availableSpaces(s,i,k).length){ log(s, `${pname(s,i)} has no open space for their ${names[k]}${r[k]>1?'s':''}, so ${r[k]>1?'they return':'it returns'} unused.`); r[k]=0; } });
}
function occupy(s, sp, player, kind){ (s.board[sp] = s.board[sp]||[]).push({player, kind}); }

// Which spaces can this player use with this token kind right now
FW.availableSpaces = function(s, i, kind){
  if(s.step!=='actions' || s.turn!==i || s.queue.length) return [];
  const p = s.players[i], r = p.round; if(!r) return [];
  if(kind==='air'){ return (r.air>0 && !s.flags.airlockBroken) ? ['spacewalk','exit'] : []; }
  if(kind==='gc' && r.gc<=0) return [];
  if(kind==='astro' && r.astro<=0) return [];
  if(kind==='robot' && r.robot<=0) return [];
  return (kind==='gc' ? gcSpaces(s) : STATION).filter(sp=>!spaceWhy(s,sp,i,kind));
};
// Why a space cannot be used (null = it can). Shown in red on hover.
FW.spaceWhy = function(s, sp, i, kind){
  if(s.step!=='actions') return 'Spaces are used during the Actions step.';
  const isGC = gcSpaces(s).includes(sp) || ['launch','load','res_O','res_H','res_C','res_Al','res_Au'].includes(sp);
  if(kind==null) kind = isGC ? 'gc' : 'astro';
  if(isGC && kind!=='gc') return 'Ground Control spaces take your Ground Control token.';
  if(!isGC && kind==='gc') return 'Your Ground Control token only goes on Ground Control.';
  return spaceWhy(s, sp, i, kind);
};
const fmtNeed = (p, cost) => RES.filter(r=>(cost[r]||0)>(p.res[r]||0)).map(r=>`${cost[r]} ${r} (you have ${p.res[r]||0})`).join(', ');
function canGive(pl, x){ return RES.every(rr=>(pl.res[rr]||0)>=(x[rr]||0)) && pl.R>=(x.R||0) && pl.P>=(x.P||0); }
function spaceWhy(s, sp, i, kind){
  const p = s.players[i];
  if(s.flags.closed[sp]) return 'Closed this round by an event.';
  if(sp==='capsule' && rule(s,'C2')) return 'The Crew Capsule is part of the Alien expansion.';
  if(sp.startsWith('hole')){ if(!s.holes[+sp.slice(4)]) return 'This hatch is sealed.'; }
  if(occupants(s,sp).length >= slotsFor(s,sp)) return 'Full.';
  // Petty Squabbles. Games from Dec 19 on (fixV 1, Shawna after game A944M): you can't share an action space with another
  // player this round. Older games keep the first version (no space next to another player's token).
  if(s.flags.squabbles && s.fixV>=1){
    if(occupants(s,sp).some(o=>o.player!==i)) return 'Petty Squabbles: someone else is already on this action this round.';
  } else if(s.flags.squabbles && STATION.includes(sp)){
    const near = NEIGHBORS[sp]||[];
    if(near.some(n=>occupants(s,n).some(o=>o.player!==i))) return 'Petty Squabbles: another player is in a room next door.';
  }
  switch(sp){
    case 'supply': if(s.rocket.pos!==3) return 'The rocket is not docked at the Docking Bay.'; break;
    case 'airlock':
      if(kind==='robot') return 'The robot cannot use the Airlock.';
      if(occupants(s,'walk').length) return 'Someone is on a spacewalk this round.';
      if(s.airlock.some(a=>a.player===i)) return 'You already have a token in the Airlock.';
      if(s.airlock.length && !s.upgrades.includes('airlock')) return 'The Airlock is occupied.';
      if(p.character!=='pilot' && !airlockPartners(s,i).length) return 'No other player has a free astronaut to bring along.';
      break;
    case 'capsule': if(occupants(s,sp).some(o=>o.player===i)) return 'You are already in the Crew Capsule.'; break;
    case 'library': {
      const ok = p.character==='liaison' ? (p.R+p.P>=2) : (p.R>=1 && p.P>=1);
      if(!ok) return `Needs 1 Research + 1 Publicity (you have ${p.R} Research, ${p.P} Publicity).`; break; }
    case 'reactor': { const rate = (s.upgrades.includes('reactor') || p.character==='chemist') ? 2 : 3; if(sumVals(p.res)<rate) return `Needs ${rate} cubes to trade (you have ${sumVals(p.res)}).`; break; }
    case 'o2': case 'h2o': {
      const conv = sp==='o2' ? {O:2} : {H:2,O:1};
      const fix = s.stacks[sp].some(id=>hasCubes(p, fixCost(p, ev(id).fix)));
      if(!fix && !hasCubes(p,conv)) return `Needs ${fmtNeed(p,conv)}${s.stacks[sp].length?' or the cubes to fix one of its events':''}.`;
      break; }
    case 'control': {
      const build = s.upgradeRow.some(id=>{ const c=upgradeCost(s,upg(id),p); const c2 = p.character==='engineer' ? upgradeCost(s,upg(id),p,RES.find(r=>c.cubes[r]>(p.res[r]||0))) : c; return p.R>=c2.R && hasCubes(p,c2.cubes); });
      const card = p.hand.length>0;   // any event card in hand can be activated (rulebook)
      if(!build && !card) return 'You cannot afford any upgrade on offer and have no card to activate.';
      break; }
    case 'comm': if(!p.hand.length && !p.R && !p.P) return 'Nothing to send: no cards, Research or Publicity.'; break;
    case 'lobby': if(!s.gcSupply.R && !s.gcSupply.P) return 'The Lobby tray is empty: send Research or Publicity through the Comm Link first.'; break;
    case 'robot': if(s.robot.holder!=null) return `${pname(s,s.robot.holder)} has the robot until the end of the phase.`; break;
    case 'launch':
      if(s.rocket.pos===2) return 'The rocket is already on the launch pad.';
      if(s.rocket.pos===3) return 'The rocket is docked at the Docking Bay.';
      if(!rocketLoad(s) && !s.rocket.food) return 'The rocket is empty: load orders or food first.';
      break;
    case 'load':
      if(s.rocket.pos!==1 && !(s.rocket.pos===2 && s.upgrades.includes('efficiency'))) return 'Orders can only be loaded while the rocket is at Ground Control.';
      if(!s.orders.length) return 'The Orders pile is empty.';
      if(rocketLoad(s)>=capacity(s)) return 'The rocket is full.';
      break;
    case 'food': if(s.rocket.pos===3) return null; break;
  }
  if(sp.startsWith('res_')){
    if(s.rocket.pos!==1 && !(s.rocket.pos===2 && s.upgrades.includes('efficiency'))) return 'Orders can only be loaded while the rocket is at Ground Control.';
    const t=sp.slice(4); if(!s.orders.some(id=>ev(id).value[t])) return `No order card shows ${t}.`;
  }
  if(sp.startsWith('hole')){ const n=+sp.slice(4); const c=fixCost(p, FW.HOLES[n].cost); if(!hasCubes(p,c)) return `Needs ${fmtNeed(p,c)}.`; }
  return null;
}
function airlockPartners(s, i){
  const out = [];
  s.players.forEach((p,j)=>{ if(j!==i && p.round && p.round.astro>0 && !s.airlock.some(a=>a.player===j)) out.push(j); });
  return out;
}
FW.airlockPartners = airlockPartners;

// ---------- moves ----------
FW.act = function(state, m){
  const s = clone(state);
  const err = apply(s, m);
  if(err) return {error:err, state:state};
  // unloading picks covered by wish lists run straight away, whatever move led here
  if(s.queue.length && s.queue[0].type==='supplyPick'){ const n=s.queue.length; autoPicks(s); if(!s.queue.length) afterQueue(s); }
  s.history++;
  return {state:s};
};
FW.prompt = function(s){
  if(s.over) return {type:'over'};
  if(s.queue.length) return s.queue[0];
  if(s.step==='events'){ const need = s.players.map((p,i)=>i).filter(i=>needsSubmission(s,i)); return {type:'submit', players:need}; }
  if(s.step==='actions') return {type:'turn', player:s.turn};
  return {type:'wait'};
};

function apply(s, m){
  if(s.over) return 'The game is over.';
  // queued prompts first
  if(m.type==='alerts'){   // turn alerts: where to ping this seat's device (Web Push endpoint); no effect on play
    if(!s.players[m.player]) return 'No such seat.';
    s.pushEp = s.pushEp || {}; const ep = String(m.ep||'').slice(0, 800);
    if(ep && !/^https:\/\//.test(ep)) return 'Bad address.';
    if(ep) s.pushEp[m.player] = ep; else delete s.pushEp[m.player]; return null;
  }
  if(m.type==='ident'){   // a player picks their own animal and name after joining (Shawna, Dec 19); no effect on play
    const p = s.players[m.player]; if(!p) return 'No such seat.';
    if(m.color!=null){ if(!FW.COLORS.some(c=>c.id===m.color)) return 'Unknown crew colour.';
      const j = s.players.findIndex((q,k)=>k!==m.player && q.color===m.color);
      if(j>=0 && s.players[j].picked) return 'Someone else already has that animal.';
      if(j>=0) s.players[j].color = p.color;   // an open place nobody has joined yet just gets the animal you gave up
      p.color = m.color; }
    if(m.name!=null){ const nm = String(m.name).replace(/[<>&"]/g,'').trim().slice(0,20); if(!nm) return 'Type a name.'; p.name = nm; }
    p.picked = true; return null;
  }
  if(m.type==='flow'){   // switch an older game to the one-window spacewalk (only between spacewalks)
    if(s.walk || s.queue.some(q=>/^walk/.test(q.type))) return 'A spacewalk is still going on.';
    s.walkV = m.v===3 ? 3 : Math.max(2, s.walkV||1); return null;
  }
  if(s.queue.length && m.type!=='wish'){
    const q = s.queue[0];
    if(m.type!=='answer') return 'Answer the current question first.';
    if(m.player!==q.player) return `Waiting for ${pname(s,q.player)}.`;
    const e = answer(s, q, m); if(e) return e;
    s.queue.shift();
    autoPicks(s);
    afterQueue(s);
    return null;
  }
  if(m.type==='submit'){
    if(s.step!=='events') return 'Not the event step.';
    const p = s.players[m.player];
    if(!needsSubmission(s, m.player)) return 'Already submitted.';
    const k = p.hand.indexOf(m.card); if(k<0) return 'That card is not in your hand.';
    p.hand.splice(k,1); s.submissions[m.player] = m.card;
    log(s, `${p.name} submitted an event card face down.`);
    checkSubmissionsDone(s); return null;
  }
  if(m.type==='wish'){   // unloading wish list (app convenience; any time)
    const list = (m.list||[]).filter(x=>RES.includes(x)).slice(0,30);
    // games from Dec 16 evening on: picks ahead only count for the unloading going on now (Shawna: old picks carried over)
    if(s.walkV>=3 && !s.queue.some(q=>q.type==='supplyPick')) return 'The rocket is not being unloaded right now.';
    s.wishes[m.player] = list; return null;
  }
  if(m.type==='usePatch'){
    const p = s.players[m.player];
    if(!(s.patchCards[m.player]>0)) return 'You have no Patch card.';
    if(!s.holes[m.hole]) return 'That hole is not open.';
    s.patchCards[m.player]--; s.holes[m.hole]=false; p.repairs++;
    log(s, `${p.name} uses the Patch upgrade to seal hole ${m.hole}.`, 'good'); return null;
  }
  if(m.type==='pass'){
    if(s.step!=='actions' || s.turn!==m.player) return 'Not your turn.';
    const r = s.players[m.player].round; r.astro=0; r.gc=0; r.robot=0; r.air=0;
    log(s, `${pname(s,m.player)} passes for the rest of the round.`);
    advanceTurnIfNeeded(s); return null;
  }
  if(m.type==='place'){
    if(s.step!=='actions' || s.turn!==m.player) return 'Not your turn.';
    const e = place(s, m); if(e) return e;
    if(!s.queue.length) advanceTurnIfNeeded(s);
    return null;
  }
  return 'Unknown move.';
}
// Unloading picks answered from a player's wish list, until it runs out or the wished cube is gone.
function autoPicks(s){
  let guard = 0;
  while(s.queue.length && s.queue[0].type==='supplyPick' && guard++<100){
    const q = s.queue[0], w = s.wishes[q.player];
    // only one kind of cube left: no choice to make, so hand it out (Shawna, Dec 16)
    const kinds = RES.filter(x=>s.rocket.cargo[x]>0);
    if(s.walkV>=3 && kinds.length===1){ const x = kinds[0], n = Math.min(q.left, s.rocket.cargo[x]), who = q.player;
      const e = answer(s, q, {cubes:Array(n).fill(x), quiet:true}); if(e) return;
      log(s, `${pname(s,who)} takes ${n} ${x} from the rocket (the only kind left).`); s.queue.shift(); continue; }
    const c = w && w.find(x=>s.rocket.cargo[x]>0);
    if(!c) return;
    w.splice(w.indexOf(c),1); const who = q.player;
    const e = answer(s, q, {cube:c}); if(e) return;
    log(s, `${pname(s,who)} takes 1 ${c} from the rocket (picked ahead).`);
    s.queue.shift();
  }
}
FW.autoPicks = autoPicks;
function afterQueue(s){
  if(s.queue.length) return;
  if(s.step==='events'){ checkSubmissionsDone(s); return; }
  if(s.step==='actions'){ if(s.walk) finishWalk(s); if(s.pendingAdvance){ s.pendingAdvance=false; advanceTurnIfNeeded(s); } return; }
  if(s.step==='phaseEnd'){ finishPhaseEnd(s); return; }
}

function place(s, m){
  const i = m.player, p = s.players[i], r = p.round, sp = m.space, kind = m.token, a = m.params||{};
  if(kind==='air') return useAirlockToken(s, m);
  if(!FW.availableSpaces(s,i,kind).includes(sp)) return 'You cannot use that space now.';
  const owner = i; // robot resources go to its controller
  let err = null;
  switch(sp){
    case 'lab': p.R++; log(s, `${p.name} works in the Laboratory: +1 Research.`); break;
    case 'med': healthChange(s,i,3); log(s, `${p.name} visits the Medical Center: +3 health (${p.health}).`); break;
    case 'kitchen': {
      const bio = p.character==='biologist';
      changeTrack(s,'food', bio?4:3); if(bio) p.res.O++;
      const acc = s.accrue.kitchen; if(acc.O){ p.res.O += acc.O; acc.O=0; }
      log(s, `${p.name} cooks in the Kitchen: Food +${bio?4:3} (${s.tracks.food}).`, 'good'); break; }
    case 'camera': p.P += s.camera; log(s, `${p.name} films for the Video Camera: +${s.camera} Publicity.`); s.camera = 0; break;
    case 'cabin2': p.hand.push(drawCard(s), drawCard(s)); log(s, `${p.name} rests in the Crew Cabin and draws 2 cards.`); break;
    case 'cabin4': { const cards=[drawCard(s),drawCard(s),drawCard(s),drawCard(s)]; s.queue.push({type:'keepOne', player:i, cards, private:true, why:'Crew Cabin'}); s.pendingAdvance=true; log(s, `${p.name} rests in the Crew Cabin: draws 4, keeps 1.`); break; }
    case 'comm': {
      const cards = a.cards||[], R=a.R||0, P=a.P||0;
      if(cards.some(c=>!p.hand.includes(c))) return 'You can only send cards from your hand.';
      if(R>p.R || P>p.P) return 'Not enough Research or Publicity.';
      cards.forEach(c=>{ p.hand.splice(p.hand.indexOf(c),1); s.orders.push(c); });
      p.R-=R; p.P-=P; s.gcSupply.R+=R; s.gcSupply.P+=P;
      log(s, `${p.name} uses the Comm Link: ${cards.length} order card(s)${R||P?`, ${R} Research and ${P} Publicity for lobbying`:''}.`); break; }
    case 'library': {
      let n = a.pairs||0; let useR=a.R, useP=a.P;
      if(p.character==='liaison' && useR!=null){ if(useR+useP!==2*n || useR>p.R || useP>p.P) return 'Pay 2 tokens per paper.'; p.R-=useR; p.P-=useP; }
      else { if(n>Math.min(p.R,p.P)) return 'Each paper needs 1 Research and 1 Publicity.'; p.R-=n; p.P-=n; }
      p.papers += n; log(s, `${p.name} publishes ${n} paper(s) in the Library.`); break; }
    case 'reactor': {
      const rate = (s.upgrades.includes('reactor') || p.character==='chemist') ? 2 : 3;
      for(const t of (a.trades||[])){ if(sumVals(t.give)!==rate) return `Each trade costs exactly ${rate} cubes.`; if(!hasCubes(p,t.give)) return 'Not enough cubes.'; payCubes(p,t.give); p.res[t.get]++; }
      log(s, `${p.name} runs the Nuclear Reactor: ${(a.trades||[]).length} trade(s).`); break; }
    case 'o2': case 'h2o': {
      const sys = sp; const fixes = a.fixes||[]; let conv = a.convert||0;
      const costConv = sys==='o2' ? {O:2} : {H:2,O:1};
      for(const id of fixes){
        if(!s.stacks[sys].includes(id)) return 'That event is not active here.';
        const cost = fixCost(p, ev(id).fix, a.omit && a.omit[id]);
        if(!hasCubes(p,cost)) return `Not enough cubes to fix ${ev(id).title}.`;
        payCubes(p,cost); s.stacks[sys].splice(s.stacks[sys].indexOf(id),1); s.discard.push(id); p.repairs++;
        log(s, `${p.name} fixes ${ev(id).title}.`, 'good');
      }
      for(let k=0;k<conv;k++){ if(!hasCubes(p,costConv)) return 'Not enough cubes to convert.'; payCubes(p,costConv); changeTrack(s,sys,3); }
      if(conv) log(s, `${p.name} converts cubes at the ${FW.SPACE_INFO[sys].name}: ${TRACK_NAME[sys]} +${3*conv} (${s.tracks[sys]}).`, 'good');
      if(sys==='o2' && s.accrue.o2){ p.res.C += s.accrue.o2; s.accrue.o2=0; }
      break; }
    case 'control': {
      if(a.build!=null){
        const id = s.upgradeRow[a.build]; if(!id) return 'No upgrade there.';
        const u = upg(id), c = upgradeCost(s,u,p,a.omit);
        if(p.R < c.R) return 'Not enough Research.';
        if(!hasCubes(p,c.cubes)) return 'Not enough cubes.';
        p.R -= c.R; payCubes(p,c.cubes); p.upgradesBuilt++;
        s.upgrades.push(id); if(id==='patch') s.patchCards[i]=(s.patchCards[i]||0)+1;
        s.upgradeRow[a.build] = s.upgradeDeck.shift() || null; s.upgradeRow = s.upgradeRow.filter(x=>x);
        if(id==='staffing') s.players.forEach(pp=>{ if(pp.round && tokensOwned(s,pp)>0) pp.round.astro++; });
        log(s, `${p.name} builds ${u.name}!`, 'good');
      } else if(a.activate!=null){
        const k = p.hand.indexOf(a.activate); if(k<0) return 'That card is not in your hand.';
        const e = ev(a.activate);
        if(!e.hand){   // rulebook: "Activate an event card from your hand" - any event card takes effect now
          p.hand.splice(k,1); log(s, `${p.name} activates ${e.title} from their hand.`, 'event'); resolveEvent(s, a.activate);
          if(s.queue.length) s.pendingAdvance = true;
          break; }
        p.hand.splice(k,1); s.discard.push(a.activate);
        if(e.hand==='adrenaline'){ p.phaseBonus++; r.astro++; s.extraTurn = i; log(s, `${p.name} takes an Adrenaline Shot: an extra token for the phase, and acts again.`, 'good'); }
        if(e.hand==='nobel'){ p.P += 3; log(s, `${p.name} cashes in a Nobel Prize: +3 Publicity.`, 'good'); }
        if(e.hand==='surge'){ r.gc++; log(s, `${p.name} calls in Surge Staffing: an extra Ground Control action.`, 'good'); }
        if(e.hand==='flu'){ const t=a.target; if(t==null||t===i||!s.players[t]) return 'Choose another player.'; s.players[t].fluNext = true; log(s, `${p.name} gives ${pname(s,t)} the space flu! One of their tokens is stuck in Medical next round.`, 'bad'); }
      } else return 'Build an upgrade or activate a card.';
      break; }
    case 'rec': {
      const j = a.with; if(j==null || j===i || !s.players[j] || tokensOwned(s,s.players[j])<=0) return 'Choose another crew member to trade with.';
      const q = s.players[j]; const give=Object.assign({}, a.give||{}), take=Object.assign({}, a.take||{});
      give.cards = (give.cards||[]).filter((c,k,arr)=>arr.indexOf(c)===k); take.cards = Math.max(0, +take.cards||0);
      if(!canGive(p,give)) return 'You do not have what you are offering.';
      if(give.cards.length && give.cards.some(c=>!p.hand.includes(c))) return 'You can only offer cards from your hand.';
      if(take.cards > q.hand.length) return `${q.name} only has ${q.hand.length} card(s).`;
      if(!canGive(q, Object.assign({}, take, {cards:[]}))) return `${q.name} does not have what you are asking for.`;
      s.queue.push({type:'tradeOffer', player:j, from:i, give, take, private:true, why:'Rec Room trade offer'}); s.pendingAdvance = true;
      log(s, `${p.name} offers ${q.name} a trade in the Rec Room.`); break; }
    case 'supply': startUnload(s, i, false); s.pendingAdvance = true; break;
    case 'capsule': {
      const occ = occupants(s,'capsule');
      if(occ.length===1 && occ[0].player!==i){
        const targets = s.players.map((pp,j)=>j).filter(j=>j!==i && j!==occ[0].player && s.players[j].round && s.players[j].round.astro>0);
        if(targets.length){ s.queue.push({type:'capsuleLock', player:i, targets}); s.pendingAdvance = true; }
      }
      log(s, `${p.name} enters the Crew Capsule.`); break; }
    case 'airlock': {
      const partner = a.partner;
      if(partner==null){ if(p.character!=='pilot') return 'Choose a partner.'; }
      else { if(!airlockPartners(s,i).includes(partner)) return 'That player has no free token.'; s.players[partner].round.astro--; s.airlock.push({player:partner, kind:'astro', since:`${s.phase}.${s.round}`}); }
      s.airlock.push({player:i, kind: kind==='robot'?'robot':'astro', since:`${s.phase}.${s.round}`});
      s.airlockRound = `${s.phase}.${s.round}`;
      log(s, `${p.name} enters the Airlock${partner!=null?` with ${pname(s,partner)}`:''}. A spacewalk is possible next round.`);
      break; }
    case 'lobby': {
      const mult = s.upgrades.includes('advert') ? 2 : 1;
      const gain = s.gcSupply.R + s.gcSupply.P*mult; s.funding += gain; s.gcSupply = {R:0,P:0};
      log(s, `${p.name} lobbies Congress: funding +$${gain*100}M (now $${s.funding*100}M).`, gain?'good':'info'); break; }
    case 'food': if(s.rocket.pos===3) s.rocket.waitingFood++; else s.rocket.food++; log(s, `${p.name} orders a food shipment for the rocket.`); break;
    case 'robot': s.robot = {holder:i, ready:false, usedThisRound:false, takenRound:`${s.phase}.${s.round}`}; log(s, `${p.name} takes control of the robot.`); break;
    case 'draw1': s.orders.push(drawCard(s)); log(s, `${p.name} draws a card into the orders pile.`); break;
    case 'launch': s.rocket.pos = 2; log(s, `${p.name} launches the rocket (${rocketLoad(s)} cubes${s.rocket.food?`, ${s.rocket.food} food`:''}). It docks at the end of the round.`, 'good'); break;
    case 'load': {
      const cards = [...new Set(a.cards||[])];
      if(!cards.length) return 'Choose at least one order card.';
      if(cards.some(c=>!s.orders.includes(c))) return 'Only cards in the Orders pile can be loaded.';
      const add = cards.reduce((t,c)=>t+sumVals(ev(c).value),0);
      if(rocketLoad(s)+add > capacity(s)) return `That is ${add} cubes; only ${capacity(s)-rocketLoad(s)} fit on the rocket.`;
      cards.forEach(c=>{ const v=ev(c).value; RES.forEach(r=>{ if(v[r]) s.rocket.cargo[r]=(s.rocket.cargo[r]||0)+v[r]; }); s.orders.splice(s.orders.indexOf(c),1); s.discard.push(c); });
      log(s, `${p.name} loads ${cards.length} order card(s) onto the rocket (+${add} cubes).`); break; }
    default:
      if(sp.startsWith('res_')){
        const t1 = sp.slice(4); const t2 = (s.upgrades.includes('supplychain') && a.second && a.second!==t1 && RES.includes(a.second)) ? a.second : null;
        const before = rocketLoad(s); loadOrders(s, t1); if(t2) loadOrders(s, t2);
        log(s, `${p.name} loads ${t1}${t2?' and '+t2:''} orders onto the rocket (+${rocketLoad(s)-before} cubes).`); break; }
      if(sp.startsWith('hole')){
        const n=+sp.slice(4); const cost = fixCost(p, FW.HOLES[n].cost, a.omit);
        if(!hasCubes(p,cost)) return 'Not enough cubes to patch it.';
        payCubes(p,cost); s.holes[n]=false; p.repairs++; log(s, `${p.name} patches hole ${n}.`, 'good'); break;
      }
      return 'Unknown space.';
  }
  occupy(s, sp, i, kind);
  if(kind==='astro') r.astro--; else if(kind==='gc') r.gc--; else if(kind==='robot'){ r.robot--; s.robot.usedThisRound = true; }
  r.placedAny = true;
  return err;
}
function fixCost(p, cost, omit){
  const c = Object.assign({}, cost);
  if(p.character==='engineer'){ const k = omit && c[omit] ? omit : Object.keys(c).find(x=>c[x]>0 && (p.res[x]||0)<c[x]); if(k && c[k]) c[k]--; }
  return c;
}

function useAirlockToken(s, m){
  const i = m.player, p = s.players[i], a = m.params||{};
  if(p.round.air<=0) return 'You have no token in the airlock.';
  if(s.flags.airlockBroken) return 'The airlock is broken this round.';
  if(m.space==='exit'){
    // leave the airlock and act elsewhere this turn
    const k = s.airlock.findIndex(x=>x.player===i); if(k<0) return 'You are not in the airlock.'; const old = s.airlock.splice(k,1);
    p.round.air--; p.round.astro++;
    const inner = place(s, {player:i, token:'astro', space:a.space, params:a.params||{}});
    if(inner){ p.round.astro--; p.round.air++; s.airlock.splice(k,0,old[0]); return inner; }
    return null;
  }
  if(m.space!=='spacewalk') return 'Choose spacewalk or exit.';
  const now = `${s.phase}.${s.round}`;
  if(!s.airlock.some(x=>x.player===i && x.since!==now)) return 'You are not waiting in the airlock.';
  const crew = s.airlock.filter(x=>x.since!==now); // everyone who entered before this round walks
  const walkers = [...new Set(crew.map(x=>x.player))];
  // rewards come first, so a cube earned outside can go toward the repairs
  if(a.cube && !RES.includes(a.cube)) return 'Choose a cube.';
  const wind = s.accrue.walk; const share = walkers.length? Math.floor(wind/walkers.length):0; s.accrue.walk = wind - share*walkers.length;
  walkers.forEach(j=>{ const q=s.players[j]; q.R++; q.P++; q.spacewalks++; q.res.H += share; if(q.round.air>0) q.round.air--; });
  // actor's cube choice now; partners choose through the queue; then the repairs
  if(a.cube) p.res[a.cube]++;
  // Shawna (Dec 16): the acting walker takes their cube and settles every repair first; THEN the partner takes their
  // cube and answers all the asks in one go (one hand-off, not back and forth)
  if(!a.cube) s.queue.push({type:'gainCube', player:i, why:'Spacewalk'});
  if(s.walkV>=2){
    s.walk = {walkers, lead:i, solo:{}, joint:[], fixed:0, asks:[]};
    if(Array.isArray(a.repairs)){
      // one window (Shawna, Dec 16): cube + every repair decided together; partner then answers the asks once
      const partner = walkers.find(j=>j!==i); const seen = new Set();
      for(const r of a.repairs){
        const id = +r.card; if(!s.stacks.solar.includes(id) || seen.has(id)) return 'Choose active solar events.'; seen.add(id);
        const cost = fixCost(p, ev(id).fix, r.omit);
        const give = {}; RES.forEach(x=>{ const g=Math.max(0, Math.min(cost[x]||0, +((r.give||{})[x])||0)); if(g) give[x]=g; });
        if(!hasCubes(p, give)) return 'You do not have enough cubes for those repairs.';
        const rest = {}; RES.forEach(x=>{ const d=(cost[x]||0)-(give[x]||0); if(d>0) rest[x]=d; });
        if(sumVals(rest)>0 && partner==null) return 'Pay the whole cost: nobody else is out with you.';
        payCubes(p, give);
        if(!sumVals(rest)) fixSolar(s, id, [i]); else s.walk.asks.push({card:id, give, rest});
      }
      walkHandOff(s, i, true);
    }
    else if(s.stacks.solar.length) s.queue.push({type:'walkRepair', player:i, why:'Spacewalk repairs'});
    else walkHandOff(s, i, true);
  } else {   // games started before Dec 16 19:45 keep the old back-and-forth flow, so saved and online games replay exactly
    walkers.filter(j=>j!==i).forEach(j=>s.queue.push({type:'gainCube', player:j, why:'Spacewalk'}));
    s.walk = {walkers, solo:{}, joint:[], fixed:0};
    if(s.stacks.solar.length) s.queue.push({type:'walkRepair', player:i, why:'Spacewalk repairs'}); else s.walk = null;
  }
  s.airlock = s.airlock.filter(x=>x.since===now); occupy(s,'walk',i,'astro');
  if(s.walkV>=3) walkers.filter(j=>j!==i).forEach(j=>occupy(s,'walk',j,'astro'));   // partner's meeple shows on the Space Walk too (Shawna, Dec 16)
  log(s, `${walkers.map(j=>pname(s,j)).join(' and ')} go on a spacewalk! Each gets 1 Research, 1 Publicity and a cube.`, 'good');
  if(s.queue.length) s.pendingAdvance = true; else advanceTurnIfNeeded(s);
  return null;
}

function fixSolar(s, id, payers){
  s.stacks.solar.splice(s.stacks.solar.indexOf(id),1); s.discard.push(id);
  const W = s.walk; W.fixed++;
  if(payers.length>1){ W.joint.push(id); if(s.walkV>=3){ W.jp = W.jp||{}; payers.forEach(j=>W.jp[j]=(W.jp[j]||0)+1); } } else W.solo[payers[0]] = (W.solo[payers[0]]||0)+1;
  log(s, `${payers.map(j=>pname(s,j)).join(' and ')} ${payers.length>1?'fix':'fixes'} ${ev(id).title} on the spacewalk.`, 'good');
}
function walkOpen(s){ const W = s.walk; return s.stacks.solar.filter(id=>!(W && W.asks || []).some(a=>a.card===id)); }
function walkHandOff(s, i, push){
  const W = s.walk; if(!W) return;
  const partners = W.walkers.filter(j=>j!==i), items = [];
  if(s.walkV>=3 && partners.length){
    // Shawna (Dec 16): the partner gets ONE window too: take a cube, chip in on what the lead asked, and fix anything the lead left
    partners.forEach((j,k)=>items.push({type:'walkPartner', player:j, from:i, asks:k===0?W.asks:[], why:'Spacewalk'}));
    if(push) s.queue.push(...items); else s.queue.splice(1, 0, ...items);
    return; }
  partners.forEach(j=>items.push({type:'gainCube', player:j, why:'Spacewalk'}));
  if(W.asks.length && partners.length) items.push({type:'walkContribute', player:partners[0], from:i, asks:W.asks, why:'Spacewalk repairs'});
  else finishWalk(s);
  if(push) s.queue.push(...items); else s.queue.splice(1, 0, ...items);
}
function finishWalk(s){
  const W = s.walk; if(!W) return; s.walk = null;
  Object.entries(W.solo).forEach(([j,n])=>s.players[+j].repairs += n);
  if(W.jp) Object.entries(W.jp).forEach(([j,n])=>s.players[+j].repairs += Math.ceil(n/2));   // only the two who shared a fix score it
  else if(W.joint.length){ const pts = Math.ceil(W.joint.length/2); W.walkers.forEach(j=>s.players[j].repairs += pts); }
  if(W.fixed) log(s, `Spacewalk repairs: ${W.fixed} solar array(s) fixed.`, 'good');
}
function loadOrders(s, type){
  // Original: Resources action for one type converts every order card with that type
  const keep = [];
  for(const id of s.orders){
    const v = ev(id).value;
    if(type && !v[type]){ keep.push(id); continue; }
    if(rocketLoad(s) + sumVals(v) > capacity(s)){
      if(rule(s,'C6')) keep.push(id); else { s.discard.push(id); log(s, `${ev(id).title} does not fit on the rocket and is discarded.`, 'bad'); }
      continue;
    }
    RES.forEach(r=>{ if(v[r]) s.rocket.cargo[r]=(s.rocket.cargo[r]||0)+v[r]; });
    s.discard.push(id);
  }
  s.orders = keep;
}
function startUnload(s, i, auto){
  const n = s.players.length;
  const foodPer = (rule(s,'C3') && s.upgrades.includes('supplychain')) ? 3 : 2;   // with a single Load space, Supply Chains improves food
  const food = s.rocket.food * foodPer * alivePlayers(s).length;
  if(food) changeTrack(s,'food', food, 'Rocket food unloaded');
  s.rocket.food = 0;
  if(s.accrue.supply && !auto){ s.players[i].res.Al += s.accrue.supply; s.accrue.supply=0; }
  const order = []; for(let k=0;k<n;k++){ const j=(i+k)%n; if(tokensOwned(s,s.players[j])>0) order.push(j); }
  if(!order.length && rocketLoad(s)>0){ s.rocket.cargo = {}; log(s, 'Nobody is left to unload the rocket.'); }
  if(s.walkV>=3) s.wishes = {};   // every unloading starts fresh
  if(order.length && rocketLoad(s)>0) s.queue.push({type:'supplyPick', player:order[0], order, idx:0, left:UNLOAD_PICK, why:'Docking Bay'});
  s.rocket.pos = s.upgrades.includes('efficiency') ? 2 : 1;
  if(s.rocket.waitingFood){ s.rocket.food += s.rocket.waitingFood; s.rocket.waitingFood = 0; }
  log(s, auto ? 'The docked rocket unloads automatically.' : `${pname(s,i)} unloads the rocket at the Docking Bay.`, 'good');
}

// ---------- answering prompts ----------
function answer(s, q, m){
  const p = s.players[q.player];
  switch(q.type){
    case 'gainCube': if(!RES.includes(m.cube)) return 'Choose a cube.'; p.res[m.cube]++; log(s, `${p.name} takes 1 ${m.cube} (${q.why}).`); return null;
    case 'loseCube': if(!RES.includes(m.cube) || !p.res[m.cube]) return 'Choose a cube you have.'; p.res[m.cube]--; log(s, `${p.name} loses 1 ${m.cube} (${q.why}).`); return null;
    case 'discard': { const cs=m.cards||[]; if(cs.length!==Math.min(q.count,p.hand.length) || cs.some(c=>!p.hand.includes(c))) return `Choose ${q.count} cards.`; cs.forEach(c=>{p.hand.splice(p.hand.indexOf(c),1); s.discard.push(c);}); return null; }
    case 'keepOne': { if(!q.cards.includes(m.card)) return 'Choose one of the drawn cards.'; p.hand.push(m.card); q.cards.filter(c=>c!==m.card).forEach(c=>s.discard.push(c)); return null; }
    case 'innovate': { if(m.card==null){ return null; } for(const k of ['o2','h2o','solar']){ const x=s.stacks[k].indexOf(m.card); if(x>=0){ s.stacks[k].splice(x,1); s.discard.push(m.card); log(s, `${p.name} discards ${ev(m.card).title} with an Innovative Solution.`, 'good'); return null; } } return 'Choose an active event.'; }
    case 'capsuleLock': {
      if(m.target==null){ log(s, `${p.name} decides not to lock anyone in the Brig.`); return null; }
      if(!q.targets.includes(m.target)) return 'Choose one of the listed players.';
      const t = s.players[m.target]; if(!t.round || t.round.astro<=0) return 'That player has no free token.';
      if(s.brig) log(s, `${pname(s,s.brig.player)}'s token is released from the Brig.`);
      t.round.astro--; s.brig = {player:m.target};
      log(s, `${p.name} locks one of ${t.name}'s tokens in the Brig. It will be sent home at the end of the phase.`, 'bad');
      return null; }
    case 'supplyPick': {
      // several picks in one go (Shawna, Dec 16: tap three cubes, one Confirm)
      const list = Array.isArray(m.cubes) ? m.cubes : [m.cube];
      if(!list.length || list.length>q.left) return `Take 1 to ${q.left} cubes.`;
      const need = {}; list.forEach(c=>need[c]=(need[c]||0)+1);
      if(list.some(c=>!RES.includes(c)) || Object.entries(need).some(([c,n])=>(s.rocket.cargo[c]||0)<n)) return 'Choose cubes that are on the rocket.';
      if(m.auto){ const w = s.wishes[q.player]; if(w && w[0]===m.cube) w.shift(); }
      list.forEach(c=>{ s.rocket.cargo[c]--; p.res[c]++; q.left--; });
      if(list.length>1 && !m.quiet) log(s, `${p.name} takes ${list.join(', ')} from the rocket.`);
      if(rocketLoad(s)>0){
        if(q.left<=0){ q.idx = (q.idx+1)%q.order.length; q.left=UNLOAD_PICK; q.player = q.order[q.idx]; }
        s.queue.splice(1,0,Object.assign({},q)); // re-queue the next pick
      } else { s.rocket.cargo = {}; if(s.walkV>=3) s.wishes = {}; log(s, 'The rocket is empty and returns to the VAB.'); }
      return null; }
    case 'tradeOffer': {
      const a = s.players[q.from], give=q.give, take=q.take;
      if(!m.accept){ log(s, `${p.name} declines ${a.name}'s trade.`); return null; }
      const cards = [...new Set(m.cards||[])];
      if(cards.length!==take.cards || cards.some(c=>!p.hand.includes(c))) return `Choose ${take.cards} card(s) from your hand to give.`;
      if(!canGive(a,give) || give.cards.some(c=>!a.hand.includes(c))) return `${a.name} no longer has what they offered.`;
      if(!canGive(p,take)) return 'You do not have what they asked for.';
      const mv = (from,to,x)=>{ RES.forEach(rr=>{from.res[rr]-=(x[rr]||0); to.res[rr]+=(x[rr]||0);}); from.R-=(x.R||0); to.R+=(x.R||0); from.P-=(x.P||0); to.P+=(x.P||0); };
      mv(a,p,give); mv(p,a,take);
      give.cards.forEach(c=>{ a.hand.splice(a.hand.indexOf(c),1); p.hand.push(c); });
      cards.forEach(c=>{ p.hand.splice(p.hand.indexOf(c),1); a.hand.push(c); });
      log(s, `${p.name} accepts ${a.name}'s trade.`, 'good'); return null; }
    case 'walkRepair': {
      const W = s.walk; if(!W) return null;
      if(!(s.walkV>=2)){ // old flow
        if(m.done || !s.stacks.solar.length){ finishWalk(s); return null; }
        const id = m.card; if(!s.stacks.solar.includes(id)) return 'Choose an active solar event.';
        const cost = fixCost(p, ev(id).fix, m.omit);
        const give = {}; RES.forEach(r=>{ const g=Math.max(0, Math.min(cost[r]||0, +((m.give||{})[r])||0)); if(g) give[r]=g; });
        if(!hasCubes(p, give)) return 'You do not have those cubes.';
        const rest = {}; RES.forEach(r=>{ const d=(cost[r]||0)-(give[r]||0); if(d>0) rest[r]=d; });
        const partner = W.walkers.find(j=>j!==q.player);
        if(sumVals(rest)>0 && partner==null) return 'Pay the whole cost: nobody else is out with you.';
        payCubes(p, give);
        if(!sumVals(rest)){ fixSolar(s, id, [q.player]); s.queue.splice(1,0,{type:'walkRepair', player:q.player, why:'Spacewalk repairs'}); return null; }
        s.queue.splice(1,0,{type:'walkContribute', player:partner, from:q.player, card:id, give, rest, why:'Spacewalk repairs'});
        return null; }
      if(m.done || !walkOpen(s).length){ walkHandOff(s, q.player); return null; }
      const id = m.card; if(!s.stacks.solar.includes(id)) return 'Choose an active solar event.';
      if(W.asks.some(a=>a.card===id)) return 'You already asked your partner about that one.';
      const cost = fixCost(p, ev(id).fix, m.omit);
      const give = {}; RES.forEach(r=>{ const g=Math.max(0, Math.min(cost[r]||0, +((m.give||{})[r])||0)); if(g) give[r]=g; });
      if(!hasCubes(p, give)) return 'You do not have those cubes.';
      const rest = {}; RES.forEach(r=>{ const d=(cost[r]||0)-(give[r]||0); if(d>0) rest[r]=d; });
      const partner = W.walkers.find(j=>j!==q.player);
      if(sumVals(rest)>0 && partner==null) return 'Pay the whole cost: nobody else is out with you.';
      payCubes(p, give);
      if(!sumVals(rest)) fixSolar(s, id, [q.player]);
      else W.asks.push({card:id, give, rest});
      if(walkOpen(s).length) s.queue.splice(1,0,{type:'walkRepair', player:q.player, why:'Spacewalk repairs'});
      else walkHandOff(s, q.player);
      return null; }
    case 'walkContribute': {
      if(!q.asks){ // old flow: one card at a time, then back to the walker
        const a = s.players[q.from];
        if(!m.accept || !hasCubes(p, q.rest)){ addCubes(a, q.give); log(s, `${p.name} does not chip in, so ${ev(q.card).title} stays broken (${a.name} keeps their cubes).`); }
        else { payCubes(p, q.rest); fixSolar(s, q.card, sumVals(q.give)?[q.from, q.player]:[q.player]); }
        s.queue.splice(1,0,{type:'walkRepair', player:q.from, why:'Spacewalk repairs'}); return null; }
      // one answer for every ask: m.cards = the cards they pay for (or m.accept = all / none)
      const a = s.players[q.from]; const yes = Array.isArray(m.cards) ? m.cards.map(Number) : (m.accept ? q.asks.map(x=>x.card) : []);
      const need = {}; q.asks.filter(x=>yes.includes(x.card)).forEach(x=>RES.forEach(r=>need[r]=(need[r]||0)+(x.rest[r]||0)));
      if(!hasCubes(p, need)) return 'You do not have enough cubes for all of those.';
      q.asks.forEach(x=>{ if(yes.includes(x.card)){ payCubes(p, x.rest); fixSolar(s, x.card, sumVals(x.give)?[q.from, q.player]:[q.player]); }
        else { addCubes(a, x.give); log(s, `${p.name} does not chip in, so ${ev(x.card).title} stays broken (${a.name} keeps their cubes).`); } });
      if(s.walk) s.walk.asks = [];
      finishWalk(s); return null; }
    case 'walkPartner': {
      const W = s.walk, a = s.players[q.from];
      if(!RES.includes(m.cube)) return 'Choose a cube.';
      const yes = (Array.isArray(m.cards) ? m.cards : []).map(Number).filter(id=>q.asks.some(x=>x.card===id));
      const fixes = [...new Set((Array.isArray(m.fixes) ? m.fixes : []).map(Number))];
      const open = W ? walkOpen(s) : [];
      if(fixes.some(id=>!open.includes(id))) return 'Choose solar events that are still broken.';
      // the cube from the walk can go toward the repairs, so it is added first
      p.res[m.cube]++;
      const need = {}; const addNeed = c => RES.forEach(r=>need[r]=(need[r]||0)+(c[r]||0));
      q.asks.filter(x=>yes.includes(x.card)).forEach(x=>addNeed(x.rest)); fixes.forEach(id=>addNeed(fixCost(p, ev(id).fix)));
      if(!hasCubes(p, need)){ p.res[m.cube]--; return 'You do not have enough cubes for all of those.'; }
      q.asks.forEach(x=>{ if(yes.includes(x.card)){ payCubes(p, x.rest); fixSolar(s, x.card, sumVals(x.give)?[q.from, q.player]:[q.player]); }
        else { addCubes(a, x.give); log(s, `${p.name} does not chip in, so ${ev(x.card).title} stays broken (${a.name} gets their cubes back).`); } });
      fixes.forEach(id=>{ payCubes(p, fixCost(p, ev(id).fix)); fixSolar(s, id, [q.player]); });
      if(W) W.asks = [];
      if(!s.queue.slice(1).some(x=>x.type==='walkPartner')) finishWalk(s);
      return null; }
    case 'phaseDiscard': { const cs=m.cards||[]; const need=p.hand.length-3; if(cs.length!==need || cs.some(c=>!p.hand.includes(c))) return `Discard ${need} card(s).`; cs.forEach(c=>{p.hand.splice(p.hand.indexOf(c),1); s.discard.push(c);}); return null; }
  }
  return 'Unknown question.';
}

// ---------- upkeep, reset, phase end ----------
function endActions(s){
  s.step = 'upkeep';
  upkeep(s);
  if(s.over) return;
  reset(s);
}
function cstep(s, o){
  if(!s.cleanup) return;
  o.snap = {tracks:Object.assign({}, s.tracks), health:s.players.map(p=>p.health), funding:s.funding, rocket:s.rocket.pos, camera:s.camera};
  s.cleanup.steps.push(o);
}
function trackLoss(s, t){
  if(t==='o2') return s.stacks.o2.reduce((a,id)=>a+ev(id).loss,0) + [1,2,3,4].reduce((a,n)=>a+(s.holes[n]?FW.HOLES[n].loss:0),0);
  if(t==='h2o') return s.stacks.h2o.reduce((a,id)=>a+ev(id).loss,0);
  if(t==='power') return s.stacks.solar.reduce((a,id)=>a+ev(id).loss,0);
  return 0;
}
function zone(v){ return v>=13 ? 'green' : v>=6 ? 'orange' : v>=1 ? 'red' : 'zero'; }
function upkeep(s){
  const alive = s.players.map((p,i)=>i).filter(i=>tokensOwned(s,s.players[i])>0);
  const nAlive = alive.length;
  s.cleanup = {key:`${s.phase}.${s.round}`, steps:[]};
  cstep(s, {k:'start', g:'start', title:'End of round', text:'Actions are over. Life support runs, then the station resets.'});
  const lossTxt = t => { const l = trackLoss(s,t); return l ? `ongoing events${t==='o2'?' and hull holes':''} −${l}` : 'no ongoing damage'; };
  const adjust = {
    food: () => { const b=s.tracks.food; changeTrack(s,'food', -nAlive); cstep(s, {k:'adjust', g:'food', t:'food', title:'Food: the crew eats', text:`${nAlive} crew eat ${nAlive} Food (${b}→${s.tracks.food}).`}); },
    power: () => { const b=s.tracks.power; changeTrack(s,'power', 1 - trackLoss(s,'power')); cstep(s, {k:'adjust', g:'power', t:'power', title:'Power: the reactor runs', text:`Reactor +1, ${lossTxt('power')} (${b}→${s.tracks.power}).`}); },
    o2: () => { const b=s.tracks.o2; changeTrack(s,'o2', -trackLoss(s,'o2')); cstep(s, {k:'adjust', g:'o2', t:'o2', title:'O₂: leaks drain', text:`${lossTxt('o2')[0].toUpperCase()+lossTxt('o2').slice(1)} (${b}→${s.tracks.o2}).`}); },
    h2o: () => { const b=s.tracks.h2o; changeTrack(s,'h2o', -trackLoss(s,'h2o')); cstep(s, {k:'adjust', g:'h2o', t:'h2o', title:'H₂O: leaks drain', text:`${lossTxt('h2o')[0].toUpperCase()+lossTxt('h2o').slice(1)} (${b}→${s.tracks.h2o}).`}); }
  };
  const penalty = t => {
    const z = zone(s.tracks[t]); const d = z==='orange'?1 : (z==='red'||z==='zero')?2 : 0;
    if(!d){ cstep(s, {k:'zone', g:t, t, zone:z, title:`${TRACK_NAME[t]} zone check`, text:`${TRACK_NAME[t]} is in the green zone: no penalty.`}); return; }
    if(t==='power'){ changeTrack(s,'o2',-d); changeTrack(s,'h2o',-d); log(s, `Power is low: O₂ and H₂O -${d}.`, 'bad'); cstep(s, {k:'zone', g:t, t, also:['o2','h2o'], zone:z, title:'Power zone check', text:`Power is in the ${z==='orange'?'orange':'red'} zone: O₂ and H₂O −${d}.`}); }
    else { alive.forEach(i=>healthChange(s,i,-d)); log(s, `${TRACK_NAME[t]} is low: everyone loses ${d} health.`, 'bad'); cstep(s, {k:'zone', g:t, t, hurt:alive.slice(), zone:z, title:`${TRACK_NAME[t]} zone check`, text:`${TRACK_NAME[t]} is in the ${z==='orange'?'orange':'red'} zone: everyone loses ${d} health.`}); }
  };
  const before = Object.assign({}, s.tracks);
  if(rule(s,'C5')) TRACKS.forEach(t=>{ adjust[t](); penalty(t); });
  else { TRACKS.forEach(t=>adjust[t]()); TRACKS.forEach(t=>penalty(t)); }
  log(s, `Upkeep: Food ${before.food}→${s.tracks.food}, Power ${before.power}→${s.tracks.power}, O₂ ${before.o2}→${s.tracks.o2}, H₂O ${before.h2o}→${s.tracks.h2o}.`, 'phase');
  // accrue: video camera and upgrades
  s.camera++;
  if(s.upgrades.includes('o2reg')) changeTrack(s,'o2',2);
  if(s.upgrades.includes('h2oreg')) changeTrack(s,'h2o',2);
  if(s.upgrades.includes('solar')) changeTrack(s,'power',3);
  if(s.upgrades.includes('plants')){ changeTrack(s,'food',1); s.accrue.kitchen.O++; }
  if(s.upgrades.includes('scrubbers')) s.accrue.o2++;
  if(s.upgrades.includes('wind')) s.accrue.walk++;
  if(s.upgrades.includes('recycler')) s.accrue.supply++;
  { const made = []; if(s.upgrades.includes('o2reg')) made.push('O₂ +2'); if(s.upgrades.includes('h2oreg')) made.push('H₂O +2'); if(s.upgrades.includes('solar')) made.push('Power +3'); if(s.upgrades.includes('plants')) made.push('Food +1');
    cstep(s, {k:'produce', g:'produce', title:'Upgrades and Video Camera', text:`Video Camera adds 1 Publicity (now ${s.camera}).${made.length?' Upgrades: '+made.join(', ')+'.':''}`, ts:made.length?['o2','h2o','power','food'].filter((t,i)=>made.some(m=>m.startsWith(['O₂','H₂O','Power','Food'][i]))):[] }); }
  // doctor
  s.players.forEach((p,i)=>{ if(p.character==='doctor' && tokensOwned(s,p)>0){ const t = alive.slice().sort((a,b)=>s.players[a].health-s.players[b].health)[0]; if(t!=null && s.players[t].health<s.players[t].maxHealth){ s.players[t].health++; log(s, `Doctor ${p.name} treats ${pname(s,t)} (+1 health).`); cstep(s, {k:'doctor', g:'produce', hurt:[t], heal:true, title:'Doctor', text:`${p.name} treats ${pname(s,t)}: +1 health.`}); } } });
  if(!alivePlayers(s).length) return gameOver(s, 'lost', 'Every crew member is dead or sent home.');
}
function reset(s){
  s.step = 'reset';
  const pos0 = s.rocket.pos;
  // rocket
  if(!s.flags.rocketStuck){
    if(s.rocket.pos===2 && (rocketLoad(s)>0 || s.rocket.food)){ s.rocket.pos = 3; if(s.stats) s.stats.docks++; log(s, `The rocket docks at the Docking Bay with ${rocketLoad(s)} cubes${s.rocket.food?` and ${s.rocket.food} food`:''}.`, 'good'); }
  } else log(s, 'Rocket malfunction: the rocket stays put.', 'bad');
  cstep(s, {k:'rocket', g:'rocket', title:'Rocket', text: s.flags.rocketStuck ? 'Rocket malfunction: the rocket stays put.' : s.rocket.pos!==pos0 ? (s.rocket.pos===3 ? `The rocket launches and docks at the Docking Bay with ${rocketLoad(s)} cubes${s.rocket.food?` and ${s.rocket.food} food`:''}.` : 'The rocket moves.') : (s.rocket.pos===1 ? 'No orders to fly: the rocket waits at the VAB.' : s.rocket.pos===3 ? 'The rocket stays docked at the Docking Bay.' : 'The rocket waits on the launch pad.')});
  // robot becomes ready at end of the round it was taken
  if(s.robot.holder!=null) s.robot.ready = true;
  // tokens come back (airlock and brig stay)
  s.board = {};
  s.players.forEach(p=>p.round=null);
  s.startPlayer = (s.startPlayer+1) % s.players.length; if(s.startPlayer===s.gcSeat) s.startPlayer = (s.startPlayer+1) % s.players.length;
  cstep(s, {k:'tokens', g:'tokens', title:'Tokens come home', text:`Every token returns (Airlock and Brig stay). ${s.players[s.startPlayer].name} is the new first player.`});
  s.round++;
  if(s.round>FW.roundsIn(s)) phaseEnd(s); else beginRound(s);
}
function phaseEnd(s){
  s.step = 'phaseEnd';
  const g = goal(s, s.phase);
  cstep(s, {k:'funding', g:'phase', title:`End of phase ${s.phase}: funding check`, text:`Crew funding $${s.funding*100}M vs goal $${g*100}M: ${s.funding>=g?'goal met, the mission continues.':'goal missed, the mission is cancelled.'}`});
  log(s, `End of phase ${s.phase}. Funding $${s.funding*100}M vs goal $${g*100}M.`, 'phase');
  if(s.funding < g){
    const cow = s.players.findIndex(p=>p.role==='coward');
    return gameOver(s, 'funding', `Funding fell short of $${g*100}M. The mission is cancelled.${cow>=0?` ${pname(s,cow)} was the Coward and wins!`:''}`);
  }
  const lastRound = `${s.phase}.${FW.roundsIn(s)}`;
  if(!(s.robot.holder!=null && s.robot.takenRound===lastRound)) { if(s.robot.holder!=null) log(s, 'The robot returns to its dock.'); s.robot = {holder:null, ready:false, usedThisRound:false, takenRound:null}; }
  if(s.brig){ s.players[s.brig.player].sentHome++; log(s, `${pname(s,s.brig.player)}'s locked-in token is sent home.`, 'bad'); s.brig = null; }
  s.players.forEach((p,i)=>{ p.phaseBonus = 0;
    if(tokensOwned(s,p)<=0 || s.phase>=3) return;   // no refill or discard once the game is over (Shawna, Dec 16)
    while(p.hand.length<3) p.hand.push(drawCard(s));
    if(p.hand.length>3) s.queue.push({type:'phaseDiscard', player:i, private:true, why:'End of phase: discard down to 3'});
  });
  if(!alivePlayers(s).length) return gameOver(s, 'lost', 'Every crew member is dead or sent home.');
  if(!s.queue.length) finishPhaseEnd(s);
}
function finishPhaseEnd(s){
  if(s.phase>=3){ return gameOver(s, 'survived', 'The crew survived all three phases. Farewell, Earth!'); }
  s.phase++; s.round = 1;
  beginRound(s);
}
function gameOver(s, kind, text){
  s.over = {kind, text}; s.over.scores = FW.score(s);   // kind first, so the winner is marked
  s.step = 'over';
  log(s, text, kind==='survived'?'good':'bad');
}

// ---------- scoring ----------
function tier(table, v){ for(const [min,pts] of table) if(v>=min) return pts; return -1; }
FW.score = function(s){
  const sentHomeAll = s.players.reduce((a,p)=>a+p.sentHome,0);
  const finalGoal = goal(s,3);
  return s.players.map((p,i)=>{
    if(p.gcSeat){ const parts = FW.gcScore(s); return {player:i, parts, total:Object.values(parts).reduce((a,b)=>a+b,0), won:false, gc:true}; }
    const t = FW.SCORE_TABLE;
    const parts = {
      upgrades: tier(t.upgrades, p.upgradesBuilt), repairs: tier(t.repairs, p.repairs),
      papers: tier(t.papers, p.papers), spacewalks: tier(t.spacewalks, p.spacewalks),
      lost: -2*(p.dead + p.sentHome), role: 0
    };
    switch(p.role){
      case 'coward': parts.role = 5*p.sentHome; break;
      case 'spy': parts.role = parts.spacewalks + 2*sentHomeAll; break;
      case 'politician': parts.role = Math.max(0, Math.min(4, s.funding - finalGoal)); break;
      case 'academic': parts.role = parts.papers; break;
      case 'hoarder': { const sets = Math.min(...RES.map(r=>p.res[r]||0)); parts.role = sets>=3?5:sets===2?3:sets===1?1:0; break; }
      case 'handyman': parts.role = parts.repairs; break;
      case 'visionary': parts.role = parts.upgrades; break;
    }
    const total = Object.values(parts).reduce((a,b)=>a+b,0);
    let won = false;
    if(s.over && s.over.kind==='funding') won = p.role==='coward';
    return {player:i, parts, total, won};
  }).map((x,_,all)=>{
    // Ground Control (C12) can only win when the crew survives, like everyone else here
    if(s.over && s.over.kind==='survived'){ const best=Math.max(...all.map(y=>y.total)); x.won = x.total===best; }
    return x;
  });
};

// C12 Ground Control player's public Mission score card (Shawna, Dec 17). Kept separate so it is easy to swap.
FW.GC_SCORE_CARD = [
  ['funding', '+1 per $100M over the final funding goal (at most 4)'],
  ['docks', '+1 per rocket that docks at the Docking Bay'],
  ['lost', '−2 per astronaut lost (dead or sent home, any player)'],
];
FW.gcScore = function(s){
  const lost = s.players.reduce((a,p)=>a + (p.gcSeat?0:p.dead + p.sentHome), 0);
  return {funding: Math.max(0, Math.min(4, s.funding - goal(s,3))), docks: (s.stats&&s.stats.docks)||0, lost: -2*lost};
};
FW.helpers = {canGive, UNLOAD_PICK, ev, upg, upgradeCost, capacity, rocketLoad, tokensOwned, slotsFor, occupants, goal, zone, trackLoss, TRACK_NAME, gcSpaces, STATION, NEIGHBORS, fixCost, hasCubes, activeCards, sumVals};
})();
