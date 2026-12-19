// Farewell rulebook (Shawna, Dec 16: the Rules button opens the real rulebook; the old panel is now "Game settings").
// Written for players, follows this game's switches and difficulty. Lists (rooms, upgrades, roles, scoring) come from the game data.
(function(){
const esc = s => String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const RN = {O:'O',H:'H',C:'C',Al:'Al',Au:'Au'};
function costText(c){ if(!c) return ''; const parts=[]; if(c.set) parts.push('one of each cube'); Object.entries(c).forEach(([k,v])=>{ if(k==='set') return; parts.push(k==='R'?`${v} Research`:k==='P'?`${v} Publicity`:`${v} ${RN[k]||k}`); }); return parts.join(' + '); }
function scoreRows(){
  const T = FW.SCORE_TABLE, cats = [['upgrades','Upgrades'],['repairs','Repairs'],['papers','Published papers'],['spacewalks','Spacewalks']];
  const band = (rows, pts) => { const i = rows.findIndex(r=>r[1]===pts); if(i<0) return '–'; const lo = rows[i][0], hi = i>0 ? rows[i-1][0]-1 : null; return hi==null ? `${lo}+` : lo===hi ? `${lo}` : `${lo}–${hi}`; };
  return `<table class="rbt"><tr><th>Points</th>${cats.map(c=>`<th>${c[1]}</th>`).join('')}</tr>${[-1,1,2,3,4].map(p=>`<tr><td><b>${p>0?'+':''}${p}</b></td>${cats.map(c=>`<td>${band(T[c[0]],p)}</td>`).join('')}</tr>`).join('')}</table>`;
}
FW.rulebookHTML = function(s){
  const r = s ? s.rules : Object.fromEntries(FW.RULES.map(x=>[x.id, !!(x.locked || !x.optional)])); const n = s ? s.players.length : 4; const gcp = !!(s && s.gcSeat!=null);   // no game yet = the Streamlined defaults
  const alien = s && !r.C2, single = !!r.C3, d = s ? FW.DIFFICULTY[s.difficulty] : FW.DIFFICULTY.normal;
  const ev = s ? [1,2,3].map(p=>FW.eventsPerRound(s,p)) : [2,3,4];
  const SI = FW.SPACE_INFO, room = k => `<li><b>${esc(SI[k].name)}.</b> ${esc(SI[k].text)}</li>`;
  const goals = (s ? FW.goals(s) : d.goals).map(FW.money);
  const A = FW.ART || {}, sc = k => (A.scenes||{})[k] || '';
  const vign = (k, cap) => sc(k) ? `<figure class="rbfig">${sc(k)}${cap?`<figcaption>${esc(cap)}</figcaption>`:''}</figure>` : '';
  const crew = FW.COLORS.map(c=>`<span class="rbcrew" title="${esc(c.animal)}">${FW.meeple(c.hex, 54, c.animal)}</span>`).join('');
  const sections = [
  ['story','Farewell', `<div class="rbcover"><div class="rbtitle">FAREWELL</div>
   <blockquote class="rbquote">“The time was fast approaching when Earth, like all mothers, must say farewell to her children.”<cite>― Arthur C. Clarke, <i>2001: A Space Odyssey</i></cite></blockquote>
   <div class="rbcrewrow">${crew}</div></div>
   <p class="rbstory">In the year 4030, the human race has long been extinct. On a dying planet starved for resources, the animal kingdom has evolved to establish a civilization composed of five competing nations. As the planet’s condition grows more dire, the nations reluctantly come together to forge a path toward survival. Inspired by designs for space exploration left behind by their human predecessors, the animals dedicate themselves to the ambitious quest of venturing out to a more hospitable planet, bidding Mother Earth farewell.</p>
   <p class="rbstory">An elite crew groomed from the finest ranks of each nation embarks on a daring journey to the newly completed space station, proving Animal’s ability to survive in a space environment in preparation for the harrowing journey that lies ahead as animalkind’s only hope for a future. The fate of Earth’s last remaining children may be determined by the decisions of this small intrepid crew in the harsh environment of space, but the dangers ever encircling the explorers are closing in and it seems not all crewmembers are equally committed to the success of this crucial mission.</p>`],
  ['goal','The goal', `<p>Farewell is a semi-cooperative game for 3 to 6 players. Your animal crew must keep a failing space station alive for <b>3 phases</b>: ${r.C11?'Phase I has 2 rounds and Phases II and III have 3 (8 rounds) [Changed C11]':'3 rounds each (9 rounds)'}. At the same time, each of you chases your own points and a secret role.</p>
   <p>The crew survives together only if the station holds out and Ground Control is funded at the end of every phase. If the crew survives, the player with the most points wins. If the mission fails, everyone loses${alien?' (except a Coward, see Roles)':''}.</p>
   <p>Every action you spend saving Food, Power, O₂ or H₂O is an action you don't spend on your own points. That is the whole game.</p>${vign('crew_conflict')}`],
  ['setup','Setup', `<ul><li>Each player takes a player board, 1 cube of each kind (O, H, C, Al, Au), 1 Research, 1 Publicity, 2 astronaut tokens and 1 Ground Control token, all in their color.${gcp?" With 6 players, the 6th person is the Ground Control player: they take 4 Ground Control tokens and the Mission score card instead, and astronauts take no Ground Control token.":""}</li>
   <li>Health starts at 10. All score markers start at 0.</li>
   <li>Food, Power, O₂ and H₂O start at 20, the top of each track. Funding starts at $0.</li>
   <li>Deal 3 event cards to each player. Lay out 4 upgrade cards face up on Ground Control.</li>
   <li>Put the robot on its dock and the rocket on its load spot (1) at Ground Control. Put 1 Publicity on the Video Camera.</li>
   <li>Shuffle the roles${alien?' (Spy, Politician, Academic, Hoarder, Handyman, Visionary and Coward)':' (Spy, Politician, Academic, Hoarder, Handyman, Visionary)'} and deal 1 face down to each player. Keep yours secret.</li>
   ${r.C7?'<li>Deal each player 1 face-up specialty card (see Specialties).</li>':''}
   <li>Choose a first player.</li></ul>`],
  ['round','A round', `<ol class="rbsteps"><li><b>Events.</b> Everyone draws 1 event card, then secretly puts 1 card from their hand face down in the middle. ${r.C9?'Flip the top card of the event deck: it always happens [Changed C9]. Shuffle the submitted cards and flip more until':'Add 1 card from the deck and shuffle them. Reveal'} ${ev.join(', ').replace(/, (\d)$/,' or $1')} ${r.C9?'events are revealed':'of them'} (Phase I, II, III); the rest are discarded. Revealed events happen right away.</li>
   <li><b>Actions.</b> Starting with the first player and going clockwise, each player places 1 token on an open space and does that action. Keep going around until all tokens are placed. Astronaut tokens go on the station, the Ground Control token goes on Ground Control. If a token has no open space left, it goes unused.</li>
   <li><b>Upkeep.</b> Work across the life-support tracks from left to right. For each one, first move it, then check its color:
     <ul><li><b>Food:</b> −1 per player.</li><li><b>Power:</b> +1 from the solar arrays, minus each Power event in its lane.</li><li><b>O₂:</b> minus each O₂ event in its lane and each open hull breach.</li><li><b>H₂O:</b> minus each H₂O event in its lane.</li></ul>
     Food, O₂ or H₂O in <b class="rbo">orange (6–12)</b>: everyone loses 1 health. In <b class="rbr">red (1–5)</b>: everyone loses 2. Power in orange makes O₂ and H₂O drop 1 more; in red, 2 more. Then add 1 Publicity to the Video Camera, and add anything your built upgrades collect.</li>
   <li><b>Reset.</b> A launched rocket docks at the Docking Bay. Take back your tokens (tokens in the Airlock stay${alien?', and so does a token in the Brig':''}). The starting-player token (the little astronaut with a 1) passes clockwise.</li></ol>
   <p><b>After the last round of each phase</b>${r.C11?' (round 2 in Phase I, round 3 after that)':' (round 3)'}<b>:</b> check funding (see Funding). The robot returns to its dock. ${alien?'A token in the Brig is sent home. ':''}Everyone draws or discards back to 3 cards (not after Phase III: the game is over).</p>`],
  ['events','Event cards', `${vign('o2_leak')}<p>Every event card does two jobs: its picture side is an <b>event</b> that can hit the station, and its colored strip is an <b>order</b> for cubes (see Getting cubes).</p>
   <ul><li><b>Ongoing breakdowns</b> (leaks, shorts, solar damage) go in the lane beside the room they hit: the O₂ Regulator, the H₂O Regulator, or the Space Walk for Power. Each one drains its track every round until someone fixes it. Cards cascade in the lane so every card's bubbles stay visible: the pink bubble is what it drains, the blue bubble is what it costs to fix.</li>
   <li><b>Hull breaches</b> open a numbered hatch. An open breach drains O₂ every round until someone patches it.</li>
   <li><b>One-time events</b> (food poisoning, cost overruns and so on) happen once.</li>
   <li><b>Blockers</b> close a room or a step for this round.</li>
   <li>Some cards say you may <b>play them from your hand</b> at the Control Panel for a personal benefit.</li></ul>
   <p>Fixing a breakdown or patching a breach scores you 1 repair.</p>`],
  ['station','Station rooms', `<p>Each room holds 1 token per round unless it shows more spots. The Laboratory, Library and Medical Center get a second spot with 4 or more players. Rooms are colored by what they give.</p>
   <h4>Vitals</h4><ul>${['o2','h2o','kitchen','med','airlock'].map(room).join('')}<li><b>Space Walk.</b> Only from the Airlock, the round after you went in. Each walker takes 1 Research, 1 Publicity and 1 cube of their choice, then together you may pay to fix Power events. The walker who acts takes their cube first and settles every repair: pay a card in full, or pay part and ask the partner for the rest. Then the partner takes their cube and, in one go, answers every ask (pay the rest to fix it, or refuse: it stays broken and the acting walker takes back what they paid) and may fix any card the acting walker left, paying it all. A fix paid by one walker scores them 1 repair; a shared fix scores each walker half, rounded up. Each walker also scores 1 spacewalk.</li></ul>
   <p class="rbnote">Airlock: your partner can be another player's free token or the robot. Two tokens of one color can't both be inside. Nobody may enter while someone is on the Space Walk this round. To remember who can go out, lay a token on its side when it enters the Airlock and stand it up at Reset: standing tokens are ready to walk. Next round, either token may spacewalk or leave and take another action.</p>
   <h4>Resources</h4><ul>${['comm','supply','reactor','rec'].map(room).join('')}</ul>
   <h4>Points</h4><ul>${['lab','camera','library'].map(room).join('')}</ul>
   <h4>Cards</h4><ul>${['cabin2','cabin4','control'].map(room).join('')}${alien?room('capsule'):''}</ul>
   <h4>Hull breaches</h4><p>Patch an open breach by taking its hatch space and paying: ${[1,2,3,4].map(h=>`<b>${h}</b> ${costText(FW.HOLES[h].cost)} (drains ${FW.HOLES[h].loss} O₂ a round)`).join(', ')}.</p>`],
  ['gc','Ground Control', `<p>${gcp ? 'The Ground Control player places all Ground Control tokens (see below). Astronauts have none.' : 'Each player has 1 Ground Control token a round.'} Each space holds 1 token.</p>
   <ul>${['lobby','food','robot','draw1'].map(room).join('')}
   ${single ? room('load') : `<li><b>Load (5 spots, one per cube color).</b> Take a color: every face-up order card showing that color goes on the rocket. A card showing two colors loads whole.</li>`}
   ${room('launch')}</ul>`],
  ...(r.C12 ? [['gcplayer','Six players: the Ground Control player', `<p>With 6 players, one person runs Ground Control from Earth instead of flying. The other 5 are astronauts${gcp?'':' (with fewer than 6 players, skip this section)'}.</p>
   <ul><li><b>Ground Control</b> has 4 Ground Control tokens a round (5 with Surge Staffing), takes turns in the normal clockwise order, and controls the robot when it is free. No astronauts, health, cubes, hand or role.</li>
   <li><b>Astronauts</b> have no Ground Control token. Ask Ground Control for what you need: orders loaded, a launch, Lobby Congress, the robot.</li>
   <li>Events that help "the starting player" with Ground Control (Surge Staffing, Innovative Solution) go to Ground Control. Ground Control is never the first player.</li>
   <li>Ground Control can win only if the crew survives. It scores the public <b>Mission score card</b>, which everyone can see during the game:</li></ul>
   <table class="rbt"><tr><th>Mission score card</th></tr>${FW.GC_SCORE_CARD.map(([k,t])=>`<tr><td>${esc(t)}</td></tr>`).join('')}</table>`]] : []),
  ['cubes','Getting cubes', `${vign('rocket')}<ol class="rbsteps"><li><b>Order.</b> At the Comm Link, send any cards from your hand to the Orders pile at Ground Control. Orders lie face up; anyone may look.</li>
   <li><b>Load.</b> ${single?'At the Load space, choose which order cards go on the rocket, as many as fit.':'Take a Load spot to put every order showing that color on the rocket.'} The rocket holds 20 cubes. Food tokens from Food Shipment ride along and don't count. ${r.C6?'Orders that don\'t fit wait for the next flight.':'Orders that don\'t fit are discarded.'}</li>
   <li><b>Launch.</b> Take Launch to move the rocket to the launch pad (2). At the end of that round it docks at the Docking Bay (3).</li>
   <li><b>Unload.</b> At the Docking Bay, add the food to the Food track (each food token is worth 2 Food per player). You take 3 cubes, then each player clockwise takes 3, round after round, until the rocket is empty. Once only one kind of cube is left, just keep handing them out 3 at a time [Changed: no choice left to make]. The rocket then goes back to Ground Control.</li></ol>
   <p>The Nuclear Reactor and the Rec Room are the other ways to get the cubes you need.</p>
   <p class="rbnote">The box holds 40 O, 35 H, 20 C, 20 Al and 12 Au, enough for the busiest games.</p>`],
  ['health','Life support and health', `${vign('medical')}<ul><li>Each track runs from 20 down to 0. Green is 13–20, orange 6–12, red 1–5.</li>
   <li>If a track hits 0, every player permanently loses a token, and their health resets to full.</li>
   <li>Health runs from 10 down. At 1 you are too weak to work: you have 1 fewer astronaut token each round until healed. At 0 you lose a token for good (it counts as dead), and your health resets to 10.</li>
   <li>The Medical Center gives 3 health.</li></ul>`],
  ['funding','Funding', `${vign('earth_ground')}<p>Send Research and Publicity to Ground Control through the Comm Link, then take Lobby Congress: each one sent becomes $100M of funding.</p>
   <p>Funding must reach <b>${goals[0]}</b> by the end of Phase I, <b>${goals[1]}</b> by Phase II and <b>${goals[2]}</b> by Phase III. If it falls short at a phase end, the mission is over.</p>`],
  ['upgrades','Upgrades', `<p>At the Control Panel, build 1 face-up upgrade: pay its cost, move your Upgrades marker up 1, and put the card on the room it improves (Advertising Campaign and Streamlined Supply Chains have no room). Refill the row. Its effect starts right away and helps everyone.${r.C10?' Costs below already include 1 less Research than the original cards (never under 1) [Changed C10].':''}</p>
   <table class="rbt"><tr><th>Upgrade</th><th>Cost</th><th>Effect</th></tr>${FW.UPGRADES.map(u=>`<tr><td><b>${esc(u.name)}</b></td><td>${esc(costText(Object.assign({}, r.C4&&u.costC4?u.costC4:u.cost, r.C10?{R:Math.max(1,((r.C4&&u.costC4?u.costC4:u.cost).R||0)-1)}:{})))}</td><td>${esc(u.text)}</td></tr>`).join('')}</table>`],
  ['roles','Roles', `<p>Your role is secret until the end. It adds bonus points.</p><div class="rbroles">${FW.ROLES.filter(x=>alien||x.id!=='coward').map(x=>`<div class="rbrole"><div class="rbart">${(A.roles||{})[x.id]||''}</div><div><b>${esc(x.name)}</b><span>${esc(x.text)}</span></div></div>`).join('')}</div>`],
  ...(r.C7?[['spec','Specialties', `<p>Your specialty is face up and lasts all game.</p><div class="rbroles">${FW.CHARACTERS.map(c=>`<div class="rbrole"><div class="rbart">${(A.chars||{})[c.id]||''}</div><div><b>${esc(c.name)}</b><span>${esc(c.text)}</span></div></div>`).join('')}</div>`]]:[]),
  ['end','End of the game and scoring', `<p>The game ends after Phase III, when funding falls short at a phase end, or when every token is dead or sent home. Only a crew that survives Phase III with funding met can win.</p>
   <p>Score each of your four tracks with this table, lose 2 points for each of your tokens that died or was sent home, then add your role bonus.</p>${scoreRows()}`],
  ['level','Difficulty', `<p>Difficulty changes one thing only: how many events are revealed each round. Easy reveals phase + 0, Normal phase + 1 (the standard game), Hard phase + 3.${r.C8?' Player count adjusts it too: 3 players reveal 1 fewer, 5 or 6 players 1 more.':''}</p>
   <p>This game: <b>${esc(d.name)}</b>${s?`, ${n} players`:''}: ${ev.join(' / ')} events a round in Phases I / II / III. The Ground Control main screen shows the count for each phase.</p>`]
  ];
  const bg = FW.COLORS.map((c,i)=>[0,1,2].map(j=>{ const k=i*3+j; return `<span style="top:${(k*37)%100}%;${k%2?'right':'left'}:${(k*13)%9-3}%;transform:rotate(${(k*47)%60-30}deg) scaleX(${k%2?-1:1})">${FW.meeple(c.hex, 70+((k*17)%50), '')}</span>`; }).join('')).join('');
  return `<div class="rulebook"><div class="rbcritters" aria-hidden="true">${bg}</div><nav class="rbnav" data-nosym>${sections.map(([id,t])=>`<a href="#rb-${id}" data-rb="${id}">${esc(t)}</a>`).join('')}</nav>
    <div class="rbbody">${sections.map(([id,t,h])=>`<section id="rb-${id}"><h3>${esc(t)}</h3>${h}</section>`).join('')}</div></div>`;
};
})();
