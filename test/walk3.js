// Spacewalk v3 edge cases (Shawna, Dec 16): lead settles repairs in one window, partner gets one window
// (cube + chip in on asks + fix anything the lead left). usage: node test/walk3.js
require('../src/data.js'); require('../src/engine.js'); require('./bot.js');
const FW = globalThis.FW, H = FW.helpers, RES = FW.RES;
let fails = 0;
const ok = (c, msg) => { if(!c){ fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
const zero = () => ({C:0,H:0,O:0,Al:0,Au:0});
function setup({walkers=[0,1], solar=[19,20], res={}, wind=0}={}){
  let s = FW.newGame({players:FW.COLORS.slice(0,3).map(c=>({name:c.crew,color:c.id})), rules:{C2:true}, difficulty:'normal', seed:7, walkV:3});
  for(let k=0;k<50 && FW.prompt(s).type!=='turn';k++){ s = FW.act(s, globalThis.FWBOT.botMove(s)).state; }
  s = JSON.parse(JSON.stringify(s));
  s.queue = []; s.stacks.solar = solar.slice(); s.accrue.walk = wind; s.board = {};
  s.airlock = walkers.map(j=>({player:j, since:'0.0'}));
  s.players.forEach((p,j)=>{ p.res = Object.assign(zero(), res[j]||{}); p.repairs = 0; p.R = 0; p.P = 0; if(walkers.includes(j)) p.round.air = 1; });
  s.turn = walkers[0];
  return s;
}
const lead = (s, params) => FW.act(s, {type:'place', player:s.turn, token:'air', space:'spacewalk', params});
const answer = (s, m) => FW.act(s, Object.assign({type:'answer', player:FW.prompt(s).player}, m));

// 1 lead fixes everything alone; partner only takes a cube
{ let s = setup({res:{0:{Au:2,Al:2,C:2}}}); let r = lead(s,{cube:'O', repairs:[{card:19,give:{Au:1,Al:1,C:1}},{card:20,give:{Au:1,Al:1,C:1}}]});
  ok(!r.error, '1 lead pays all: no error'); s = r.state; let q = FW.prompt(s);
  ok(q.type==='walkPartner' && q.player===1 && !q.asks.length, '1 partner window opens with no asks');
  ok((s.board.walk||[]).length===2, '1 both meeples on the Space Walk tile');
  r = answer(s,{cube:'H', cards:[], fixes:[]}); ok(!r.error, '1 partner takes cube'); s = r.state;
  ok(!s.walk && !s.queue.length && s.stacks.solar.length===0, '1 walk finished, solar clear');
  ok(s.players[0].repairs===2 && s.players[1].repairs===0, '1 lead scores 2 repairs');
  ok(s.players[1].res.H===1 && s.players[0].res.O===1, '1 both got their cube');
  ok(s.players[0].R===1 && s.players[1].R===1 && s.players[0].P===1 && s.players[1].P===1, '1 both got Research + Publicity');
  ok(FW.prompt(s).type==='turn', '1 game moves on to the next turn'); }

// 2 lead leaves everything; partner fixes one alone (THE case from Shawna's game)
{ let s = setup({res:{1:{Au:1,Al:1,C:1}}}); let r = lead(s,{cube:'C', repairs:[]}); s = r.state;
  let q = FW.prompt(s); ok(q.type==='walkPartner' && q.player===1, '2 partner gets a window after lead leaves all');
  r = answer(s,{cube:'Al', cards:[], fixes:[19]}); ok(!r.error, '2 partner fixes one'); s = r.state;
  ok(s.stacks.solar.join()==='20' && s.players[1].repairs===1 && s.players[0].repairs===0, '2 partner scores the repair, other card stays');
  ok(s.players[1].res.Al===1, '2 partner cube kept (paid with own Al, took Al)'); }

// 3 partner pays using the cube from the walk
{ let s = setup({res:{1:{Au:1,C:1}}}); s = lead(s,{cube:'C', repairs:[]}).state;
  let r = answer(s,{cube:'Al', cards:[], fixes:[19]}); ok(!r.error && r.state.stacks.solar.length===1 && r.state.players[1].res.Al===0, '3 walk cube counts toward the fix'); }

// 4 shared fix accepted: both score half rounded up
{ let s = setup({res:{0:{Au:1}, 1:{Al:1,C:1}}}); s = lead(s,{cube:'O', repairs:[{card:19,give:{Au:1}}]}).state;
  let q = FW.prompt(s); ok(q.type==='walkPartner' && q.asks.length===1 && q.asks[0].rest.Al===1, '4 ask reaches the partner');
  let r = answer(s,{cube:'O', cards:[19], fixes:[]}); s = r.state;
  ok(!r.error && s.stacks.solar.join()==='20' && s.players[0].repairs===1 && s.players[1].repairs===1, '4 joint fix: each scores 1'); }

// 5 ask refused: lead gets cubes back, card stays
{ let s = setup({res:{0:{Au:1}, 1:{Al:1,C:1}}}); s = lead(s,{cube:'O', repairs:[{card:19,give:{Au:1}}]}).state;
  let r = answer(s,{cube:'O', cards:[], fixes:[]}); s = r.state;
  ok(s.stacks.solar.length===2 && s.players[0].res.Au===1 && s.players[0].repairs===0, '5 refused: card stays, lead refunded'); }

// 6 partner ticks more than they can pay: error, nothing changes
{ let s = setup({res:{1:{Au:1,Al:1,C:1}}}); s = lead(s,{cube:'C', repairs:[]}).state; const before = JSON.stringify(s);
  let r = answer(s,{cube:'H', cards:[], fixes:[19,20]}); ok(!!r.error && JSON.stringify(r.state)===before, '6 too expensive: refused, state untouched'); }

// 7 mixed: ask on one, partner chips in AND fixes the one the lead left
{ let s = setup({res:{0:{Au:1}, 1:{Al:2,C:2,Au:1}}}); s = lead(s,{cube:'O', repairs:[{card:19,give:{Au:1}}]}).state;
  let r = answer(s,{cube:'O', cards:[19], fixes:[20]}); s = r.state;
  ok(!r.error && !s.stacks.solar.length && s.players[0].repairs===1 && s.players[1].repairs===2, '7 chip in + fix the other: lead 1, partner 1+1'); }

// 8 solo walker must pay all; no partner window
{ let s = setup({walkers:[0], res:{0:{Au:1}}}); let r = lead(s,{cube:'O', repairs:[{card:19,give:{Au:1}}]});
  ok(!!r.error, '8 solo walker cannot ask for help');
  r = lead(s,{cube:'Al', repairs:[{card:19,give:{Au:1,Al:1,C:0}}]}); ok(!!r.error, '8 solo: not enough cubes refused');
  s.players[0].res.C = 1; r = lead(s,{cube:'Al', repairs:[{card:19,give:{Au:1,Al:1,C:1}}]}); s = r.state;
  ok(!r.error && !s.walk && FW.prompt(s).type==='turn' && s.players[0].repairs===1, '8 solo pays all (walk cube used), walk ends'); }

// 9 no solar damage: partner just takes a cube
{ let s = setup({solar:[]}); s = lead(s,{cube:'O', repairs:[]}).state; let q = FW.prompt(s);
  ok(q.type==='walkPartner' && !q.asks.length, '9 no damage: partner window = cube only');
  s = answer(s,{cube:'C'}).state; ok(FW.prompt(s).type==='turn' && s.players[1].res.C===1, '9 game moves on'); }

// 10 three walkers: two partner windows, asks only to the first, walk ends after the last
{ let s = setup({walkers:[0,1,2], res:{0:{Au:1},1:{Al:1,C:1},2:{Au:1,Al:1,C:1}}}); s = lead(s,{cube:'O', repairs:[{card:19,give:{Au:1}}]}).state;
  let q = FW.prompt(s); ok(q.type==='walkPartner' && q.player===1 && q.asks.length===1, '10 first partner gets the ask');
  s = answer(s,{cube:'O', cards:[19], fixes:[]}).state; q = FW.prompt(s);
  ok(q.type==='walkPartner' && q.player===2 && !q.asks.length && !!s.walk, '10 second partner window, walk still open');
  s = answer(s,{cube:'O', cards:[], fixes:[20]}).state;
  ok(!s.walk && !s.stacks.solar.length && s.players[2].repairs===1 && s.players[0].repairs===1 && s.players[1].repairs===1, '10 all scored once');
  ok((s.board.walk||[]).length===3, '10 three meeples on the tile'); }

// 11 wind turbine share before repairs
{ let s = setup({wind:4, res:{0:{}}}); s = lead(s,{cube:'O', repairs:[]}).state; ok(s.players[0].res.H===2 && s.players[1].res.H===2, '11 wind H split'); }

// 12 bot path: lead without params -> cube, walkRepair, then partner window
{ let s = setup({res:{0:{Au:1,Al:1,C:1}}}); s = lead(s,{}).state; let q = FW.prompt(s);
  ok(q.type==='gainCube' && q.player===0, '12 lead cube asked first'); s = answer(s,{cube:'O'}).state; q = FW.prompt(s);
  ok(q.type==='walkRepair', '12 then repairs'); s = answer(s,{card:19, give:{Au:1,Al:1,C:1}}).state; q = FW.prompt(s);
  ok(q.type==='walkRepair', '12 another repair offered'); s = answer(s,{done:true}).state; q = FW.prompt(s);
  ok(q.type==='walkPartner' && q.player===1, '12 partner window'); s = answer(s,{cube:'O'}).state;
  ok(!s.walk && s.players[0].repairs===1, '12 finished'); }

// 13 airlock closed while someone is out; meeples cleared at reset
{ let s = setup(); s = lead(s,{cube:'O', repairs:[]}).state; ok(!FW.availableSpaces(s,2,'astro').includes('airlock'), '13 airlock closed during the walk'); }

console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails?1:0);
