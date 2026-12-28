/* Trivia 2032: thinking music and sound effects, all made live in the browser. */
const store={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v);}catch(e){return d;}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}};const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const Snd=(()=>{
  let ctx=null,master,musicBus,sfxBus,rev,noiseBuf,musicOn=store.get('sf_claw_music',true),sfxOn=store.get('sf_claw_sfx',true);
  let playing=false,nextT=0,step=0,timer=null,lastHover=0;
  const BPM=132,E=60/BPM/2; // eighth note
  const mf=m=>440*Math.pow(2,(m-69)/12);
  function init(){if(ctx)return true;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;try{ctx=new AC();}catch(e){return false;}
    const comp=ctx.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=3;comp.connect(ctx.destination);
    master=ctx.createGain();master.gain.value=.9;master.connect(comp);
    musicBus=ctx.createGain();musicBus.gain.value=0;musicBus.connect(master);
    sfxBus=ctx.createGain();sfxBus.gain.value=sfxOn?.9:0;sfxBus.connect(master);
    rev=ctx.createConvolver();const len=ctx.sampleRate*1.6,b=ctx.createBuffer(2,len,ctx.sampleRate);for(let ch=0;ch<2;ch++){const d=b.getChannelData(ch);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);}rev.buffer=b;
    const rg=ctx.createGain();rg.gain.value=.22;rev.connect(rg);rg.connect(master);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const nd=noiseBuf.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
    return true;}
  function resume(){if(init()&&ctx.state==='suspended')ctx.resume();}
  function env(g,t,a,p,d){g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(p,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);}
  function tone(type,f,t,a,p,d,dest,o){o=o||{};const s=ctx.createOscillator();s.type=type;s.frequency.setValueAtTime(f,t);if(o.to)s.frequency.exponentialRampToValueAtTime(o.to,t+(o.toT||a+d));if(o.det)s.detune.value=o.det;
    const g=ctx.createGain();env(g,t,a,p,d);let n=s;if(o.lp){const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.frequency.value=o.lp;fl.Q.value=o.q||.7;s.connect(fl);n=fl;}
    n.connect(g);g.connect(dest);if(o.rev)g.connect(rev);s.start(t);s.stop(t+a+d+.05);return s;}
  function noise(t,a,p,d,type,f,q,dest,f2){const s=ctx.createBufferSource();s.buffer=noiseBuf;const fl=ctx.createBiquadFilter();fl.type=type;fl.frequency.setValueAtTime(f,t);if(f2)fl.frequency.exponentialRampToValueAtTime(f2,t+a+d);fl.Q.value=q||1;
    const g=ctx.createGain();env(g,t,a,p,d);s.connect(fl);fl.connect(g);g.connect(dest);s.start(t,Math.random()*.5);s.stop(t+a+d+.05);}
  // ---- original "think" tune: walking bass, bouncy vibraphone melody, ticking clock ----
  const CH=[[53,57,60],[58,62,65],[55,58,60,64],[53,57,60],[50,53,57],[58,62,65],[55,58,60,64],[53,57,60]];
  const BASS=[[41,45,48,45],[46,50,53,50],[48,52,55,52],[41,48,53,48],[38,41,45,41],[46,45,43,41],[48,47,48,52],[41,43,45,48]];
  const MEL=[ // [eighth-step, midi, length in eighths]
    [[0,77,2],[2,72,2],[4,69,2],[6,72,2]],
    [[0,74,3],[3,72,1],[4,70,2],[6,69,2]],
    [[0,67,2],[2,69,1],[3,70,1],[4,72,2],[6,76,2]],
    [[0,77,4],[4,72,2]],
    [[0,81,2],[2,79,1],[3,77,1],[4,76,2],[6,74,2]],
    [[0,72,2],[2,70,2],[4,69,2],[6,67,2]],
    [[0,65,1],[1,69,1],[2,72,1],[3,77,1],[4,76,2],[6,79,2]],
    [[0,77,4],[5,72,1],[6,74,1],[7,76,1]]];
  function vib(t,m,len,v){const d=len*E;tone('sine',mf(m),t,.005,v,d*1.6,musicBus,{rev:true});tone('sine',mf(m)*4,t,.003,v*.18,d*.5,musicBus);tone('triangle',mf(m),t,.004,v*.35,d*.8,musicBus);}
  function bass(t,m){tone('triangle',mf(m),t,.01,.26,E*1.8,musicBus,{lp:700});tone('sine',mf(m),t,.01,.22,E*1.9,musicBus);}
  function stab(t,ch){for(const m of ch)tone('square',mf(m+12),t,.004,.022,E*.6,musicBus,{lp:2200});}
  function tick(t,acc){noise(t,.001,acc?.12:.07,.03,'bandpass',acc?2600:3600,6,musicBus);}
  function brush(t){noise(t,.01,.035,E*.9,'highpass',6000,.7,musicBus);}
  function schedStep(i,t){const bar=Math.floor(i/8)%8,s=i%8;
    if(s%2===0)bass(t,BASS[bar][s/2]);
    if(s===2||s===6)stab(t,CH[bar]);
    tick(t,s%2===0);if(s%2===1)brush(t);
    for(const [st,m,len] of MEL[bar])if(st===s)vib(t,m,len,.11);}
  function loop(){if(!ctx)return;while(nextT<ctx.currentTime+.15){schedStep(step,nextT);step++;nextT+=E;}}
  function musicStart(){if(!init())return;resume();step=0;nextT=ctx.currentTime+.06;musicBus.gain.cancelScheduledValues(ctx.currentTime);
    musicBus.gain.setTargetAtTime(musicOn?.55:0,ctx.currentTime,.08);if(!timer)timer=setInterval(loop,40);playing=true;}
  function musicStop(fade){if(!ctx)return;musicBus.gain.cancelScheduledValues(ctx.currentTime);musicBus.gain.setTargetAtTime(0,ctx.currentTime,fade||.15);
    setTimeout(()=>{if(timer&&musicBus.gain.value<.01){clearInterval(timer);timer=null;playing=false;}},900);}
  // ---- effects ----
  const fx={
    hover(){if(!ctx||!sfxOn)return;const n=performance.now();if(n-lastHover<60)return;lastHover=n;tone('sine',1900,ctx.currentTime,.002,.03,.03,sfxBus);},
    click(){if(!ctx)return;const t=ctx.currentTime;tone('sine',520,t,.002,.35,.09,sfxBus,{to:980,toT:.06});noise(t,.001,.12,.03,'bandpass',3000,2,sfxBus);},
    ding(){if(!ctx)return;const t=ctx.currentTime;
      const bell=(f,t0,v)=>{[[1,1,1.6],[2.76,.45,.9],[5.4,.25,.45],[8.93,.12,.25],[.5,.2,1.4]].forEach(([r,a,d])=>tone('sine',f*r,t0,.002,v*a,d,sfxBus,{rev:true}));};
      bell(1318.5,t,.42);bell(1975.5,t+.11,.26);},
    tuba(){if(!ctx)return;const t=ctx.currentTime;const notes=[[43,.34],[42,.34],[41,.34],[40,1.25]];let tt=t;
      notes.forEach(([m,d],i)=>{const last=i===3;const o=ctx.createOscillator();o.type='sawtooth';const o2=ctx.createOscillator();o2.type='square';
        o.frequency.setValueAtTime(mf(m)*1.04,tt);o.frequency.exponentialRampToValueAtTime(mf(m),tt+.07);o2.frequency.setValueAtTime(mf(m)*.5,tt);
        if(last){const l=ctx.createOscillator();l.frequency.value=5.5;const lg=ctx.createGain();lg.gain.setValueAtTime(0,tt);lg.gain.linearRampToValueAtTime(mf(m)*.03,tt+.4);l.connect(lg);lg.connect(o.frequency);l.start(tt);l.stop(tt+d+.1);
          o.frequency.setValueAtTime(mf(m),tt+.5);o.frequency.exponentialRampToValueAtTime(mf(m)*.94,tt+d);}
        const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.Q.value=4;fl.frequency.setValueAtTime(260,tt);fl.frequency.exponentialRampToValueAtTime(900,tt+.12);fl.frequency.exponentialRampToValueAtTime(last?380:320,tt+d);
        const g=ctx.createGain();g.gain.setValueAtTime(.0001,tt);g.gain.exponentialRampToValueAtTime(.5,tt+.05);g.gain.setValueAtTime(.5,tt+d*.7);g.gain.exponentialRampToValueAtTime(.0001,tt+d);
        const g2=ctx.createGain();g2.gain.value=.35;o.connect(fl);o2.connect(g2);g2.connect(fl);fl.connect(g);g.connect(sfxBus);o.start(tt);o2.start(tt);o.stop(tt+d+.05);o2.stop(tt+d+.05);tt+=d+.04;});},
    tick(hi){if(!ctx)return;const t=ctx.currentTime;tone('sine',hi?1500:1100,t,.001,.2,.05,sfxBus);noise(t,.001,.1,.02,'bandpass',2500,5,sfxBus);},
    whoosh(){if(!ctx)return;const t=ctx.currentTime;noise(t,.08,.25,.35,'bandpass',400,1.2,sfxBus,3500);},
    swish(){if(!ctx)return;const t=ctx.currentTime;noise(t,.03,.1,.22,'bandpass',1800,1,sfxBus,600);},
    sparkle(){if(!ctx)return;const t=ctx.currentTime;[84,88,91,96,100].forEach((m,i)=>tone('sine',mf(m),t+i*.05,.002,.12,.3,sfxBus,{rev:true}));},
    fanfare(stars){if(!ctx)return;const t=ctx.currentTime;const seq=stars>=2?[[60,.14],[64,.14],[67,.14],[72,.6]]:[[60,.2],[64,.2],[67,.5]];let tt=t;
      for(const [m,d] of seq){for(const o of [0,7])tone('sawtooth',mf(m+o),tt,.02,.08,d,sfxBus,{lp:2400,rev:true});tt+=d*.9;}
      if(stars>=3)setTimeout(()=>fx.sparkle(),700);},
  };
  return Object.assign({init,resume,musicStart,musicStop,
    setMusic(v){musicOn=v;store.set('sf_claw_music',v);if(ctx&&playing)musicBus.gain.setTargetAtTime(v?.55:0,ctx.currentTime,.1);},
    setSfx(v){sfxOn=v;store.set('sf_claw_sfx',v);if(ctx)sfxBus.gain.setTargetAtTime(v?.9:0,ctx.currentTime,.05);},
    music:()=>musicOn,sfx:()=>sfxOn,ctx:()=>ctx},fx);
})();
