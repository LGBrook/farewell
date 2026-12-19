// Balance playtests with the smarter bot (bot2).
// usage: node test/sim2.js [games] [players list e.g. 3,4,5,6] [difficulties e.g. easy,normal,hard] [preset streamlined|original] [bot weak|smart]
const path = require('path');
require(path.join(__dirname,'../src/data.js'));
require(path.join(__dirname,'../src/engine.js'));
require(path.join(__dirname,'bot.js')); require(path.join(__dirname,'bot2.js'));
const FW = globalThis.FW, H = FW.helpers;
const games = +process.argv[2]||40;
const NP = (process.argv[3]||'3,4,5,6').split(',').map(Number);
const DIFF = (process.argv[4]||'easy,normal,hard').split(',');
const preset = process.argv[5]||'streamlined';
const which = process.argv[6]||'smart';
const RULES = preset==='original' ? {} : Object.assign({C2:true, C4:true, C5:true, C6:true, C8:!process.env.NOC8}, ...(process.env.EXTRA||'').split(',').filter(Boolean).map(k=>({[k]:true})));
const bot = which==='weak' ? globalThis.FWBOT.botMove : globalThis.FWBOT2.botMove;

const PEX = {}; (process.env.PEXTRA||'').split(',').filter(Boolean).forEach(x=>{ const [a,b]=x.split(':'); PEX[a]=+b; });
if(process.env.EVONLY){ for(const k of ['easy','hard']) Object.assign(FW.DIFFICULTY[k], {startTrack:20, goals:[3,7,11], startHealth:10}); if(process.env.EVONLY==='3') FW.DIFFICULTY.hard.eventsExtra = 3; }
if(process.env.NORMAL_TRACK) FW.DIFFICULTY.normal.startTrack = +process.env.NORMAL_TRACK;
const BASE = JSON.parse(JSON.stringify(FW.DIFFICULTY));
function play(np, diff, seed){
  for(const k in BASE) FW.DIFFICULTY[k].eventsExtra = BASE[k].eventsExtra + (PEX[np]||0);
  FW.bot2Seed(seed*7+1);
  let s = FW.newGame({players:FW.COLORS.slice(0,np).map(c=>({name:c.crew,color:c.id})), rules:RULES, difficulty:diff, seed, walkV:+(process.env.WALKV||3), fixV:+(process.env.FIXV||1)});
  const st = {gcUsed:{}, gcAvail:{}, spaceUse:{}, orderRound:[], dockRounds:[], minTrack:{food:20,power:20,o2:20,h2o:20}, redRounds:0, orangeRounds:0, rounds:0};
  let n = 0, lastKey = null;
  const roundKey = s => `${s.phase}.${s.round}`;
  while(!s.over && n++<6000){
    const m = bot(s); const before = s;
    const r = FW.act(s, m);
    if(r.error){ const r2 = FW.act(s, {type:'pass', player:m.player}); if(r2.error) return {stuck:r.error+' / '+JSON.stringify(m).slice(0,120)}; s = r2.state; continue; }
    s = r.state;
    if(m.type==='place'){ const k = roundKey(before); st.spaceUse[m.space] = (st.spaceUse[m.space]||0)+1;
      if(m.token==='gc'){ (st.gcUsed[k] = st.gcUsed[k]||[]).push(m.space); }
      if(m.space==='comm' && m.params.cards && m.params.cards.length) st.orderRound.push(before.phase*3+before.round);
    }
    if(before.rocket.pos!==3 && s.rocket.pos===3) st.docks = (st.docks||0)+1;
    const k = roundKey(s);
    if(k!==lastKey){ lastKey = k; st.rounds++; for(const t of ['food','power','o2','h2o']){ st.minTrack[t] = Math.min(st.minTrack[t], s.tracks[t]); if(s.tracks[t]<=5) st.redRounds++; else if(s.tracks[t]<=12) st.orangeRounds++; } }
  }
  if(!s.over) return {stuck:'no end'};
  const sc = FW.score(s);
  return {kind:s.over.kind, phase:s.phase, round:s.round, deaths:s.players.reduce((a,p)=>a+p.dead+p.sentHome,0), funding:s.funding,
    upgrades:s.upgrades.length, tracks:s.tracks, health:s.players.map(p=>p.health), scores:sc.map(x=>x.total), st};
}

const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : 0;
const rows = [];
for(const np of NP) for(const diff of DIFF){
  const R = []; let stuck = 0;
  for(let g=0; g<games; g++){ const r = play(np, diff, 1000+g); if(r.stuck){ stuck++; if(stuck<3) console.error('stuck', np, diff, r.stuck); continue; } R.push(r); }
  const survived = R.filter(r=>r.kind==='survived').length;
  const byKind = {}; R.forEach(r=>{ const k = r.kind==='survived' ? 'survived' : `${r.kind} P${r.phase}`; byKind[k]=(byKind[k]||0)+1; });
  const CORE = ['lobby','food','robot','draw1','launch']; const coreUnused = [], allCoreUsed = [];
  R.forEach(r=>Object.keys(r.st.gcUsed).forEach(k=>{ const u = r.st.gcUsed[k]; const n = CORE.filter(c=>!u.includes(c)).length; coreUnused.push(n); allCoreUsed.push(['lobby','food','robot','draw1'].every(c=>u.includes(c))?1:0); }));
  const use = {}; R.forEach(r=>Object.entries(r.st.spaceUse).forEach(([k,v])=>use[k]=(use[k]||0)+v));
  const row = {players:np, difficulty:diff, games:R.length, stuck, survivedPct:Math.round(100*survived/Math.max(1,R.length)), endings:byKind,
    avgDeaths:+avg(R.map(r=>r.deaths)).toFixed(2), avgUpgrades:+avg(R.map(r=>r.upgrades)).toFixed(1), avgFundingEnd:+avg(R.map(r=>r.funding)).toFixed(1),
    minTrackAvg:Object.fromEntries(['food','power','o2','h2o'].map(t=>[t, +avg(R.map(r=>r.st.minTrack[t])).toFixed(1)])),
    redTrackRoundsPerGame:+avg(R.map(r=>r.st.redRounds)).toFixed(1), orangeTrackRoundsPerGame:+avg(R.map(r=>r.st.orangeRounds)).toFixed(1),
    gcCoreUnusedPerRound:+avg(coreUnused).toFixed(2), roundsAllOld4GCUsedPct:Math.round(100*avg(allCoreUsed)), docksPerGame:+avg(R.map(r=>r.st.docks||0)).toFixed(1),
    winnerScoreAvg:+avg(R.filter(r=>r.kind==='survived').map(r=>Math.max(...r.scores))).toFixed(1),
    perGameUse:Object.fromEntries(Object.entries(use).map(([k,v])=>[k, +(v/Math.max(1,R.length)).toFixed(1)]).sort((a,b)=>b[1]-a[1]))};
  rows.push(row); console.log(JSON.stringify(row));
}
