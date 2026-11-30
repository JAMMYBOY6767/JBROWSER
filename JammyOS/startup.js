(() => {
'use strict';
// App frames are already inside a running desktop: never replay startup there.
if(new URLSearchParams(location.search).has('app'))return;
const key='browOSStartupV1',storage=globalThis.chrome?.storage?.local;
let prefs={animation:true,sound:true},lastChime=0;
const overlay=document.createElement('dialog');overlay.id='startupScreen';overlay.setAttribute('aria-label','Starting JammyOS');
const logo=document.createElement('img');logo.src='icon128.png';logo.alt='JammyOS';logo.width=96;logo.height=96;
const title=document.createElement('div');title.className='startup-title';title.textContent='JammyOS';
const caption=document.createElement('div');caption.className='startup-caption';caption.textContent='A little world of your own.';
const progress=document.createElement('div');progress.className='startup-progress';const bar=document.createElement('span');progress.append(bar);
const emblem=document.createElement('div');emblem.className='startup-emblem';emblem.append(logo);
const skip=document.createElement('button');skip.type='button';skip.className='startup-skip';skip.textContent='Skip intro';
progress.setAttribute('aria-hidden','true');overlay.append(emblem,title,caption,progress,skip);
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');let previousFocus=null;
let removeTimer,fadeTimer;
function dismiss(completed=false){clearTimeout(fadeTimer);clearTimeout(removeTimer);overlay.classList.add('leaving');removeTimer=setTimeout(()=>{const restore=overlay.contains(document.activeElement);overlay.close();overlay.remove();if(restore&&previousFocus?.isConnected)previousFocus.focus();if(completed)chime();},reducedMotion.matches?0:250);}
function show(){clearTimeout(removeTimer);clearTimeout(fadeTimer);overlay.remove();overlay.classList.remove('leaving');previousFocus=document.activeElement;document.body.append(overlay);overlay.showModal();skip.focus({preventScroll:true});fadeTimer=setTimeout(()=>dismiss(true),reducedMotion.matches?250:700);}
async function chime(){
 if(!prefs.sound||Date.now()-lastChime<1500)return;lastChime=Date.now();
 let context,deadline;
 try{
   context=new (window.AudioContext||window.webkitAudioContext)();
   // A blocked resume may remain pending until a later gesture. Expire it so
   // that this startup sound can never unexpectedly play on that gesture.
   const started=await Promise.race([
     context.resume().then(()=>true),
     new Promise(resolve=>{deadline=setTimeout(()=>resolve(false),200);})
   ]);
   clearTimeout(deadline);
   if(!started||context.state!=='running'||!prefs.sound){await context.close();return;}
   const now=context.currentTime,master=context.createGain();master.gain.value=.12;master.connect(context.destination);
   [523.25,659.25,783.99,1046.5].forEach((frequency,i)=>{const osc=context.createOscillator(),gain=context.createGain(),at=now+i*.11;osc.type='sine';osc.frequency.value=frequency;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.35,at+.025);gain.gain.exponentialRampToValueAtTime(.001,at+.65);osc.connect(gain);gain.connect(master);osc.start(at);osc.stop(at+.7);});
   setTimeout(()=>context.close().catch(()=>{}),1200);
 }catch{clearTimeout(deadline);if(context&&context.state!=='closed')context.close().catch(()=>{});}
}
overlay.addEventListener('cancel',e=>{e.preventDefault();dismiss(false);});overlay.addEventListener('click',()=>dismiss(false));document.addEventListener('keydown',e=>{if(overlay.isConnected&&e.key==='Escape')dismiss(false);});
async function save(){try{if(storage)await storage.set({[key]:prefs});else localStorage.setItem(key,JSON.stringify(prefs));}catch{}}
const page=Array.from(document.querySelectorAll('#settings .settings-page')).find(p=>p.querySelector('h3')?.textContent==='Appearance');
const section=document.createElement('section');section.className='startup-settings';const heading=document.createElement('h4');heading.textContent='Startup';section.append(heading);
const controls={};for(const [prop,label] of [['animation','Startup animation'],['sound','Startup sound']]){const row=document.createElement('label');row.className='row';const text=document.createElement('span');text.textContent=label;const input=document.createElement('input');input.type='checkbox';input.disabled=true;input.addEventListener('change',()=>{prefs[prop]=input.checked;save();});controls[prop]=input;row.append(text,input);section.append(row);}
const preview=document.createElement('button');preview.textContent='Preview startup';preview.disabled=true;preview.onclick=()=>{if(prefs.animation)show();else chime();};section.append(preview);
const note=document.createElement('p');note.className='clock-style-note';note.textContent='Sound plays after the animation if your browser allows autoplay; otherwise it stays silent. Click the logo or press Esc to skip.';section.append(note);page?.append(section);
(async()=>{try{const saved=storage?(await storage.get(key))[key]:JSON.parse(localStorage.getItem(key)||'null');if(saved)for(const k of ['animation','sound'])if(typeof saved[k]==='boolean')prefs[k]=saved[k];}catch{}
 for(const k of Object.keys(controls)){controls[k].checked=prefs[k];controls[k].disabled=false;}preview.disabled=false;
 // Play once per tab session; reloads do not repeat the introduction.
 let played=false;try{played=sessionStorage.getItem('browOSBootShown')==='intro-v3';sessionStorage.setItem('browOSBootShown','intro-v3');}catch{}
 if(!played){if(prefs.animation)show();else chime();}
})();
})();

