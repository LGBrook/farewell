// Simple bot shared by the sim harness and the browser test.
(function(){const FW=globalThis.FW,H=FW.helpers,RES=FW.RES;
let seed = 12345;
const r = () => { seed = (seed*1103515245+12345)>>>0; return seed/4294967296; };
const pick = a => a[Math.floor(r()*a.length)];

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
  if(pr.type==='submit'){ const i=pr.players[0]; return {type:'submit', player:i, card: pick(s.players[i].hand)}; }
  if(pr.type==='turn') return turnMove(s, pr.player);
  const p = s.players[pr.player];
  switch(pr.type){
    case 'gainCube': return {type:'answer', player:pr.player, cube: pick(RES)};
    case 'loseCube': return {type:'answer', player:pr.player, cube: pick(RES.filter(x=>p.res[x]>0))};
    case 'discard': return {type:'answer', player:pr.player, cards: p.hand.slice(0, Math.min(pr.count,p.hand.length))};
    case 'phaseDiscard': return {type:'answer', player:pr.player, cards: p.hand.slice(0, p.hand.length-3)};
    case 'keepOne': return {type:'answer', player:pr.player, card: pr.cards[0]};
    case 'innovate': return {type:'answer', player:pr.player, card: H.activeCards(s)[0]};
    case 'capsuleLock': return {type:'answer', player:pr.player, target: r()<0.3 ? pick(pr.targets) : null};
    case 'tradeOffer': { if(r()<0.5) return {type:'answer', player:pr.player, accept:false};
      if(!H.canGive(p, Object.assign({}, pr.take, {cards:[]}))) return {type:'answer', player:pr.player, accept:false};
      return {type:'answer', player:pr.player, accept:true, cards:p.hand.slice(0, pr.take.cards||0)}; }
    case 'walkRepair': { const open = s.stacks.solar.filter(id=>!((s.walk&&s.walk.asks)||[]).some(a=>a.card===id)); const id = open.find(id=>H.hasCubes(p,H.ev(id).fix));
      if(id && r()<0.8) return {type:'answer', player:pr.player, card:id, give:H.ev(id).fix};
      const W=s.walk, partner = W && W.walkers.find(j=>j!==pr.player);
      if(partner!=null && open.length && r()<0.5){ const id2=open[0]; const f=H.ev(id2).fix, g={}; RES.forEach(x=>{ const k=Math.min(p.res[x], Math.ceil((f[x]||0)/2)); if(k) g[x]=k; }); return {type:'answer', player:pr.player, card:id2, give:g}; }
      return {type:'answer', player:pr.player, done:true}; }
    case 'walkPartner': return walkPartnerAns(s, pr, p, pick(RES), r()<0.7);
    case 'walkContribute': { if(!pr.asks) return {type:'answer', player:pr.player, accept: H.hasCubes(p, pr.rest)}; const ok = []; const left = Object.assign({}, p.res); pr.asks.forEach(x=>{ if(r()<0.7 && Object.entries(x.rest).every(([k,v])=>(left[k]||0)>=v)){ ok.push(x.card); Object.entries(x.rest).forEach(([k,v])=>left[k]-=v); } }); return {type:'answer', player:pr.player, cards:ok}; }
    case 'supplyPick': return {type:'answer', player:pr.player, cube: pick(RES.filter(x=>s.rocket.cargo[x]>0))};
  }
  throw new Error('no bot answer for '+pr.type);
}
function turnMove(s, i){
  const p = s.players[i], rd = p.round;
  const kinds = ['air','robot','astro','gc'].filter(k=>FW.availableSpaces(s,i,k).length);
  if(!kinds.length) return {type:'pass', player:i};
  const kind = kinds[0];
  if(kind==='air') return {type:'place', player:i, token:'air', space:'spacewalk', params:{cube:pick(RES)}};
  const spaces = FW.availableSpaces(s,i,kind);
  // priorities: save tracks when low, otherwise random
  const want = [];
  const t = s.tracks;
  if(kind==='gc'){
    if(s.gcSupply.R+s.gcSupply.P>0 && spaces.includes('lobby')) want.push('lobby');
    if(t.food<12 && spaces.includes('food')) want.push('food');
    spaces.filter(x=>x.startsWith('res_')).forEach(x=>want.push(x));
    if(spaces.includes('load')) want.push('load');
    if(spaces.includes('launch') && (H.rocketLoad(s)>0||s.rocket.food)) want.push('launch');
  } else {
    if(spaces.includes('supply')) want.push('supply');
    if(t.food<10 && spaces.includes('kitchen')) want.push('kitchen');
    if(spaces.includes('o2') && (s.stacks.o2.some(id=>H.hasCubes(p,H.ev(id).fix)) || (t.o2<12 && p.res.O>=2))) want.push('o2');
    if(spaces.includes('h2o') && (s.stacks.h2o.some(id=>H.hasCubes(p,H.ev(id).fix)) || (t.h2o<12 && p.res.H>=2&&p.res.O>=1))) want.push('h2o');
    [1,2,3,4].forEach(n=>{ if(spaces.includes('hole'+n) && H.hasCubes(p,FW.HOLES[n].cost)) want.push('hole'+n); });
    if(p.health<=4 && spaces.includes('med')) want.push('med');
    if(spaces.includes('comm') && (p.hand.length>1 || p.R+p.P>2)) want.push('comm');
    if(spaces.includes('control') && s.upgradeRow.some(id=>{const c=H.upgradeCost(s,H.upg(id),p); return p.R>=c.R && H.hasCubes(p,c.cubes);})) want.push('control');
    if(spaces.includes('library') && Math.min(p.R,p.P)>0) want.push('library');
    if(spaces.includes('airlock') && kind==='astro' && s.stacks.solar.length && r()<0.5) want.push('airlock');
  }
  let sp = want.length && r()<0.85 ? want[0] : pick(spaces.filter(x=>x!=='control' && x!=='rec' && x!=='airlock' && x!=='o2' && x!=='h2o' && !x.startsWith('hole') && x!=='capsule') .concat(r()<0.1&&spaces.includes('capsule')?['capsule']:[]));
  if(!sp) sp = spaces[0];
  const params = {};
  if(sp==='comm'){ params.cards = p.hand.slice(0, Math.max(0,p.hand.length-1)); params.R = Math.max(0,p.R-1); params.P = p.P; }
  if(sp==='o2'||sp==='h2o'){ const fixes=[]; const tmp=JSON.parse(JSON.stringify(p.res)); s.stacks[sp].forEach(id=>{ const c=H.ev(id).fix; if(RES.every(x=>tmp[x]>=(c[x]||0))){ RES.forEach(x=>tmp[x]-=(c[x]||0)); fixes.push(id);} }); params.fixes=fixes; const cc = sp==='o2'?{O:2}:{H:2,O:1}; let n=0; while(RES.every(x=>tmp[x]>=(cc[x]||0)) && n<2){ RES.forEach(x=>tmp[x]-=(cc[x]||0)); n++; } params.convert=n; }
  if(sp==='control'){ const k=s.upgradeRow.findIndex(id=>{const c=H.upgradeCost(s,H.upg(id),p); return p.R>=c.R && H.hasCubes(p,c.cubes);}); if(k>=0) params.build=k; else { const c=p.hand.find(id=>H.ev(id).hand && H.ev(id).hand!=='flu'); if(c) params.activate=c; else params.build=0; } }
  if(sp==='library') params.pairs = Math.min(p.R,p.P);
  if(sp==='reactor'){ const tot=H.sumVals(p.res); params.trades=[]; if(tot>=3){ const give={}; let need=(s.upgrades.includes('reactor')||p.character==='chemist')?2:3; for(const x of RES){ const k=Math.min(p.res[x],need); if(k){give[x]=k; need-=k;} if(!need) break; } params.trades=[{give,get:'Al'}]; } }
  if(sp==='airlock'){ const ps = FW.airlockPartners(s,i); params.partner = ps.length? ps[0] : null; }
  if(sp==='rec'){ const j=(i+1)%s.players.length; params.with=j; const g=RES.find(x=>p.res[x]>0); params.give=g?{[g]:1}:{}; params.take={cards:Math.min(1,s.players[j].hand.length)}; }
  if(sp==='load'){ let room=H.capacity?H.capacity(s)-H.rocketLoad(s):20; params.cards=[]; s.orders.forEach(c=>{ const v=H.sumVals(H.ev(c).value); if(v<=room){ params.cards.push(c); room-=v; } }); }
  return {type:'place', player:i, token:kind, space:sp, params};
}


globalThis.FWBOT={botMove};})();
