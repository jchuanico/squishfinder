/* Marble Nations Cup: music and sounds, all made live in the browser. */
export const Snd = (()=>{
  let musicOn=true,sfxOn=true,lastGlass=0,ctx=null,master,musicGain,sfxGain,comp,delay,delayGain,enabled=true,running=false,timer=null;
  const BPM=122,STEP=60/BPM/4;let nextTime=0,step=0;
  const CH=[ // [bass root midi, pad chord midis, arp notes]
    [45,[57,60,64,67],[69,72,76,79]],[41,[53,57,60,64],[65,69,72,76]],[48,[60,64,67,71],[72,76,79,83]],[43,[55,59,62,69],[67,71,74,81]]];
  const f=m=>440*Math.pow(2,(m-69)/12);
  function init(){
    if(ctx)return; ctx=new (window.AudioContext||window.webkitAudioContext)();
    comp=ctx.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=4;comp.attack.value=.01;comp.release.value=.2;
    master=ctx.createGain();master.gain.value=enabled?1:0;comp.connect(master);master.connect(ctx.destination);
    musicGain=ctx.createGain();musicGain.gain.value=musicOn?.55:0;musicGain.connect(comp);
    sfxGain=ctx.createGain();sfxGain.gain.value=sfxOn?.8:0;sfxGain.connect(comp);
    delay=ctx.createDelay(1);delay.delayTime.value=STEP*3;delayGain=ctx.createGain();delayGain.gain.value=.38;
    const dfilt=ctx.createBiquadFilter();dfilt.type='lowpass';dfilt.frequency.value=2200;
    delay.connect(dfilt);dfilt.connect(delayGain);delayGain.connect(delay);delayGain.connect(musicGain);
  }
  function noise(len){const b=ctx.createBuffer(1,ctx.sampleRate*len,ctx.sampleRate);const d=b.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;return b}
  let noiseBuf;
  function env(g,t,a,peak,d,sus=0){g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+a);g.gain.exponentialRampToValueAtTime(Math.max(sus,.0005),t+a+d)}
  function kick(t){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.setValueAtTime(160,t);o.frequency.exponentialRampToValueAtTime(42,t+.13);env(g,t,.003,.9,.32);o.connect(g);g.connect(musicGain);o.start(t);o.stop(t+.4)}
  function hat(t,v){const s=ctx.createBufferSource();s.buffer=noiseBuf;const hp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=7500;const g=ctx.createGain();env(g,t,.001,v,.045);s.connect(hp);hp.connect(g);g.connect(musicGain);s.start(t);s.stop(t+.08)}
  function clap(t){const s=ctx.createBufferSource();s.buffer=noiseBuf;const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=1400;bp.Q.value=.9;const g=ctx.createGain();env(g,t,.002,.22,.16);s.connect(bp);bp.connect(g);g.connect(musicGain);g.connect(delay);s.start(t);s.stop(t+.25)}
  function bass(t,midi,len){const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=f(midi);const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.Q.value=6;lp.frequency.setValueAtTime(420,t);lp.frequency.exponentialRampToValueAtTime(140,t+len);const g=ctx.createGain();env(g,t,.005,.28,len);o.connect(lp);lp.connect(g);g.connect(musicGain);o.start(t);o.stop(t+len+.05)}
  function pad(t,chord,len){const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.setValueAtTime(500,t);lp.frequency.linearRampToValueAtTime(1300,t+len*.6);lp.frequency.linearRampToValueAtTime(500,t+len);const g=ctx.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.05,t+len*.35);g.gain.linearRampToValueAtTime(0,t+len);lp.connect(g);g.connect(musicGain);g.connect(delay);
    chord.forEach((m,i)=>{[-6,6].forEach(det=>{const o=ctx.createOscillator();o.type=i%2?'sawtooth':'triangle';o.frequency.value=f(m);o.detune.value=det;o.connect(lp);o.start(t);o.stop(t+len)})})}
  function pluck(t,midi){const o=ctx.createOscillator();o.type='triangle';o.frequency.value=f(midi);const g=ctx.createGain();env(g,t,.004,.11,.28);o.connect(g);g.connect(musicGain);g.connect(delay);o.start(t);o.stop(t+.35)}
  const BASSPAT=[1,0,0,1,0,0,1,0,1,0,0,1,0,1,0,0],ARPPAT=[0,0,1,0,0,0,1,0,0,1,0,0,0,1,0,1];
  function schedule(){
    while(nextTime<ctx.currentTime+.12){
      const bar=Math.floor(step/16),s16=step%16,ch=CH[bar%4];
      if(s16%4===0)kick(nextTime);
      if(s16===4||s16===12)clap(nextTime);
      hat(nextTime,s16%4===2?.13:(s16%2?.05:.03));
      if(BASSPAT[s16])bass(nextTime,ch[0]+(s16===8||s16===13?12:0),STEP*(s16===0?1.6:.9));
      if(s16===0)pad(nextTime,ch[1],STEP*16+.1);
      if(ARPPAT[s16]&&(bar%2||s16>6))pluck(nextTime+.001,ch[2][(step*7+bar)%4]);
      nextTime+=STEP;step++;
    }
  }
  function startMusic(){init();if(running)return;noiseBuf=noiseBuf||noise(1);if(ctx.state==='suspended')ctx.resume();running=true;nextTime=ctx.currentTime+.05;step=0;timer=setInterval(schedule,30)}
  function stopMusic(){if(timer)clearInterval(timer);timer=null;running=false}
  function setEnabled(v){enabled=v;if(master)master.gain.setTargetAtTime(v?1:0,ctx.currentTime,.05)}
  // SFX
  let lastBump=0;
  function bump(intensity){if(!ctx||!enabled)return;const now=ctx.currentTime;if(now-lastBump<.03)return;lastBump=now;
    const v=Math.min(.5,intensity);const o=ctx.createOscillator();o.type='sine';o.frequency.setValueAtTime(900+Math.random()*600,now);o.frequency.exponentialRampToValueAtTime(300,now+.05);const g=ctx.createGain();env(g,now,.001,v*.5,.06);o.connect(g);g.connect(sfxGain);o.start(now);o.stop(now+.08);
    const s=ctx.createBufferSource();s.buffer=noiseBuf;const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.value=3000;const g2=ctx.createGain();env(g2,now,.001,v*.35,.03);s.connect(bp);bp.connect(g2);g2.connect(sfxGain);s.start(now);s.stop(now+.05)}
  function tone(freq,t,dur,type='sine',vol=.25,dest){const o=ctx.createOscillator();o.type=type;o.frequency.value=freq;const g=ctx.createGain();env(g,t,.01,vol,dur);o.connect(g);g.connect(dest||sfxGain);o.start(t);o.stop(t+dur+.05)}
  function beep(final){if(!ctx)return;tone(final?880:440,ctx.currentTime,final?.5:.15,'square',.12)}
  function gate(){if(!ctx)return;const now=ctx.currentTime;const s=ctx.createBufferSource();s.buffer=noiseBuf;const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.setValueAtTime(300,now);bp.frequency.exponentialRampToValueAtTime(4000,now+.4);bp.Q.value=2;const g=ctx.createGain();env(g,now,.02,.3,.45);s.connect(bp);bp.connect(g);g.connect(sfxGain);s.start(now);s.stop(now+.5)}
  function finish(place){if(!ctx)return;const now=ctx.currentTime;const base=place<=4?660:392;tone(base,now,.18,'triangle',.22);tone(base*1.5,now+.1,.3,'triangle',.22,delay)}
  function eliminated(){if(!ctx)return;const now=ctx.currentTime;tone(330,now,.25,'sawtooth',.1);tone(262,now+.18,.4,'sawtooth',.1)}
  function crush(type){if(!ctx)return;const now=ctx.currentTime;
    if(type==='saw'){const s=ctx.createBufferSource();s.buffer=noiseBuf;const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.frequency.setValueAtTime(2500,now);bp.frequency.exponentialRampToValueAtTime(600,now+.35);bp.Q.value=3;const g=ctx.createGain();env(g,now,.005,.4,.4);s.connect(bp);bp.connect(g);g.connect(sfxGain);s.start(now);s.stop(now+.45)}
    else{const o=ctx.createOscillator();o.frequency.setValueAtTime(90,now);o.frequency.exponentialRampToValueAtTime(30,now+.3);const g=ctx.createGain();env(g,now,.005,.6,.35);o.connect(g);g.connect(sfxGain);o.start(now);o.stop(now+.4);
      const s=ctx.createBufferSource();s.buffer=noiseBuf;const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1200;const g2=ctx.createGain();env(g2,now,.002,.35,.25);s.connect(lp);lp.connect(g2);g2.connect(sfxGain);s.start(now);s.stop(now+.3)}
    tone(f(60),now+.05,.5,'triangle',.12)}
  function fanfare(){if(!ctx)return;const now=ctx.currentTime;[0,4,7,12,16,19,24].forEach((n,i)=>{tone(f(69+n),now+i*.09,.5,'triangle',.2,delay)});tone(f(93),now+.7,1.4,'triangle',.25,delay)}
  function setMusic(v){musicOn=v;if(musicGain)musicGain.gain.setTargetAtTime(v?.55:0,ctx.currentTime,.08)}
  function setSfx(v){sfxOn=v;if(sfxGain)sfxGain.gain.setTargetAtTime(v?.8:0,ctx.currentTime,.05)}
  function duck(v){if(master)master.gain.setTargetAtTime(v?0:1,ctx.currentTime,.05)}
  function glass(v){if(!ctx)return;const now=ctx.currentTime;if(now-lastGlass<.028)return;lastGlass=now;v=Math.min(1,v);const f0=2100+Math.random()*1500;[1,1.62,2.71].forEach((k,i)=>tone(f0*k,now,.09-.02*i,'sine',v*(.16-.045*i)))}
  function flick(){if(!ctx)return;const now=ctx.currentTime;tone(520,now,.07,'triangle',.2);tone(1040,now+.03,.1,'triangle',.12)}
  function shell(){if(!ctx)return;const now=ctx.currentTime;[330,495,660,990].forEach((q,i)=>tone(q,now+i*.045,.35,'sawtooth',.06));tone(2400,now+.16,.5,'sine',.08)}
  function saved(){if(!ctx)return;const now=ctx.currentTime;[1480,2220,3140].forEach((q,i)=>tone(q,now+i*.01,.5,'square',.05));tone(180,now,.2,'triangle',.3)}
  return {startMusic,stopMusic,setEnabled,bump,beep,gate,finish,eliminated,fanfare,crush,init,setMusic,setSfx,duck,glass,flick,shell,saved};
})();
