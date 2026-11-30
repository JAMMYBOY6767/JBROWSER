(() => {
'use strict';
const $=s=>document.querySelector(s);
const node=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
const shortcut=e=>(e.altKey&&e.code==='Space')||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k')||(e.ctrlKey&&e.code==='Space');
// Activity inside app iframes belongs to the desktop too.
if(parent!==window){
 const activity=()=>parent.browSystem?.activity();
 for(const name of ['pointermove','pointerdown','keydown','wheel'])window.addEventListener(name,activity,{capture:true,passive:true});
 window.addEventListener('keydown',e=>{if(shortcut(e)){e.preventDefault();e.stopImmediatePropagation();parent.browSystem?.spotlight();}},true);
 return;
}
const windowNodes=()=>Array.from(document.querySelectorAll('.os-window,#terminal'));
function raise(win){win.hidden=false;win.style.zIndex=Math.max(70,...windowNodes().map(w=>Number(w.style.zIndex)||0))+1;}
function launchApp(app){if(app.group==='Web apps'||['settings','clock','matrix','taskmanager'].includes(app.id))app.run();else window.browSpawn(app.id);}

// Spotlight ---------------------------------------------------------------
const spotlight=node('dialog','spotlight');spotlight.id='spotlight';spotlight.setAttribute('aria-label','Spotlight search');
const searchRow=node('div','spotlight-search'),searchIcon=node('span','spotlight-symbol','⌕'),input=node('input');input.type='search';input.placeholder='Apps, files, or a calculation…';input.setAttribute('aria-label','Spotlight query');input.autocomplete='off';input.spellcheck=false;
const esc=node('kbd','','esc');searchRow.append(searchIcon,input,esc);
const results=node('div','spotlight-results');results.id='spotlightResults';results.setAttribute('role','listbox');results.setAttribute('aria-label','Search results');input.setAttribute('role','combobox');input.setAttribute('aria-controls',results.id);input.setAttribute('aria-expanded','true');input.setAttribute('aria-autocomplete','list');
const footer=node('footer','spotlight-footer','↑ ↓ choose · Enter open · Esc close'),message=node('div','sr-only');message.setAttribute('role','status');spotlight.append(searchRow,results,footer,message);document.body.append(spotlight);
let choices=[],selection=0,previousFocus=null;
function select(index){selection=Math.max(0,Math.min(choices.length-1,index));results.querySelectorAll('[role=option]').forEach((e,i)=>{e.setAttribute('aria-selected',String(i===selection));});const selected=results.children[selection];if(selected){input.setAttribute('aria-activedescendant',selected.id);selected.scrollIntoView({block:'nearest'});}else input.removeAttribute('aria-activedescendant');}
function closeSpotlight(restore=true){document.body.classList.remove('spotlight-open');spotlight.close();if(restore&&previousFocus?.isConnected)previousFocus.focus();}
function activate(index){const item=choices[index];if(!item)return;closeSpotlight(false);item.run?.();}
function renderResults(){
 const query=input.value.trim(),needle=query.toLowerCase();choices=[];
 const calc=browCalculate(query);
 if(calc){choices.push({title:calc.error||'= '+calc.value,detail:calc.error?'Calculation':'Calculation · Enter keeps this result',icon:'=',run:()=>{if(!calc.error){openSpotlight();input.value=String(calc.value);renderResults();}}});}
 const catalog=window.browCatalog?.()||[];
 for(const app of catalog.filter(a=>!needle||(a.name+' '+a.desc+' '+a.group).toLowerCase().includes(needle)).slice(0,12))choices.push({title:app.name,detail:app.group,icon:'◈',run:()=>launchApp(app)});
 if(needle&&window.browFiles){for(const [path,value] of Object.entries(window.browFiles.shell.fs).filter(([p])=>p!=='/'&&p.toLowerCase().includes(needle)).slice(0,18)){choices.push({title:path.split('/').pop(),detail:path,icon:value===null?'▱':'▤',run:()=>window.browSpawn('files',undefined,{path})});}}
 if(needle&&'screensaver'.includes(needle))choices.push({title:'Screensaver',detail:'Preview the bouncing JammyOS logo',icon:'◇',run:showScreensaver});
 results.replaceChildren();choices.forEach((item,i)=>{const option=node('div','spotlight-result');option.id='spotlight-option-'+i;option.setAttribute('role','option');const icon=node('span','result-icon',item.icon),labels=node('span','result-labels');labels.append(node('strong','',item.title),node('small','',item.detail));option.append(icon,labels,node('span','result-enter','↵'));option.addEventListener('pointermove',()=>select(i));option.addEventListener('mousedown',e=>e.preventDefault());option.onclick=()=>activate(i);results.append(option);});
 if(!choices.length)results.append(node('p','spotlight-empty','No matching apps or files. Try 12 * (3 + 4).'));
 message.textContent=choices.length+' results';select(0);
}
function openSpotlight(){if(saver.open){dismissScreensaver();return;}if(document.querySelector('dialog[open]')&&!spotlight.open)return;if(spotlight.open){input.focus();return;}previousFocus=document.activeElement;input.value='';renderResults();spotlight.showModal();document.body.classList.add('spotlight-open');input.focus();activity();}
input.oninput=renderResults;document.addEventListener('browos:files-changed',()=>{if(spotlight.open)renderResults();});
spotlight.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();select(selection+(e.key==='ArrowDown'?1:-1));}else if(e.key==='Enter'){e.preventDefault();activate(selection);}else if(e.key==='Escape'){e.preventDefault();closeSpotlight();}});
spotlight.addEventListener('cancel',e=>{e.preventDefault();closeSpotlight();});
spotlight.addEventListener('pointerdown',e=>{const r=spotlight.getBoundingClientRect();if(e.target===spotlight&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))closeSpotlight();});
const searchButton=node('button','tb-btn');searchButton.id='spotlightBtn';searchButton.title='Spotlight (Ctrl+K / Alt+Space)';searchButton.setAttribute('aria-label','Spotlight search');searchButton.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>';searchButton.onclick=openSpotlight;$('#taskbar').insertBefore(searchButton,$('#libraryBtn'));
window.addEventListener('keydown',e=>{if(shortcut(e)){e.preventDefault();e.stopImmediatePropagation();openSpotlight();}},true);
$('#q').disabled=false;spotlight.addEventListener('close',()=>document.body.classList.remove('spotlight-open'));
const oldSearchToggle=$('#settings [data-key=showSearch]');if(oldSearchToggle)oldSearchToggle.closest('label').hidden=false;
const searchPage=Array.from(document.querySelectorAll('.settings-page')).find(p=>p.querySelector('h3')?.textContent==='Search');if(searchPage)searchPage.append(node('p','clock-style-note','Spotlight: Ctrl+K or Alt+Space. Search apps, virtual files, or calculate with + − × ÷ and parentheses.'));

// Task Manager ------------------------------------------------------------
const manager=node('section','os-window task-manager');manager.id='taskManager';manager.hidden=true;manager.setAttribute('aria-label','Task Manager');
const header=node('header','window-header'),lights=node('div','traffic-lights');
function closeManager(){if(manager.classList.contains('app-fullscreen'))$('#exitAppFullscreen')?.click();manager.hidden=true;known.delete(manager);return true;}
for(const [kind,label,symbol] of [['close','Close Task Manager','×'],['minimize','Minimize Task Manager','−'],['maximize','Fullscreen Task Manager','+']]){const b=node('button','traffic '+kind,symbol);b.setAttribute('aria-label',label);if(kind==='close')b.onclick=closeManager;if(kind==='minimize')b.onclick=()=>manager.hidden=true;lights.append(b);}
header.append(lights,node('strong','','Task Manager'),node('small','','JammyOS processes'));
const body=node('div','task-manager-body'),badge=node('p','simulation-note','SIMULATED METRICS · These graphs and memory figures are decorative, not device measurements.');
const charts=node('div','metrics-grid');const series={cpu:Array(50).fill(15),ram:Array(50).fill(25)};const displays={};
for(const [id,label] of [['cpu','CPU activity'],['ram','Memory usage']]){const card=node('div','metric-card'),title=node('div','metric-heading'),value=node('strong','','0%'),canvas=node('canvas');canvas.width=500;canvas.height=100;canvas.setAttribute('aria-label',label+' simulated graph');title.append(node('span','',label),value);card.append(title,canvas);charts.append(card);displays[id]={canvas,value};}
const summary=node('div','process-summary'),table=node('table','process-table');const thead=node('thead'),tr=node('tr');for(const h of ['App / window','PID','State','Memory*',''])tr.append(node('th','',h));thead.append(tr);const tbody=node('tbody');table.append(thead,tbody);const scroll=node('div','process-scroll');scroll.append(table);body.append(badge,charts,summary,scroll);manager.append(header,body);document.body.append(manager);
let pid=2100;const identities=new WeakMap(),known=new Set(),rows=new Map();
function identity(w){if(!identities.has(w))identities.set(w,{pid:pid++,memory:Math.round(24+Math.random()*90)});return identities.get(w);}
function processName(w){return w.querySelector(':scope > header strong,:scope > header h2')?.textContent||w.getAttribute('aria-label')||w.id;}
function endTask(w){if(w===manager)return closeManager();if(w.browClose){const result=w.browClose();if(result!==false)known.delete(w);return;}
 const button=w.querySelector(':scope > header .traffic.close');if(button){button.click();if(w.hidden||!w.isConnected)known.delete(w);}else if(!window.browCanClose||window.browCanClose()){w.hidden=true;known.delete(w);}}
function processes(){for(const w of windowNodes()){if(w.classList.contains('session-window')||!w.hidden)known.add(w);}for(const w of known)if(!w.isConnected)known.delete(w);return Array.from(known);}
function refreshProcesses(){const list=processes();summary.textContent=list.length+' active app windows · *simulated MB';
 for(const [w,row] of rows)if(!list.includes(w)){row.remove();rows.delete(w);}
 for(const w of list){const data=identity(w);let row=rows.get(w);if(!row){row=node('tr');const name=node('td'),pidCell=node('td','mono',String(data.pid)),state=node('td'),memory=node('td','mono'),action=node('td'),end=node('button','end-task','End Task');end.onclick=()=>{endTask(w);refreshProcesses();};action.append(end);row.append(name,pidCell,state,memory,action);tbody.append(row);rows.set(w,row);}row.children[0].textContent=processName(w);row.children[2].textContent=w.hidden?'Minimized':'Running';row.children[3].textContent=data.memory+' MB';row.querySelector('button').setAttribute('aria-label','End Task: '+processName(w));}
 return list.length;
}
function drawGraph(id){const {canvas,value}=displays[id],ctx=canvas.getContext('2d'),values=series[id];value.textContent=Math.round(values.at(-1))+'%';ctx.clearRect(0,0,500,100);ctx.strokeStyle='rgba(130,145,255,.12)';for(let y=20;y<100;y+=20){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(500,y);ctx.stroke();}const gradient=ctx.createLinearGradient(0,0,500,0);gradient.addColorStop(0,'#6fa8ff');gradient.addColorStop(1,'#b38bff');ctx.beginPath();values.forEach((v,i)=>{const x=i*500/(values.length-1),y=95-v*.85;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.strokeStyle=gradient;ctx.lineWidth=2.5;ctx.stroke();ctx.lineTo(500,100);ctx.lineTo(0,100);ctx.closePath();ctx.globalAlpha=.13;ctx.fillStyle=gradient;ctx.fill();ctx.globalAlpha=1;}
function showManager(){raise(manager);known.add(manager);refreshProcesses();drawGraph('cpu');drawGraph('ram');manager.querySelector('button').focus();}
manager.addEventListener('pointerdown',()=>raise(manager));
header.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button')||manager.classList.contains('app-fullscreen'))return;const r=manager.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;manager.style.transform='none';manager.style.left=r.left+'px';manager.style.top=r.top+'px';header.setPointerCapture(e.pointerId);const move=ev=>{manager.style.left=Math.max(0,Math.min(innerWidth-100,ev.clientX-dx))+'px';manager.style.top=Math.max(0,Math.min(innerHeight-90,ev.clientY-dy))+'px';};const done=()=>{header.removeEventListener('pointermove',move);header.removeEventListener('pointerup',done);header.removeEventListener('pointercancel',done);};header.addEventListener('pointermove',move);header.addEventListener('pointerup',done);header.addEventListener('pointercancel',done);});
// Remember minimized windows but remove ordinary singleton apps when their close button is used.
document.addEventListener('click',e=>{const close=e.target.closest('.traffic.close');if(close){const w=close.closest('.os-window,#terminal');queueMicrotask(()=>{if(w?.hidden||!w?.isConnected)known.delete(w);});}},true);
new MutationObserver(records=>{if(!records.some(r=>r.type==='attributes'?r.target.matches?.('.os-window,#terminal'):r.target===document.body))return;processes();if(!manager.hidden)refreshProcesses();}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
setInterval(()=>{if(manager.hidden||document.hidden)return;const count=refreshProcesses();for(const id of ['cpu','ram']){const target=id==='cpu'?10+count*3+Math.random()*20:20+count*3;const next=Math.max(3,Math.min(94,series[id].at(-1)*.7+target*.3+(Math.random()-.5)*4));series[id].push(next);series[id].shift();drawGraph(id);}},700);

// Idle screensaver --------------------------------------------------------
const saver=node('dialog','brow-screensaver');saver.id='browScreensaver';saver.setAttribute('aria-label','JammyOS screensaver');const logo=node('div','saver-logo','JammyOS'),saverHint=node('div','saver-hint','Move your mouse or press any key to return');saver.append(logo,saverHint);document.body.append(saver);
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
let idleTimer,animation=0,lastTime=0,x=30,y=60,vx=95,vy=70,bounce=0,returnFocus=null,maxX=0,maxY=0;
function measureSaver(){maxX=Math.max(0,innerWidth-logo.offsetWidth);maxY=Math.max(0,innerHeight-logo.offsetHeight);x=Math.max(0,Math.min(maxX,x));y=Math.max(0,Math.min(maxY,y));}
function positionSaver(){logo.style.transform='translate('+x+'px,'+y+'px)';}
function syncSaverMotion(){cancelAnimationFrame(animation);if(!saver.open)return;measureSaver();if(reducedMotion.matches){x=maxX/2;y=maxY/2;positionSaver();}else{lastTime=0;animation=requestAnimationFrame(frame);}}
reducedMotion.addEventListener('change',syncSaverMotion);
window.addEventListener('resize',()=>{if(saver.open){measureSaver();if(reducedMotion.matches){x=maxX/2;y=maxY/2;}positionSaver();}});
function scheduleIdle(){clearTimeout(idleTimer);if(!document.hidden&&!saver.open)idleTimer=setTimeout(showScreensaver,120000);}
function dismissScreensaver(){if(!saver.open)return;cancelAnimationFrame(animation);saver.close();returnFocus?.focus?.();scheduleIdle();}
function activity(){if(saver.open)dismissScreensaver();else scheduleIdle();}
function frame(time){if(!saver.open||reducedMotion.matches)return;const dt=Math.min(.05,(time-lastTime)/1000||0);lastTime=time;x+=vx*dt;y+=vy*dt;let hit=false;if(x<0||x>maxX){x=Math.max(0,Math.min(maxX,x));vx=-vx;hit=true;}if(y<0||y>maxY){y=Math.max(0,Math.min(maxY,y));vy=-vy;hit=true;}if(hit){bounce++;logo.style.setProperty('--saver-hue',((bounce%7)-3)*3+'deg');}logo.style.transform='translate('+x+'px,'+y+'px)';animation=requestAnimationFrame(frame);}
function showScreensaver(){if(saver.open||document.hidden)return;clearTimeout(idleTimer);returnFocus=document.activeElement;saver.showModal();saver.focus();syncSaverMotion();}
saver.addEventListener('cancel',e=>{e.preventDefault();dismissScreensaver();});
for(const name of ['pointermove','pointerdown','wheel'])window.addEventListener(name,e=>{if(saver.open){e.preventDefault();e.stopImmediatePropagation();}activity();},{capture:true,passive:false});
window.addEventListener('keydown',e=>{if(saver.open){e.preventDefault();e.stopImmediatePropagation();}activity();},true);
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(idleTimer);if(saver.open)dismissScreensaver();}else scheduleIdle();});
window.browSystem={spotlight:openSpotlight,taskManager:showManager,screensaver:showScreensaver,activity};scheduleIdle();
})();
