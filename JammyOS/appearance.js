(() => {
'use strict';
const key='browOSAppearanceV1',store=globalThis.chrome?.storage?.local;
const defaults={settings:{opacity:82,blur:20,radius:16},terminal:{opacity:78,blur:12,radius:16},files:{opacity:82,blur:20,radius:16},taskbar:{opacity:45,blur:18,radius:24}};
let prefs=structuredClone(defaults),active='terminal',ready=false,queue=Promise.resolve();
document.querySelectorAll('#settings [data-key=radius],#settings [data-key=blur],#settings [data-key=glass]').forEach(el=>el.closest('label').remove());
const names={settings:'Settings',terminal:'Terminal',files:'Files & text editor',taskbar:'Taskbar'};
const panel=document.createElement('section');panel.id='appAppearance';panel.setAttribute('aria-labelledby','appearanceTitle');
const title=document.createElement('h4');title.id='appearanceTitle';const intro=document.createElement('p');intro.className='appearance-intro';intro.textContent='Let your wallpaper shine through. Changes preview instantly.';
const tabs=document.createElement('nav');tabs.className='appearance-tabs';tabs.setAttribute('aria-label','Choose an app');
const fields=document.createElement('div'),status=document.createElement('p');status.className='appearance-status';status.setAttribute('role','status');
const controls={};for(const [prop,label,min,max,unit] of [['opacity','Opacity',0,100,'%'],['blur','Background blur',0,40,'px'],['radius','Corner roundness',0,32,'px']]){const row=document.createElement('label');row.className='appearance-row';const caption=document.createElement('span');caption.textContent=label;const value=document.createElement('output');const slider=document.createElement('input');slider.type='range';slider.disabled=true;slider.min=min;slider.max=max;slider.setAttribute('aria-label',label);slider.addEventListener('input',()=>{prefs[active][prop]=Number(slider.value);value.textContent=slider.value+unit;apply();save();});row.append(caption,value,slider);fields.append(row);controls[prop]={slider,value,unit};}
function refresh(){title.textContent=names[active]+' appearance';for(const [prop,c] of Object.entries(controls)){c.slider.value=prefs[active][prop];c.value.textContent=prefs[active][prop]+c.unit;}tabs.querySelectorAll('button').forEach(b=>{b.classList.toggle('selected',b.dataset.app===active);b.setAttribute('aria-pressed',String(b.dataset.app===active));});status.textContent='0% opacity = clear · 100% = solid';}
for(const app of Object.keys(names)){const b=document.createElement('button');b.textContent=names[app];b.dataset.app=app;b.onclick=()=>{active=app;refresh();};tabs.append(b);}
const actions=document.createElement('div');actions.className='actions';const reset=document.createElement('button');reset.textContent='Reset this app';reset.onclick=()=>{prefs[active]={...defaults[active]};apply();refresh();save();};actions.append(reset);panel.append(title,intro,tabs,fields,status,actions);const appearancePage=Array.from(document.querySelectorAll('#settings .settings-page')).find(page=>page.querySelector('h3')?.textContent==='Appearance');appearancePage.append(panel);reset.disabled=true;

function apply(){const style=document.documentElement.style;for(const [app,values] of Object.entries(prefs)){style.setProperty('--'+app+'-opacity',values.opacity/100);style.setProperty('--'+app+'-blur',values.blur+'px');style.setProperty('--'+app+'-radius',values.radius+'px');}}
function save(){if(!ready)return;const value=structuredClone(prefs);queue=queue.catch(()=>{}).then(async()=>{try{if(store)await store.set({[key]:value});else localStorage.setItem(key,JSON.stringify(value));status.textContent='Appearance saved';}catch{status.textContent='Could not save appearance. Changes apply for this session.';}});}
(async()=>{try{const saved=store?(await store.get(key))[key]:JSON.parse(localStorage.getItem(key)||'null');for(const app of Object.keys(defaults)){for(const prop of Object.keys(defaults[app])){const n=saved?.[app]?.[prop],max=prop==='opacity'?100:prop==='blur'?40:32;if(typeof n==='number'&&Number.isFinite(n))prefs[app][prop]=Math.max(0,Math.min(max,n));}}}catch{}apply();ready=true;Object.values(controls).forEach(c=>c.slider.disabled=false);reset.disabled=false;refresh();})();
})();


