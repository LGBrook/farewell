// Replays a Farewell game record (from "Copy game record") and prints a mechanics summary.
// usage: node test/replay.js record.json
const fs = require('fs'), path = require('path');
require(path.join(__dirname,'../src/data.js')); require(path.join(__dirname,'../src/engine.js'));
const FW = globalThis.FW;
const rec = JSON.parse(fs.readFileSync(process.argv[2],'utf8').trim());
let s = FW.newGame(rec.opts);
const use = {}, perPlayer = {}, timeline = [];
let lastKey = null;
for(const {m,t} of rec.moves){
  const r = FW.act(s, m);
  if(r.error){ console.log('REPLAY ERROR', r.error, JSON.stringify(m)); process.exit(1); }
  if(m.type==='place'){ const k = m.space; use[k]=(use[k]||0)+1; const pp = perPlayer[m.player] ||= {}; pp[k]=(pp[k]||0)+1; }
  s = r.state;
  const key = s.phase+'.'+s.round;
  if(key!==lastKey){ lastKey = key; timeline.push({round:key, t:Math.round(t/1000), tracks:{...s.tracks}, funding:s.funding}); }
}
const sum = rec.summary;
const match = JSON.stringify(s.tracks)===JSON.stringify(sum.tracks) && s.funding===sum.funding && s.phase===sum.phase;
console.log(JSON.stringify({replayMatchesExport:match, outcome:s.over&&s.over.kind, moves:rec.moves.length, undos:rec.undos, minutes:rec.durationMin,
  players:s.players.map(p=>`${p.name} (${p.role})`), spaceUse:use, perPlayer, roundStarts:timeline, scores:s.over&&s.over.scores}, null, 1));
