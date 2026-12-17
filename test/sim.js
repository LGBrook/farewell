// Plays many full games with a simple bot to find engine errors and get balance numbers.
// usage: node test/sim.js [games] [players] [preset] [difficulty]
const path = require('path');
require(path.join(__dirname,'../src/data.js'));
require(path.join(__dirname,'../src/engine.js'));
const FW = globalThis.FW, H = FW.helpers, RES = FW.RES;
const games = +process.argv[2]||200, np = +process.argv[3]||4, preset = process.argv[4]||'streamlined', diff = process.argv[5]||'normal';
let seed = 12345;
const r = () => { seed = (seed*1103515245+12345)>>>0; return seed/4294967296; };
const pick = a => a[Math.floor(r()*a.length)];

require(path.join(__dirname,'bot.js')); const botMove = globalThis.FWBOT.botMove;

const stats = {survived:0, funding:0, lost:0, errors:0, rounds:0, deathsPerGame:0, upgrades:0, endTracks:{food:0,power:0,o2:0,h2o:0}, failPhase:{1:0,2:0,3:0}, scoreSpread:0};
for(let g=0; g<games; g++){
  const rules = preset==='original' ? {} : {C3:true,C4:true,C5:true,C6:true, C7: preset==='all', C9:true, C10:true, C11:true};
  const colors = FW.COLORS.slice(0,np);
  let s = FW.newGame({players: colors.map(c=>({name:c.animal, color:c.id})), rules, difficulty:diff, seed: Math.floor(r()*1e9), walkV:+(process.env.WALKV||3)});
  let steps = 0, lastErr = 0;
  while(!s.over && steps<20000){
    const m = botMove(s);
    const res = FW.act(s, m);
    if(res.error){
      // bot made an illegal choice: fall back to pass / simplest answer
      lastErr++;
      if(lastErr>50){ console.log("AIR",JSON.stringify(s.airlock), JSON.stringify(s.players.map(p=>p.round)), s.log.slice(-12).map(l=>l.r+" "+l.text).join("\n")); console.log("STUCK", res.error, JSON.stringify(m).slice(0,200), FW.prompt(s)); stats.errors++; break; }
      if(m.type==='place'){ const r2 = FW.act(s,{type:'place',player:m.player,token:m.token,space:m.space==='spacewalk'?'spacewalk':'lab',params:{cube:'O'}}); if(!r2.error){ s=r2.state; continue; } const r3=FW.act(s,{type:'pass',player:m.player}); if(!r3.error) s=r3.state; }
      continue;
    }
    lastErr = 0; s = res.state; steps++;
  }
  if(!s.over){ stats.errors++; console.log('did not finish', s.phase, s.round, s.step, FW.prompt(s)); continue; }
  stats[s.over.kind==='survived'?'survived':s.over.kind==='funding'?'funding':'lost']++;
  if(s.over.kind!=='survived') stats.failPhase[s.phase]++;
  stats.rounds += (s.phase-1)*3 + Math.min(3,s.round);
  stats.deathsPerGame += s.players.reduce((a,p)=>a+p.dead,0);
  stats.upgrades += s.upgrades.length;
  for(const k in s.tracks) stats.endTracks[k]+=s.tracks[k];
}
const n = games - stats.errors;
console.log(JSON.stringify({games, players:np, preset, diff, survived:stats.survived, fundingFail:stats.funding, allLost:stats.lost, errors:stats.errors,
  failByPhase:stats.failPhase, avgRounds:(stats.rounds/n).toFixed(1), avgDeaths:(stats.deathsPerGame/n).toFixed(2), avgUpgrades:(stats.upgrades/n).toFixed(1),
  avgEndTracks:Object.fromEntries(Object.entries(stats.endTracks).map(([k,v])=>[k,(v/n).toFixed(1)]))}));
