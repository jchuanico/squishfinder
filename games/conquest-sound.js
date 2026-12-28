/* Flag Conquest: an original score and sound effects, made live in the browser. */
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const Sound=(()=>{
  let ctx=null, master, music, sfx, rev, noiseBuf, on=true, started=false, nextBar=0, bar=0;
  const BPM=92, BEAT=60/BPM, BAR=BEAT*4, S16=BEAT/4;
  const mf=m=>440*Math.pow(2,(m-69)/12);
  function init(){
    if(ctx) return;
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
    ctx=new AC();
    const comp=ctx.createDynamicsCompressor(); comp.threshold.value=-16; comp.ratio.value=3.5; comp.connect(ctx.destination);
    master=ctx.createGain(); master.gain.value=.9; master.connect(comp);
    rev=ctx.createConvolver(); rev.buffer=impulse(3.4);
    const revOut=ctx.createGain(); revOut.gain.value=.55; rev.connect(revOut); revOut.connect(master);
    music=ctx.createGain(); music.gain.value=on?.6:0; music.connect(master); music.connect(rev);
    sfx=ctx.createGain(); sfx.gain.value=.75; sfx.connect(master);
    const sr=ctx.createGain(); sr.gain.value=.25; sfx.connect(sr); sr.connect(rev);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
    const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  }
  function impulse(sec){const len=Math.floor(ctx.sampleRate*sec);const b=ctx.createBuffer(2,len,ctx.sampleRate);for(let ch=0;ch<2;ch++){const d=b.getChannelData(ch);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.8);}return b;}
  function env(g,t,a,peak,hold,rel){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+a);g.gain.setValueAtTime(peak,t+a+hold);g.gain.exponentialRampToValueAtTime(.0001,t+a+hold+rel);}
  function osc(type,freq,t,dur,dest,o){
    o=o||{}; const a=o.a??.01, peak=o.peak??.1, rel=o.rel??.2;
    const os=ctx.createOscillator(); os.type=type; os.frequency.setValueAtTime(freq,t); if(o.detune) os.detune.value=o.detune;
    if(o.glide) os.frequency.exponentialRampToValueAtTime(o.glide,t+dur);
    const g=ctx.createGain(); let node=os;
    if(o.filter){const f=ctx.createBiquadFilter();f.type='lowpass';f.Q.value=o.q??.7;
      if(o.fEnv){f.frequency.setValueAtTime(o.fEnv[0],t);f.frequency.exponentialRampToValueAtTime(o.fEnv[1],t+o.fEnv[2]);}else f.frequency.setValueAtTime(o.filter,t);
      os.connect(f);node=f;}
    node.connect(g); g.connect(dest); env(g,t,a,peak,Math.max(0,dur-a),rel); os.start(t); os.stop(t+dur+rel+.05);
  }
  function noise(t,dur,lvl,type,freq,dest,a){a=a||.002;const s=ctx.createBufferSource();s.buffer=noiseBuf;const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=freq;const g=ctx.createGain();env(g,t,a,lvl,0,dur);s.connect(f);f.connect(g);g.connect(dest);s.start(t,Math.random());s.stop(t+a+dur+.1);}
  // ---- instruments ----
  function pad(t,notes,dur,lvl){for(const m of notes)for(const d of[-9,9])osc('sawtooth',mf(m),t,dur,music,{a:.9,peak:lvl,rel:1.3,detune:d,filter:950,q:.5});}
  function ost(t,notes,lvl){const pat=[0,1,2,1,0,1,2,3,0,1,2,1,3,2,1,2];for(let i=0;i<16;i++){const acc=i%4===0?1.4:1;osc('sawtooth',mf(notes[pat[i]]+12),t+i*S16,S16*.55,music,{a:.005,peak:lvl*acc,rel:.1,filter:1700,q:1});}}
  function bass(t,root,dur,lvl){osc('sawtooth',mf(root),t,dur,music,{a:.06,peak:lvl,rel:.5,filter:300});osc('sine',mf(root-12),t,dur,music,{a:.06,peak:lvl*1.3,rel:.5});}
  function braam(t,root){for(const d of[-8,0,8])osc('sawtooth',mf(root),t,2.1,music,{a:.08,peak:.06,rel:1.5,detune:d,filter:1,fEnv:[160,1500,.9],q:2.2});osc('sawtooth',mf(root+12),t,2.1,music,{a:.1,peak:.035,rel:1.5,filter:1,fEnv:[200,1900,1],q:2});}
  function taiko(t,big){const o=ctx.createOscillator();o.type='sine';o.frequency.setValueAtTime(big?110:150,t);o.frequency.exponentialRampToValueAtTime(big?38:62,t+.35);const g=ctx.createGain();env(g,t,.004,big?.95:.45,0,big?.75:.35);o.connect(g);g.connect(music);o.start(t);o.stop(t+1.1);noise(t,.14,big?.4:.22,'lowpass',big?750:1300,music);}
  function whistle(t,m,dur,lvl){const o=ctx.createOscillator();o.type='triangle';o.frequency.value=mf(m);const lfo=ctx.createOscillator();lfo.frequency.value=5.4;const lg=ctx.createGain();lg.gain.setValueAtTime(0,t);lg.gain.linearRampToValueAtTime(mf(m)*.007,t+Math.min(dur,.4));lfo.connect(lg);lg.connect(o.frequency);const g=ctx.createGain();env(g,t,.05,lvl,Math.max(0,dur-.05),.2);o.connect(g);g.connect(music);o.start(t);lfo.start(t);o.stop(t+dur+.35);lfo.stop(t+dur+.35);}
  function horn(t,m,dur,lvl){for(const d of[-6,6])osc('sawtooth',mf(m),t,dur,music,{a:.12,peak:lvl,rel:.4,detune:d,filter:1250,q:.8});}
  function cymbal(t){noise(t,2.6,.06,'highpass',5200,music,.7);}
  function roll(t){for(let i=0;i<16;i++)noise(t+i*S16,.06,.025+.11*i/16,'bandpass',2300,music);}
  // ---- original score: D minor, i-VI-III-VII, Celtic whistle over taiko + strings ----
  const CH=[[50,53,57,62],[46,50,53,58],[48,53,57,60],[48,52,55,60],[50,53,57,62],[46,50,53,58],[48,52,55,60],[49,52,57,61]];
  const ROOT=[38,34,41,36,38,34,36,33];
  const MEL=[[[69,1],[74,1.5],[76,.5],[77,1]],[[77,1.5],[76,.5],[74,1],[72,1]],[[69,2],[72,1],[77,1]],[[76,1.5],[74,.5],[72,1],[67,1]],
             [[69,1],[74,1.5],[76,.5],[77,1]],[[79,1.5],[77,.5],[76,1],[74,1]],[[76,1.5],[77,.5],[79,1],[76,1]],[[74,2],[73,1],[69,1]]];
  function scheduleBar(b,t){
    const i=b%8, p=Math.floor(b/8)%4, full=(p===1||p===2), med=(p===3);
    pad(t,CH[i],BAR,full?.016:.02);
    bass(t,ROOT[i],BAR*.95,full?.075:.045);
    if(full||med) ost(t,CH[i],full?.026:.016);
    if(full){ if(i%2===0) braam(t,ROOT[i]); if(i===0) cymbal(t);
      [0,8].forEach(s=>taiko(t+s*S16,true)); [6,10,14,15].forEach(s=>taiko(t+s*S16,false)); }
    else if(med){ taiko(t,true); taiko(t+8*S16,false); }
    else if(i===0) taiko(t,true);
    if((p===0||p===2)&&i===7) roll(t);
    let tt=t;
    for(const [m,beats] of MEL[i]){ const dur=beats*BEAT*.96;
      if(p===0) whistle(tt,m,dur,.07);
      else if(p===1){ horn(tt,m-12,dur,.03); }
      else if(p===2){ horn(tt,m-12,dur,.032); whistle(tt,m,dur,.06); }
      else whistle(tt,m,dur,.05);
      tt+=beats*BEAT; }
  }
  function tick(){
    if(!ctx) return;
    if(nextBar<ctx.currentTime-.05) nextBar=ctx.currentTime+.1;
    while(nextBar<ctx.currentTime+.45){ if(on) scheduleBar(bar,nextBar); bar++; nextBar+=BAR; }
  }
  function start(){ init(); if(!ctx) return; if(ctx.state==='suspended') ctx.resume(); if(!started){started=true;nextBar=ctx.currentTime+.15;setInterval(tick,110);tick();} }
  function setOn(v){ on=v; if(music) music.gain.setTargetAtTime(v?.6:0,ctx.currentTime,.25); }
  function tone(type,m,dur,lvl,dt,o){ if(!ctx) return; const t=ctx.currentTime+(dt||0); osc(type,mf(m),t,dur,sfx,Object.assign({a:.01,peak:lvl,rel:.15},o||{})); }
  const fx={
    click(){tone('triangle',84,.05,.07);},
    place(){if(!ctx)return;const t=ctx.currentTime;osc('sine',620,t,.09,sfx,{peak:.14,rel:.08,glide:1050});},
    dice(fast){if(!ctx)return;const t=ctx.currentTime;const n=fast?4:8;for(let k=0;k<n;k++)noise(t+k*(fast?.06:.085)+Math.random()*.03,.03,.3,'bandpass',2200+Math.random()*1800,sfx);},
    win(){[74,78,81].forEach((m,i)=>tone('triangle',m,.16,.12,i*.08));},
    lose(){[55,50].forEach((m,i)=>tone('sawtooth',m,.22,.08,i*.12,{filter:900}));},
    draw(){[69,69].forEach((m,i)=>tone('square',m,.08,.05,i*.12,{filter:1500}));},
    capture(){[62,66,69,74].forEach((m,i)=>tone('sawtooth',m,i===3?.6:.14,.07,i*.11,{filter:2200}));if(ctx)taikoFx();},
    alarm(){[70,65].forEach((m,i)=>tone('sawtooth',m,.2,.06,i*.16,{filter:1400}));},
    fanfare(){[62,66,69,74,78,81].forEach((m,i)=>tone('sawtooth',m,i===5?1.2:.18,.07,i*.13,{filter:2600}));if(ctx)taikoFx();},
    doom(){[50,46,45].forEach((m,i)=>tone('sawtooth',m,.6,.08,i*.4,{filter:700}));},
  };
  function taikoFx(){const t=ctx.currentTime;const o=ctx.createOscillator();o.type='sine';o.frequency.setValueAtTime(120,t);o.frequency.exponentialRampToValueAtTime(40,t+.35);const g=ctx.createGain();env(g,t,.004,.8,0,.6);o.connect(g);g.connect(sfx);o.start(t);o.stop(t+.9);}
  return {start,setOn,isOn:()=>on,fx};
})();
