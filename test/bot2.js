// Smarter playtest bot: tries every sensible move, looks one move ahead and keeps the one that leaves the
// station in the best shape (life support, health, funding) while still chasing its own points.
// Everyone uses the same judgement; the secret role only nudges what it values.
(function(){const FW=globalThis.FW,H=FW.helpers,RES=FW.RES;
let seed = 777;
const rnd = () => { seed = (seed*1103515245+12345)>>>0; return seed/4294967296; };
FW.bot2Seed = v => { seed = v>>>0; };

// ---------- how good is a state, from player `me`'s point of view ----------
function value(s, me, W){
  W = W || {};
  if(s.over){ if(s.over.kind==='survived') return 5000 + 10*FW.score(s)[me].total; return -5000 + 40*(s.phase-1) + 10*(s.round); }
  const alive = s.players.filter(p=>H.tokensOwned(s,p)>0).length || 1;
  let v = 0;
  // life support: project next upkeep, punish orange and red hard
  const proj = { food: s.tracks.food - alive, power: s.tracks.power + 1 - H.trackLoss(s,'power'), o2: s.tracks.o2 - H.trackLoss(s,'o2'), h2o: s.tracks.h2o - H.trackLoss(s,'h2o') };
  for(const t of ['food','power','o2','h2o']){
    const x = proj[t], now = s.tracks[t];
    v += 2.2*Math.min(now, 20);
    if(x<=0) v -= 140; else if(x<=5) v -= 75; else if(x<=12) v -= 28;
    if(now<=12) v -= 8;
    v -= 4*H.trackLoss(s,t);           // ongoing damage keeps hurting
  }
  // health
  s.players.forEach(p=>{ v += 3.5*Math.max(0,p.health); v -= 55*(p.dead+p.sentHome); if(p.health<=3) v -= 12; });
  // funding: money in hand, in the lobby tray and in players' pockets, against the goal of this phase
  const mult = s.upgrades.includes('advert') ? 2 : 1;
  const goal = H.goal(s, Math.min(3,s.phase));
  const pockets = s.players.reduce((a,p)=>a+p.R+p.P,0);
  const tray = s.gcSupply.R + s.gcSupply.P*mult;
  const roundsLeft = Math.max(1, FW.roundsIn(s) + 1 - Math.min(FW.roundsIn(s),s.round));
  const gapNow = Math.max(0, goal - s.funding);
  const gapTray = Math.max(0, goal - s.funding - tray);
  const gapAll = Math.max(0, goal - s.funding - tray - pockets*0.8);
  v -= gapNow * (roundsLeft===1 ? 60 : roundsLeft===2 ? 22 : 9);
  v -= gapTray * (roundsLeft===1 ? 45 : 14);
  v -= gapAll * (roundsLeft===1 ? 30 : 12);
  v += Math.min(4, s.funding - goal) * 3;
  // my own game: points, cubes, cards, Research and Publicity
  const me_ = s.players[me];
  v += (W.points||9) * FW.score(s)[me].total;
  v += 1.6*RES.reduce((a,r)=>a+Math.min(3,me_.res[r]||0),0) + 0.4*H.sumVals(me_.res);
  v += 0.8*Math.min(5, me_.hand.length) + 1.2*(me_.R + me_.P);
  // supply chain: cubes on the way are good for everyone
  v += 0.9*H.rocketLoad(s) + 0.5*s.orders.reduce((a,id)=>a+H.sumVals(H.ev(id).value),0) + 3*s.rocket.food + 2*(s.rocket.waitingFood||0);
  v -= 6*Object.values(s.holes).filter(Boolean).length;
  return v;
}

// ---------- answers to questions (also used while looking ahead) ----------
function answerFor(s, pr){
  const p = s.players[pr.player], i = pr.player;
  const need = r => { // how much I want cube r: what upgrades and fixes on the board ask for, minus what I hold
    let w = 0; s.upgradeRow.forEach(id=>{ const c = H.upgradeCost(s,H.upg(id),p); w += (c.cubes[r]||0); });
    ['o2','h2o','solar'].forEach(sys=>s.stacks[sys].forEach(id=>{ w += (H.ev(id).fix[r]||0); }));
    return w - 1.5*(p.res[r]||0) + rnd()*0.3; };
  const best = list => list.slice().sort((a,b)=>need(b)-need(a))[0];
  switch(pr.type){
    case 'gainCube': return {cube: best(RES)};
    case 'loseCube': return {cube: RES.filter(x=>p.res[x]>0).sort((a,b)=>need(a)-need(b))[0]};
    case 'supplyPick': return {cube: best(RES.filter(x=>s.rocket.cargo[x]>0))};
    case 'discard': { const order = p.hand.slice().sort((a,b)=>H.sumVals(H.ev(a).value)-H.sumVals(H.ev(b).value)); return {cards: order.slice(0, Math.min(pr.count,p.hand.length))}; }
    case 'phaseDiscard': { const order = p.hand.slice().sort((a,b)=>harm(a)-harm(b)); return {cards: order.slice(3)}; }
    case 'keepOne': return {card: pr.cards.slice().sort((a,b)=>H.sumVals(H.ev(b).value)-H.sumVals(H.ev(a).value))[0]};
    case 'innovate': return {card: H.activeCards(s).sort((a,b)=>(H.ev(b).loss||0)-(H.ev(a).loss||0))[0]};
    case 'capsuleLock': return {target:null};
    case 'tradeOffer': { const ok = H.canGive(p, Object.assign({}, pr.take, {cards:[]})) && p.hand.length >= (pr.take.cards||0);
      if(!ok) return {accept:false};
      const cards = p.hand.slice().sort((a,b)=>H.sumVals(H.ev(a).value)-H.sumVals(H.ev(b).value)).slice(0, pr.take.cards||0);
      const got = H.sumVals(pr.give) + (pr.give.R||0) + (pr.give.P||0) + (pr.give.cards||[]).length;
      const gave = H.sumVals(Object.assign({}, pr.take, {R:0,P:0,cards:0})) + (pr.take.R||0) + (pr.take.P||0) + (pr.take.cards||0);
      return {accept: got >= gave, cards}; }
    case 'walkRepair': {
      const W = s.walk || {walkers:[i]}; const partner = W.walkers.find(j=>j!==i);
      const open = s.stacks.solar.filter(id=>!((s.walk&&s.walk.asks)||[]).some(a=>a.card===id));
      const own = open.find(id=>H.hasCubes(p, H.fixCost(p,H.ev(id).fix)));
      if(own!=null) return {card:own, give:H.fixCost(p,H.ev(own).fix)};
      if(partner!=null){ const q = s.players[partner];
        for(const id of open){ const c = H.fixCost(p,H.ev(id).fix); const g = {}, rest = {}; RES.forEach(r=>{ const k = Math.min(c[r]||0, p.res[r]||0); if(k) g[r]=k; if((c[r]||0)-k>0) rest[r]=(c[r]||0)-k; });
          if(H.hasCubes(q, rest)) return {card:id, give:g}; } }
      return {done:true}; }
    case 'walkPartner': { const a = walkPartnerAns(s, pr, p, best(RES), true); delete a.type; delete a.player; return a; }
    case 'walkContribute': { if(!pr.asks) return {type:'answer', player:pr.player, accept: H.hasCubes(p, pr.rest)}; const ok = []; const left = Object.assign({}, p.res); pr.asks.forEach(x=>{ if(Object.entries(x.rest).every(([k,v])=>(left[k]||0)>=v)){ ok.push(x.card); Object.entries(x.rest).forEach(([k,v])=>left[k]-=v); } }); return {cards:ok}; }
  }
  return null;
}
// how bad a card is to submit as an event (lower = nicer to submit)
const GOOD = {eachGainCube:1, eachResearch:1, allPublicity:1, allExtraToken:1, newUpgrades:1, surge:1};
function harm(id){
  const e = H.ev(id);
  if(e.kind==='ongoing') return 3 + 3*e.loss;
  if(e.kind==='hole') return 4 + 3*FW.HOLES[e.hole].loss;
  const k = String(e.effect||'');
  if(GOOD[k] || /eachHealth:2|track:[a-z0-9]+:5/.test(k)) return -4;
  if(/halve/.test(k)) return 12; if(/funding/.test(k)) return 9; if(/track:food:-5|eachHealth:-2/.test(k)) return 8;
  return 4;
}
FW.eventHarm = harm;

// ---------- candidate moves for a turn ----------
function candidates(s, i){
  const p = s.players[i], r = p.round, out = [];
  const now = `${s.phase}.${s.round}`;
  if(r.air>0 && FW.availableSpaces(s,i,'air').includes('spacewalk') && s.airlock.some(a=>a.player===i && a.since!==now)){
    const want = answerFor(s,{type:'gainCube', player:i}).cube;
    out.push({type:'place', player:i, token:'air', space:'spacewalk', params:{cube:want}});
  }
  for(const kind of ['astro','robot','gc']){
    if(!(r[kind]>0)) continue;
    for(const sp of FW.availableSpaces(s,i,kind)){
      const P = (params) => out.push({type:'place', player:i, token:kind, space:sp, params:params||{}});
      if(sp==='comm'){
        const keep = p.hand.slice().sort((a,b)=>harm(a)-harm(b)).slice(0,2);  // keep the two mildest cards to submit later
        const send = p.hand.filter(c=>!keep.includes(c));
        P({cards:[], R:p.R, P:p.P});
        if(send.length) P({cards:send, R:p.R, P:p.P});
        if(send.length) P({cards:send, R:0, P:0});
      } else if(sp==='library'){ const n = p.character==='liaison' ? Math.floor((p.R+p.P)/2) : Math.min(p.R,p.P); if(n) P({pairs:n, R:Math.min(p.R,n*2-Math.min(p.P,n)), P:Math.min(p.P,n)}); }
      else if(sp==='o2' || sp==='h2o'){
        const tmp = Object.assign({}, p.res); const fixes = [];
        s.stacks[sp].forEach(id=>{ const c = H.fixCost(p,H.ev(id).fix); if(RES.every(x=>tmp[x]>=(c[x]||0))){ RES.forEach(x=>tmp[x]-=(c[x]||0)); fixes.push(id); } });
        const cc = sp==='o2' ? {O:2} : {H:2,O:1}; let n = 0; const t2 = Object.assign({}, tmp); while(RES.every(x=>t2[x]>=(cc[x]||0)) && n<4){ RES.forEach(x=>t2[x]-=(cc[x]||0)); n++; }
        if(fixes.length || n) P({fixes, convert:n});
        if(fixes.length && n) P({fixes, convert:0});
        if(n>1) P({fixes, convert:1});
      } else if(sp==='control'){
        s.upgradeRow.forEach((id,k)=>{ const c = H.upgradeCost(s,H.upg(id),p); if(p.R>=c.R && H.hasCubes(p,c.cubes)) P({build:k}); });
        p.hand.filter(id=>H.ev(id).hand && H.ev(id).hand!=='flu').forEach(id=>P({activate:id}));
      } else if(sp==='reactor'){
        const rate = (s.upgrades.includes('reactor')||p.character==='chemist') ? 2 : 3;
        const spare = RES.slice().sort((a,b)=>(p.res[b]||0)-(p.res[a]||0));
        const give = {}; let need = rate; for(const x of spare){ const k = Math.min(Math.max(0,(p.res[x]||0)-1), need); if(k){ give[x]=k; need-=k; } if(!need) break; }
        if(!need){ const get = RES.filter(x=>!give[x]).sort((a,b)=>(p.res[a]||0)-(p.res[b]||0))[0]; P({trades:[{give, get}]}); }
      } else if(sp==='airlock'){
        const ps = FW.airlockPartners(s,i); if(ps.length && s.stacks.solar.length) P({partner: ps[0]});
      } else if(sp==='rec'){ /* trades are left to people */ }
      else if(sp==='load'){
        let room = H.capacity(s) - H.rocketLoad(s); const cards = [];
        s.orders.slice().sort((a,b)=>H.sumVals(H.ev(b).value)-H.sumVals(H.ev(a).value)).forEach(c=>{ const v = H.sumVals(H.ev(c).value); if(v<=room){ cards.push(c); room -= v; } });
        if(cards.length) P({cards});
      } else if(sp==='capsule'){ /* expansion only */ }
      else if(sp.startsWith('res_') && s.upgrades.includes('supplychain')){
        const t1 = sp.slice(4); const t2 = RES.filter(x=>x!==t1).sort((a,b)=>s.orders.filter(id=>H.ev(id).value[b]).length - s.orders.filter(id=>H.ev(id).value[a]).length)[0];
        P({second:t2});
      } else P({});
    }
  }
  return out;
}

// resolve follow-up questions with the default answers so a move can be judged by where it ends up
function settle(s){
  let n = 0;
  while(s.queue.length && n++<40){
    const q = s.queue[0]; const a = answerFor(s, q); if(!a) break;
    const r = FW.act(s, Object.assign({type:'answer', player:q.player}, a)); if(r.error) break; s = r.state;
  }
  return s;
}

function weights(s, i){
  const role = s.players[i].role;
  return {points: role==='politician' ? 6 : 9};
}
function turnMove(s, i){
  const cands = candidates(s, i);
  if(!cands.length) return {type:'pass', player:i};
  const W = weights(s,i);
  let best = null, bestV = -Infinity;
  for(const m of cands){
    const r = FW.act(s, m); if(r.error) continue;
    const v = value(settle(r.state), i, W) + rnd()*0.5;
    if(v>bestV){ bestV = v; best = m; }
  }
  return best || {type:'pass', player:i};
}
// spacewalk partner window (walkV 3): cube, chip in on asks, fix what the lead left
function walkPartnerAns(s, pr, p, cube, willing){
  const left = Object.assign({}, p.res); left[cube]++;
  const take = c => { if(Object.entries(c).every(([k,v])=>(left[k]||0)>=v)){ Object.entries(c).forEach(([k,v])=>left[k]-=v); return true; } return false; };
  const cards = willing ? pr.asks.filter(x=>take(x.rest)).map(x=>x.card) : [];
  const open = s.stacks.solar.filter(id=>!pr.asks.some(x=>x.card===id));
  const fixes = willing ? open.filter(id=>take(FW.helpers.fixCost(p, FW.helpers.ev(id).fix))) : [];
  return {type:'answer', player:pr.player, cube, cards, fixes};
}
function botMove(s){
  const pr = FW.prompt(s);
  if(pr.type==='submit'){ const i = pr.players[0]; const p = s.players[i];
    const card = p.hand.slice().sort((a,b)=>(harm(a)+0.25*H.sumVals(H.ev(a).value)) - (harm(b)+0.25*H.sumVals(H.ev(b).value)))[0];
    return {type:'submit', player:i, card}; }
  if(pr.type==='turn') return turnMove(s, pr.player);
  const a = answerFor(s, Object.assign({}, s.queue[0]||{}, pr));
  if(a) return Object.assign({type:'answer', player:pr.player}, a);
  throw new Error('bot2: no answer for '+pr.type);
}
globalThis.FWBOT2 = {botMove, value, harm, candidates};
})();
