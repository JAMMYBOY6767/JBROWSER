(() => {
'use strict';
const $=s=>document.querySelector(s),windows=()=>Array.from(document.querySelectorAll('.os-window,#terminal'));
function settings(category){if($('#settings').hidden)$('#setBtn').click();const b=Array.from(document.querySelectorAll('#settings .window-sidebar button')).find(b=>b.textContent.trim().endsWith(category));b?.click();b?.focus();$('#settings').style.zIndex=String(Math.max(60,...windows().map(w=>Number(w.style.zIndex)||0))+1);}
function command(value){document.dispatchEvent(new CustomEvent('browos:command',{detail:value}));}
function minimize(){document.dispatchEvent(new Event('browos:minimize-all'));for(const w of windows())w.hidden=true;}
let fullscreen=null;
const exitButton=document.createElement('button');exitButton.id='exitAppFullscreen';exitButton.textContent='↙  Exit fullscreen · Esc';exitButton.hidden=true;document.body.append(exitButton);
function restore(){if(!fullscreen)return;fullscreen.classList.remove('app-fullscreen');fullscreen=null;document.body.classList.remove('app-is-fullscreen');exitButton.hidden=true;}
async function exitFullscreen(){restore();if(document.fullscreenElement)try{await document.exitFullscreen();}catch{}}
async function enter(win){if(fullscreen===win)return exitFullscreen();restore();fullscreen=win;win.classList.remove('maximized');win.classList.add('app-fullscreen');document.body.classList.add('app-is-fullscreen');exitButton.hidden=false;try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();}catch{/* Fill the available viewport if browser fullscreen is unavailable. */}}
exitButton.onclick=exitFullscreen;
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement)restore();});
document.addEventListener('click',e=>{const button=e.target.closest('.traffic.maximize');if(!button)return;const win=button.closest('.os-window,#terminal');if(!win)return;e.preventDefault();e.stopImmediatePropagation();enter(win);},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fullscreen&&!document.querySelector('dialog[open]')){e.preventDefault();e.stopImmediatePropagation();exitFullscreen();}},true);
for(const w of windows())new MutationObserver(()=>{if(w===fullscreen&&w.hidden)exitFullscreen();}).observe(w,{attributes:true,attributeFilter:['hidden']});
const actions=[
 {label:'App Library',hint:'Tools, games & web apps',run:()=>document.dispatchEvent(new Event('browos:library'))},
 {label:'Open Files',hint:'Folders & notes',run:()=>document.dispatchEvent(new Event('browos:files'))},
 {label:'Open Terminal',hint:'Ctrl+Alt+T',run:()=>document.dispatchEvent(new Event('browos:terminal'))},
 {label:'Settings',hint:'Personalise your space',run:()=>settings('Appearance')},
 {label:'Clock settings',hint:'Colours & font weight',run:()=>settings('Clock')},
 {label:'Taskbar appearance',hint:'Opacity, blur & corners',run:()=>{settings('Appearance');$('#appAppearance [data-app=taskbar]').click();$('#appAppearance').scrollIntoView({block:'nearest'});}},
 {label:'Toggle desktop clock',hint:'Show / hide',run:()=>{const c=$('#settings [data-key=showClock]');c.checked=$('#bigClock').hidden;c.dispatchEvent(new Event('input',{bubbles:true}));}},
 {label:'Launch tty-clock',hint:'Live digital clock',run:()=>command('tty-clock -s')},
 {label:'Launch Matrix rain',hint:'Transparent wallpaper effect',run:()=>command('cmatrix')},
 {label:'Show desktop',hint:'Minimise all apps',run:minimize}
];
const menu=document.createElement('div');menu.id='dockMenu';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Taskbar menu');menu.hidden=true;document.body.append(menu);
function hideMenu(){menu.hidden=true;}
for(const a of actions){const b=document.createElement('button');b.setAttribute('role','menuitem');b.textContent=a.label;b.onclick=()=>{hideMenu();a.run();};menu.append(b);}
const launchItem=document.createElement('button');launchItem.setAttribute('role','menuitem');launchItem.textContent='Quick launcher   Ctrl+Space';launchItem.onclick=()=>{hideMenu();openLauncher();};menu.prepend(launchItem);
$('#taskbar').addEventListener('contextmenu',e=>{if(e.target.closest('.pin'))return;e.preventDefault();e.stopPropagation();$('#menu').hidden=true;menu.hidden=false;menu.style.left=Math.max(8,Math.min(e.clientX,innerWidth-menu.offsetWidth-8))+'px';menu.style.top=Math.max(8,Math.min(e.clientY-menu.offsetHeight,innerHeight-menu.offsetHeight-8))+'px';menu.querySelector('button').focus();});
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))hideMenu();});window.addEventListener('blur',hideMenu);window.addEventListener('resize',hideMenu);
menu.addEventListener('keydown',e=>{const buttons=Array.from(menu.querySelectorAll('button')),index=buttons.indexOf(document.activeElement);if(e.key==='Escape'){hideMenu();$('#startBtn').focus();e.stopPropagation();}if(['ArrowUp','ArrowDown','Home','End'].includes(e.key)){e.preventDefault();buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();}});
const launcher=document.createElement('dialog');launcher.id='quickLauncher';launcher.setAttribute('aria-label','Quick launcher');const input=document.createElement('input');input.type='search';input.placeholder='Find an app, setting, or command…';input.setAttribute('aria-label','Search launcher');const results=document.createElement('div');results.className='launcher-results';const hint=document.createElement('p');hint.textContent='↑ ↓ to navigate · Enter to open · Esc to close';launcher.append(input,results,hint);document.body.append(launcher);
function render(){const q=input.value.toLowerCase().trim();results.replaceChildren();for(const a of actions.filter(a=>(a.label+' '+a.hint).toLowerCase().includes(q))){const b=document.createElement('button');const name=document.createElement('span');name.textContent=a.label;const small=document.createElement('small');small.textContent=a.hint;b.append(name,small);b.onclick=()=>{launcher.close();a.run();};results.append(b);}if(!results.children.length){const p=document.createElement('p');p.textContent='No matching actions.';results.append(p);}}
function openLauncher(){if(window.browSystem){window.browSystem.spotlight();return;}input.value='';render();if(!launcher.open)launcher.showModal();input.focus();}
input.oninput=render;launcher.addEventListener('keydown',e=>{e.stopPropagation();const buttons=Array.from(results.querySelectorAll('button'));if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const index=buttons.indexOf(document.activeElement);buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}if(e.key==='Enter'&&document.activeElement===input){e.preventDefault();buttons[0]?.click();}});
document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.code==='Space'){e.preventDefault();if(!document.querySelector('dialog[open]'))openLauncher();}});
})();

