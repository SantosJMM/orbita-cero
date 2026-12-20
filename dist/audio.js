const BANK=['arranque','motores','laser','ion','roca','casco','fijado','derribo','nucleo','soltar','entrega'];
const KEY='orbita-cero:audio-muted';
function pref(){
 try{return localStorage.getItem(KEY)==='1';}catch{return false;}
}
const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
export function createAudio(button,meter){
 const Audio=window.AudioContext||window.webkitAudioContext;
 let ctx=null,master=null,motorGain=null,engine=null,analyser=null,wave=null;
 let wanted=!pref(), ready=false, loading=null, fault=false, visible=!document.hidden;
 let appliedMaster=-1, motion=0;
 const bank=new Map(), voices=new Set();
 function ui(){
  const on=ready&&ctx?.state==='running'&&wanted;
  const text=!Audio||fault?'Audio no disponible':!wanted?'Sonido apagado':on?'Sonido encendido':loading?'Cargando sonido':'Activar sonido';
  if(button.textContent!==text)button.textContent=text;
  button.setAttribute('aria-pressed',String(Boolean(on)));
  meter.hidden=!on;
  button.disabled=!Audio;
 }
 function mix(){
  if(!master)return;
  const level=(visible&&wanted&&ready)?0.68:0;
  if(appliedMaster===level)return;
  appliedMaster=level;master.gain.setTargetAtTime(level,ctx.currentTime,.027);
 }
 function play(name,amount=1,pan=0,rate=1){
  if(!ready||!wanted||!visible||ctx?.state!=='running'||!bank.has(name))return;
  if(voices.size>=12)return;
  const s=ctx.createBufferSource(),g=ctx.createGain();
  s.buffer=bank.get(name);s.playbackRate.value=rate;g.gain.value=amount;
  let stereo=null;
  s.connect(g);
  if(ctx.createStereoPanner&&pan){stereo=ctx.createStereoPanner();stereo.pan.value=pan;g.connect(stereo).connect(master);}
  else g.connect(master);
  voices.add(s);
  s.onended=()=>{voices.delete(s);s.disconnect();g.disconnect();stereo?.disconnect();};
  s.start();
  meter.dataset.effect=name;
 }
 function init(){
  ctx=new Audio();
  master=ctx.createGain();motorGain=ctx.createGain();analyser=ctx.createAnalyser();
  const limit=ctx.createDynamicsCompressor();
  limit.threshold.value=-12;limit.ratio.value=8;limit.attack.value=.004;limit.release.value=.12;
  master.gain.value=0;motorGain.gain.value=0;
  analyser.fftSize=512;wave=new Float32Array(analyser.fftSize);
  motorGain.connect(master);master.connect(limit).connect(analyser).connect(ctx.destination);
  ctx.addEventListener('statechange',()=>{mix();ui();});
 }
 function start(){
  if(!Audio||!wanted)return;
  try{
   if(!ctx)init();
   // Must be invoked during the click or key press, before any fetch awaits.
   if(ctx.state!=='running')ctx.resume().catch(()=>{});
   if(ready||loading){ui();return;}
   fault=false;
   loading=Promise.allSettled(BANK.map(async name=>{
    const url=new URL('./sfx/'+name+'.wav',import.meta.url);
    const res=await fetch(url);
    if(!res.ok)throw Error('SFX '+name+' '+res.status);
    bank.set(name,await ctx.decodeAudioData(await res.arrayBuffer()));
   })).then(()=>{
    loading=null;ready=bank.size>0;fault=!ready;
    if(ready&&bank.has('motores')&&!engine){
     engine=ctx.createBufferSource();engine.loop=true;engine.buffer=bank.get('motores');
     engine.connect(motorGain);engine.start();
    }
    mix();ui();
    if(ready){play('arranque',.43);window.removeEventListener('pointerdown',autoStart,true);window.removeEventListener('keydown',autoStart,true);}
   });
   ui();
  }catch{fault=true;ui();}
 }
 function autoStart(e){if(!e.target.closest?.('#audio'))start();}
 function save(v){
  wanted=v;
  try{localStorage.setItem(KEY,v?'0':'1');}catch{}
  if(v)start();mix();ui();
 }
 button.addEventListener('click',()=>{
  if(!wanted){save(true);return;}
  if(!ready||ctx?.state!=='running'){start();return;}
  save(false);
 });
 window.addEventListener('pointerdown',autoStart,true);
 window.addEventListener('keydown',autoStart,true);
 window.addEventListener('storage',e=>{
  if(e.key===KEY){wanted=e.newValue!=='1';mix();ui();}
 });
 document.addEventListener('visibilitychange',()=>{
  visible=!document.hidden;motion=0;
  if(visible&&wanted&&ready&&ctx.state!=='running')ctx.resume().catch(()=>{});
  mix();ui();
 });
 function propulsion(progress,carrying,dead){
  if(!engine)return;
  motion=visible&&!dead?clamp(progress,0,1):0;
  const now=ctx.currentTime;
  motorGain.gain.setTargetAtTime(motion*.125,now,.10);
  engine.playbackRate.setTargetAtTime((carrying?.82:1)+motion*.22,now,.13);
 }
 function readLevel(){
  if(!analyser||!ready||!visible||!wanted){meter.value=0;return;}
  analyser.getFloatTimeDomainData(wave);
  const rms=Math.sqrt(wave.reduce((sum,v)=>sum+v*v,0)/wave.length);
  meter.value=clamp(rms*7.5,0,1);
 }
 ui();return {play,propulsion,readLevel};
}
