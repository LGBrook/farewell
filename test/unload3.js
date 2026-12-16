// Unloading edge cases (Shawna, Dec 16): fresh picks each unloading, picks ahead with spares, auto when one kind is left.
// usage: node test/unload3.js
require('../src/data.js'); require('../src/engine.js'); require('./bot.js');
const FW = globalThis.FW;
let fails = 0;
const ok = (c, msg) => { if(!c){ fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const zero = () => ({C:0,H:0,O:0,Al:0,Au:0});
function setup(cargo, n=3){
  let s = FW.newGame({players:FW.COLORS.slice(0,n).map(c=>({name:c.crew,color:c.id})), rules:{C2:true}, difficulty:'normal', seed:11, walkV:3});
  for(let k=0;k<50 && FW.prompt(s).type!=='turn';k++) s = FW.act(s, globalThis.FWBOT.botMove(s)).state;
  s = JSON.parse(JSON.stringify(s)); s.queue = []; s.board = {}; s.flags.closed = {}; s.accrue.supply = 0;
  s.rocket = {pos:3, cargo:Object.assign(zero(), cargo), food:0, waitingFood:0};
  s.players.forEach(p=>p.res = zero());
  return s;
}
const dock = s => FW.act(s, {type:'place', player:s.turn, token:'astro', space:'supply', params:{}});
const pick = (s, cubes) => FW.act(s, {type:'answer', player:FW.prompt(s).player, cubes});
const wish = (s, j, list) => FW.act(s, {type:'wish', player:j, list});
const total = s => Object.values(s.rocket.cargo||{}).reduce((a,b)=>a+b,0);

// 1 picks ahead are refused when nothing is being unloaded (no carry-over)
{ const s = setup({H:3,O:3}); const r = wish(s, 1, ['H']); ok(!!r.error, '1 wish outside unloading refused'); }

// 2 picks ahead taken as soon as it is your turn to pick; spares cover a cube that ran out
{ let s = setup({H:3,O:3,Al:3}); const a = s.turn, b = (a+1)%3, c = (a+2)%3;
  s = dock(s).state; ok(FW.prompt(s).type==='supplyPick' && FW.prompt(s).player===a, '2 unloading starts with the docker');
  s = wish(s, b, ['Al','Al','Al','H']).state;          // b wants 3 Al (+H spare)
  s = pick(s, ['Al','Al','O']).state;                  // a takes 2 of the Al first
  ok(s.players[b].res.Al===1 && s.players[b].res.H===1 && s.players[b].res.O===0, '2 b got 1 Al then the spare: '+JSON.stringify(s.players[b].res));
  const q = FW.prompt(s); ok(q.type==='supplyPick' && q.player===b && q.left===1, '2 b asked only for the last cube'); }

// 3 one kind left: handed out automatically, round the table
{ let s = setup({O:7}); const a = s.turn; s = dock(s).state;
  ok(FW.prompt(s).type==='turn' && total(s)===0, '3 all-O rocket emptied without questions');
  ok(s.players.map(p=>p.res.O).join()==[3,3,3].map((v,k)=>[3,3,1][(k-a+3)%3]).join(), '3 split 3/3/1 from the docker: '+s.players.map(p=>p.res.O).join()); }

// 4 mixed then one kind: ask until only one kind is left, then auto
{ let s = setup({H:1,O:5}); const a = s.turn; s = dock(s).state;
  ok(FW.prompt(s).player===a, '4 docker chooses while two kinds are left');
  s = pick(s, ['H','O','O']).state;
  ok(FW.prompt(s).type==='turn' && total(s)===0, '4 rest handed out automatically'); }

// 5 stale picks from an earlier unloading do not carry over
{ let s = setup({H:2,O:6}); const a = s.turn, b = (a+1)%3; s = dock(s).state;
  s = wish(s, b, ['H','H','H','O','O','O']).state; s = pick(s, ['O','O','O']).state;   // b auto-takes H,H,O
  ok(s.players[b].res.H===2, '5 first unloading used b picks');
  ok(!Object.keys(s.wishes).length || !(s.wishes[b]||[]).length || total(s)>0, '5 wishes cleared once empty');
  // second unloading later
  s = JSON.parse(JSON.stringify(s)); s.queue = []; s.rocket = {pos:3, cargo:Object.assign(zero(),{H:3,C:3,O:2}), food:0, waitingFood:0}; s.turn = a; s.board = {};
  s.players[a].round.astro = Math.max(1, s.players[a].round.astro);
  s = dock(s).state; ok(!(s.wishes[b]||[]).length, '5 new unloading starts with no saved picks');
  const resB = s.players[b].res.H; s = pick(s, ['C','C','C']).state;
  ok(FW.prompt(s).player===b && s.players[b].res.H===resB, '5 b is asked, nothing taken from old picks'); }

// 6 fewer cubes than a full pick
{ let s = setup({H:1,Au:1}); s = dock(s).state; const r = pick(s, ['H','Au','Au']); ok(!!r.error, '6 cannot take more than is there');
  s = pick(s, ['H','Au']).state; ok(total(s)===0 && FW.prompt(s).type==='turn', '6 takes the last two, done'); }

// 7 empty rocket: nothing to unload
{ let s = setup({}); ok(!FW.availableSpaces(s, s.turn, 'astro').includes('supply') || !FW.prompt(dock(s).state).type.startsWith('supply'), '7 no picks for an empty rocket'); }

console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails?1:0);
