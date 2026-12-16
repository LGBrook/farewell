// Sound: turn chimes and effects, synthesized with Web Audio (no sound files).
(function(){
const FW = globalThis.FW;
let ctx = null, master = null;
const S = FW.sound = { settings:{on:true, vol:0.6, chime:'bell', fx:true} };
function ac(){
  if(ctx) return ctx;
  const C = globalThis.AudioContext || globalThis.webkitAudioContext; if(!C) return null;
  try{ ctx = new C(); master = ctx.createGain(); master.connect(ctx.destination); }catch(e){ ctx = null; }
  return ctx;
}
// keep the audio device awake while the tab is in the background, so the turn chime still plays
let hum = null;
S.keepAlive = on => { const c = ac(); if(!c) return; if(on){ if(hum || c.state!=='running') return; const o = c.createOscillator(), g = c.createGain(); g.gain.value = 0.0001; o.frequency.value = 30; o.connect(g); g.connect(c.destination); o.start(); hum = o; } else if(hum){ try{ hum.stop(); }catch(e){} hum = null; } };
S.unlock = () => { const c = ac(); if(c && c.state==='suspended') c.resume().catch(()=>{}); };
function tone(f, t0, dur, {type='sine', vol=0.3, to=null, attack=0.005}={}){
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if(to) o.frequency.exponentialRampToValueAtTime(to, t0+dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0+attack); g.gain.exponentialRampToValueAtTime(0.0001, t0+dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0+dur+0.05);
}
function noise(t0, dur, {vol=0.2, from=400, to=4000, q=1}={}){
  const len = Math.floor(ctx.sampleRate*dur), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  for(let i=0;i<len;i++) d[i] = Math.random()*2-1;
  const src = ctx.createBufferSource(); src.buffer = b;
  const f = ctx.createBiquadFilter(); f.type='bandpass'; f.Q.value=q; f.frequency.setValueAtTime(from,t0); f.frequency.exponentialRampToValueAtTime(to,t0+dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(vol,t0+dur*0.3); g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(t0); src.stop(t0+dur);
}
S.CHIMES = {
  bell:  {name:'Station bell', play:t=>{ tone(880,t,1.2,{vol:.3}); tone(1320,t,0.9,{vol:.15}); tone(660,t+0.18,1.3,{vol:.25}); }},
  radio: {name:'Radio beeps', play:t=>{ tone(1000,t,0.09,{type:'square',vol:.12}); tone(1000,t+0.14,0.09,{type:'square',vol:.12}); tone(1400,t+0.28,0.14,{type:'square',vol:.12}); }},
  ping:  {name:'Soft ping', play:t=>{ tone(1568,t,0.7,{vol:.2}); }},
  orbit: {name:'Orbit arpeggio', play:t=>{ [523,659,784,1047].forEach((f,i)=>tone(f,t+i*0.09,0.5,{type:'triangle',vol:.2})); }},
  off:   {name:'No chime', play:()=>{}}
};
const FX = {
  place:  t=>{ tone(320,t,0.12,{type:'triangle',vol:.25,to:160}); },
  good:   t=>{ tone(660,t,0.25,{type:'triangle',vol:.2}); tone(990,t+0.1,0.35,{type:'triangle',vol:.2}); },
  bad:    t=>{ tone(240,t,0.3,{type:'sawtooth',vol:.08}); tone(190,t+0.32,0.4,{type:'sawtooth',vol:.08}); },
  reveal: t=>{ noise(t,0.6,{vol:.18,from:300,to:3000}); tone(440,t+0.35,0.4,{vol:.12}); },
  rocket: t=>{ noise(t,1.4,{vol:.25,from:120,to:900,q:0.7}); },
  card:   t=>{ noise(t,0.12,{vol:.12,from:2000,to:5000,q:2}); },
  win:    t=>{ [523,659,784,1047,1319].forEach((f,i)=>tone(f,t+i*0.12,0.7,{type:'triangle',vol:.22})); },
  lose:   t=>{ [440,392,349,262].forEach((f,i)=>tone(f,t+i*0.22,0.6,{type:'triangle',vol:.2})); }
};
S.FX_NAMES = Object.keys(FX);
function ready(){ const st = S.settings; if(!st.on || st.vol<=0) return false; if(!ac()) return false; master.gain.value = st.vol; if(ctx.state==='suspended') ctx.resume().catch(()=>{}); return true; }
S.chime = (name) => { if(!ready()) return; (S.CHIMES[name||S.settings.chime]||S.CHIMES.bell).play(ctx.currentTime+0.02); };
S.fx = (name) => { if(!S.settings.fx || !ready() || !FX[name]) return; FX[name](ctx.currentTime+0.02); };
})();
