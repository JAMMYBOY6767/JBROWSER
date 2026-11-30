(() => {
  'use strict';
  // One controller on the desktop; terminal frames call its command bridge.
  if (parent !== window) return;
  const model = window.JammyPlayModel, key = 'jammyOSPlayfulV1';
  const storage = globalThis.chrome?.storage?.local;
  const $ = selector => document.querySelector(selector);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const lifetime = new AbortController(), listen = (target, type, fn, options = {}) => target.addEventListener(type, fn, { ...options, signal: lifetime.signal });
  let state = model.clean(), saveQueue = Promise.resolve(), lab, labStatus, log, lastFocus, experiment = '', party = false;
  let partyTimer, burstTimer, moodTimer, petAnimation, placeFrame = 0;
  const particles = new Set();
  const pet = el('button', 'jammy-pet');pet.type='button';pet.id = 'jammyPet';pet.hidden = true;pet.setAttribute('aria-label', 'Pet Pixel. Drag to move, or use arrow keys.');pet.title='Click to pet · drag to move · arrow keys also move';
  const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');sprite.setAttribute('aria-hidden','true');sprite.setAttribute('viewBox', '0 0 20 20');sprite.setAttribute('shape-rendering', 'crispEdges');sprite.setAttribute('width', '64');sprite.setAttribute('height', '64');
  const pixels = ['....................','...bb........bb.....','...bpb......bpb.....','...bppbbbbbbppb.....','...bppppppppppb.....','...bppppppppppb.....','...bpwpppppwppb.....','...bpwpppppwppb.....','...bppppnpppppb.....','...bpppnnpnpppb.....','....bppppppppb......','.....bbbbbbbb.......','....bppppppppb......','....bppppppppb..bb..','....bppppppppbbbbpb.','....bppppppppppppb..','.....bbb..bbbbbbb...','.....bwb..bwb.......','.....bbb..bbb.......','....................'];
  const colours = { b: '#292b51', p: 'var(--pet-fur, #b18aff)', w: '#edf1ff', n: '#788fda' };
  pixels.forEach((row, y) => [...row].forEach((v, x) => { if (!colours[v]) return; const rect = document.createElementNS(sprite.namespaceURI, 'rect'); for (const [k, value] of Object.entries({ x, y, width: 1, height: 1, fill: colours[v] })) rect.setAttribute(k, value); if (v === 'w' && y < 10) rect.classList.add('pet-eye');sprite.append(rect); }));
  const wardrobe = document.createElementNS(sprite.namespaceURI, 'g');sprite.append(wardrobe);
  function dressPet(){wardrobe.replaceChildren();const shapes=state.pet.accessory==='crown'?[[5,0,2,3],[9,0,2,3],[13,0,2,3],[5,2,10,2]]:state.pet.accessory==='scarf'?[[4,11,12,2],[12,12,2,4]]:[];for(const [x,y,width,height] of shapes){const r=document.createElementNS(sprite.namespaceURI,'rect');for(const [k,v] of Object.entries({x,y,width,height,fill:state.pet.accessory==='crown'?'#dce7ff':'#75a7ff'}))r.setAttribute(k,v);wardrobe.append(r);}}
  let roamTimer, walk, position=null, destination=null, walkDuration=0, drag=null, suppressClick=false, hovering=false;
  function haltRoam(){clearTimeout(roamTimer);if(walk){const fraction=Math.min(1,Math.max(0,(Number(walk.currentTime)||0)/walkDuration));position={x:position.x+(destination.x-position.x)*fraction,y:position.y+(destination.y-position.y)*fraction};walk.onfinish=null;walk.cancel();walk=null;pet.style.left=position.x+'px';pet.style.top=position.y+'px';}pet.dataset.walking='false';}
  function obstacles(){return [...document.querySelectorAll('#searchForm,#bigClock,#taskbar,#windowTray,.desktop-widget,#desktop .icon,.os-window,#terminal,#settings')].filter(n=>!n.hidden&&n.getClientRects().length).map(n=>n.getBoundingClientRect());}
  function canRoam(){return !drag&&!hovering&&document.activeElement!==pet&&state.pet.enabled&&state.pet.motion&&state.pet.behaviour==='roam'&&!reduced.matches&&!document.hidden&&!pet.hidden&&pet.dataset.mood!=='sleep';}
  function queueRoam(delay=900){clearTimeout(roamTimer);if(canRoam())roamTimer=setTimeout(roam,delay);}
  function roam(){if(!canRoam()||!position)return;const blocks=obstacles(),step=state.pet.speed==='zoomies'?180:110;let next=null;for(let attempt=0;attempt<24;attempt++){const angle=Math.random()*Math.PI*2,distance=40+Math.random()*step;const point={x:position.x+Math.cos(angle)*distance,y:position.y+Math.sin(angle)*distance};if(model.safeRoute(position,point,state.pet.size,blocks,innerWidth,innerHeight)){next=point;break;}}if(!next){queueRoam(1500);return;}destination=next;pet.dataset.walking='true';pet.dataset.direction=next.x<position.x?'left':'right';const distance=Math.hypot(next.x-position.x,next.y-position.y);walkDuration=distance/({relaxed:24,normal:44,zoomies:85}[state.pet.speed])*1000;walk=pet.animate([{transform:'translate(0,0)'},{transform:'translate('+(next.x-position.x)+'px,'+(next.y-position.y)+'px)'}],{duration:walkDuration,easing:'linear'});walk.onfinish=()=>{position=destination;pet.style.left=position.x+'px';pet.style.top=position.y+'px';walk=null;pet.dataset.walking='false';queueRoam(state.pet.speed==='zoomies'?250:1000+Math.random()*1800);};}
  const petCaption = el('span', 'pet-caption');petCaption.setAttribute('aria-hidden','true');pet.append(sprite, petCaption);document.body.append(pet);
  function petMe(){react('happy');announce(state.pet.name+' purrs. That hit the spot.');}
  function drawPosition(){pet.style.left=position.x+'px';pet.style.top=position.y+'px';}
  function finishDrag(cancel=false){if(!drag)return;const previous=drag;drag=null;suppressClick=!cancel&&previous.moved;pet.dataset.dragging='false';if(cancel||!model.safeRoute(position,position,state.pet.size,obstacles(),innerWidth,innerHeight))position=previous.start;drawPosition();if(pet.hasPointerCapture?.(previous.id))pet.releasePointerCapture(previous.id);schedulePlace();}
  listen(pet,'pointerenter',()=>{hovering=true;haltRoam();});
  listen(pet,'pointerleave',()=>{hovering=false;queueRoam(1400);});
  listen(pet,'focus',haltRoam);listen(pet,'blur',()=>queueRoam(1400));
  listen(pet,'pointerdown',e=>{if(e.button!==0||!position)return;haltRoam();petAnimation?.cancel();suppressClick=false;pet.focus({preventScroll:true});drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:{...position},moved:false};pet.setPointerCapture(e.pointerId);});
  listen(pet,'pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<5)return;drag.moved=true;pet.dataset.dragging='true';position={x:Math.max(8,Math.min(innerWidth-state.pet.size-8,drag.start.x+dx)),y:Math.max(8,Math.min(innerHeight-state.pet.size-32,drag.start.y+dy))};drawPosition();});
  listen(pet,'pointerup',e=>{if(drag?.id===e.pointerId)finishDrag();});
  listen(pet,'pointercancel',()=>finishDrag(true));listen(pet,'lostpointercapture',()=>finishDrag(true));
  listen(pet,'click',()=>{if(suppressClick){suppressClick=false;return;}petMe();});
  listen(pet,'keydown',e=>{if(e.key==='Escape'&&drag){e.preventDefault();finishDrag(true);return;}const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!delta||!position)return;e.preventDefault();haltRoam();const step=e.shiftKey?5:20,next={x:position.x+delta[0]*step,y:position.y+delta[1]*step};if(model.safeRoute(position,next,state.pet.size,obstacles(),innerWidth,innerHeight)){position=next;drawPosition();}});

  const fx = el('div', 'jammy-fx');fx.setAttribute('aria-hidden', 'true');document.body.append(fx);
  const field = el('div', 'jammy-experiment');field.setAttribute('aria-hidden', 'true');document.body.append(field);
  const announcement = el('div', 'sr-only');announcement.setAttribute('role', 'status');announcement.setAttribute('aria-live', 'polite');document.body.append(announcement);
  function announce(text) { announcement.textContent = text; if (labStatus) labStatus.textContent = text; }
  function save() {
    const value = model.clean(state);
    saveQueue = saveQueue.then(async () => {
      if (storage) await storage.set({ [key]: value }); else localStorage.setItem(key, JSON.stringify(value));
    }).catch(() => announce('Could not save companion preferences or discoveries. Changes remain in this tab.'));
    return saveQueue;
  }
  function unlock(id) { if (state.earned[id]) return;state.earned[id] = Date.now();save();renderLog();announce('Discovery: ' + model.achievements[id][0]); }
  function clearParticles() { for (const animation of particles) animation.cancel();particles.clear();fx.replaceChildren(); }
  function confetti() {
    if (reduced.matches || document.hidden) return false;
    clearParticles();
    for (let i = 0; i < 40; i++) {
      const bit = el('i', 'jammy-confetti');bit.style.left = (8 + Math.random() * 84) + '%';bit.style.background = ['#75a7ff', '#b18aff', '#edf1ff', 'var(--accent, #b18aff)'][i % 4];fx.append(bit);
      const animation = bit.animate([{ transform: 'translate(0,-20px) rotate(0deg)', opacity: 0 }, { opacity: .9, offset: .12 }, { transform: `translate(${Math.round(Math.random() * 160 - 80)}px,${innerHeight + 30}px) rotate(${180 + i * 29}deg)`, opacity: 0 }], { duration: 1800 + Math.random() * 650, delay: i * 12, easing: 'cubic-bezier(.2,.5,.5,1)', fill: 'both' });
      particles.add(animation);const done = () => { particles.delete(animation);bit.remove(); };animation.onfinish = done;animation.oncancel = done;
    }
    return true;
  }
  function stopParty() { clearTimeout(partyTimer);clearInterval(burstTimer);party = false;fx.classList.remove('party-on');clearParticles(); }
  function startParty() {
    stopParty();if (document.hidden) return 'Party stays off while this tab is hidden.\n';party = true;fx.classList.add('party-on');unlock('party');confetti();
    if (!reduced.matches) burstTimer = setInterval(confetti, 2800);
    partyTimer = setTimeout(() => { stopParty();announce('Party finished. Back to your desktop.'); }, 20000);
    return reduced.matches ? 'Party glow on for 20 seconds. Motion is disabled. Use party off to stop.\n' : 'Party on for 20 seconds. Use party off, Escape or Ctrl+C to stop.\n';
  }
  function setExperiment(value) {
    if (!['', 'aurora', 'stars', 'blueprint'].includes(value)) return;
    if (!value && experiment) unlock('reset');experiment = value;field.dataset.effect = value;field.hidden = !value;
    if (value) unlock('experiment');
    lab?.querySelectorAll('[data-experiment]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.experiment === value)));
    announce(value ? value[0].toUpperCase() + value.slice(1) + ' on. Reset restores the desktop.' : 'Experiments off. Desktop restored.');
  }
  function placePet() {
    placeFrame=0;if(drag)return;haltRoam();pet.setAttribute('aria-label','Pet '+state.pet.name+'. Drag to move, or use arrow keys.');pet.style.setProperty('--pet-fur',state.pet.colour);pet.style.setProperty('--pet-size',state.pet.size+'px');pet.dataset.motion=String(state.pet.motion&&!reduced.matches);dressPet();
    if(!state.pet.enabled||document.hidden||document.body.classList.contains('app-is-fullscreen')){pet.hidden=true;return;}
    const blocks=obstacles(),size=state.pet.size;
    const candidates=[position,{x:innerWidth-size-18,y:18},{x:18,y:18},{x:innerWidth-size-18,y:innerHeight-size-130},{x:18,y:innerHeight-size-130}].filter(Boolean);
    // Search additional free spots when corners are occupied by windows or shortcuts.
    for(let y=18;y<innerHeight-size-100;y+=size+32)for(let x=18;x<innerWidth-size-8;x+=size+32)candidates.push({x,y});
    const point=candidates.find(p=>model.safeRoute(p,p,size,blocks,innerWidth,innerHeight));pet.hidden=!point;
    if(point){position=point;pet.style.left=point.x+'px';pet.style.top=point.y+'px';queueRoam();}
  }
  function schedulePlace() { if (!placeFrame) placeFrame = requestAnimationFrame(placePet); }
  function react(mood) {
    haltRoam();clearTimeout(moodTimer);petAnimation?.cancel();pet.dataset.mood = mood;
    petCaption.textContent = mood === 'sleep' ? 'Z z z' : mood === 'happy' ? '♥' : state.pet.name;
    if (state.pet.motion && !reduced.matches && !document.hidden && mood !== 'sleep') petAnimation = sprite.animate([{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-9px) rotate(-5deg)', offset: .35 }, { transform: 'translateY(-4px) rotate(5deg)', offset: .65 }, { transform: 'translateY(0) rotate(0)' }], { duration: 750, iterations: mood === 'happy' ? 2 : 1 });
    if (mood !== 'sleep') moodTimer = setTimeout(() => { pet.dataset.mood = 'idle';petCaption.textContent = state.pet.name;queueRoam(); }, 2200);
  }
  // Companion controls are ordinary Settings controls. Secrets never appear here.
  const settings = [...document.querySelectorAll('#settings .settings-page')].find(n => n.querySelector('h3')?.textContent === 'Appearance');
  const section = el('section', 'pet-settings');section.append(el('h4', '', 'Desktop companion'), el('p', '', 'A roaming companion with a personality. It walks around free space, avoiding your controls. Play wakes it from a nap.'));
  const controls = [];
  function checkbox(label, property) { const row = el('label', 'row'), input = el('input');input.type = 'checkbox';input.disabled = true;row.append(el('span', '', label), input);section.append(row);controls.push(input);listen(input, 'change', () => { state.pet[property] = input.checked;if (state.pet.enabled) unlock('companion');if (!state.pet.motion) petAnimation?.cancel();save();schedulePlace(); });return input; }
  const enabled = checkbox('Show desktop pet', 'enabled'), motion = checkbox('Movement and reactions', 'motion');
  const nameRow = el('label', 'row'), name = el('input');name.type = 'text';name.maxLength = 18;name.autocomplete = 'off';name.disabled = true;nameRow.append(el('span', '', 'Pet name'), name);section.append(nameRow);controls.push(name);
  listen(name, 'change', () => { state.pet.name = name.value.trim().slice(0, 18) || 'Pixel';name.value = state.pet.name;petCaption.textContent = state.pet.name;pet.setAttribute('aria-label','Pet '+state.pet.name+'. Drag to move, or use arrow keys.');save(); });
  const customControls=[];
  function choice(label,property,options){const row=el('label','row'),input=el('select');input.disabled=true;for(const [value,title] of options){const option=el('option','',title);option.value=value;input.append(option);}row.append(el('span','',label),input);section.append(row);controls.push(input);customControls.push([input,property]);listen(input,'change',()=>{state.pet[property]=property==='size'?Number(input.value):input.value;save();schedulePlace();});}
  choice('Behaviour','behaviour',[['roam','Explore the desktop'],['perch','Stay in one spot']]);
  choice('Size','size',[['48','Tiny'],['64','Small'],['88','Medium'],['112','Large']]);
  choice('Walking speed','speed',[['relaxed','Relaxed'],['normal','Curious'],['zoomies','Zoomies']]);
  choice('Accessory','accessory',[['none','None'],['scarf','Blue scarf'],['crown','Moon crown']]);
  const colourRow=el('label','row'),colour=el('input');colour.type='color';colour.disabled=true;colourRow.append(el('span','','Fur colour'),colour);section.append(colourRow);controls.push(colour);listen(colour,'input',()=>{if(/^#[0-9a-f]{6}$/i.test(colour.value)){state.pet.colour=colour.value;pet.style.setProperty('--pet-fur',colour.value);}});listen(colour,'change',save);
  const petActions = el('div', 'pet-actions');
  for (const [label, mood] of [['Feed', 'happy'], ['Play', 'play'], ['Nap', 'sleep']]) { const b = el('button', '', label);b.type = 'button';b.disabled = true;controls.push(b);listen(b, 'click', () => { state.pet.enabled = true;enabled.checked = true;unlock('companion');if (label === 'Feed') unlock('kindness');react(mood);save();schedulePlace();announce(state.pet.name + (mood === 'sleep' ? ' is napping.' : mood === 'happy' ? ' loved the snack.' : ' is playing.')); });petActions.append(b); }
  section.append(petActions);settings?.append(section);
  function renderLog() {
    if (!log) return;log.replaceChildren();
    for (const [id, [title, hint]] of Object.entries(model.achievements)) { const row = el('li');row.append(el('strong', '', state.earned[id] ? title : 'Undiscovered'), el('span', '', state.earned[id] ? hint : 'There is more to find.'));log.append(row); }
  }
  function hideLab() {
    if (!lab) return;
    if (lab.classList.contains('app-fullscreen')) $('#exitAppFullscreen')?.click();
    lab.hidden = true;setExperiment('');if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });schedulePlace();
  }
  function openLab() {
    lastFocus = document.activeElement;
    if (!lab) {
      lab = el('section', 'os-window jammy-lab');lab.id = 'jammyLab';lab.setAttribute('aria-label', 'JammyLab');lab.hidden = true;
      const header = el('header', 'window-header'), lights = el('div', 'traffic-lights');
      for (const [kind, label] of [['close', 'Close JammyLab'], ['minimize', 'Minimize JammyLab'], ['maximize', 'Fullscreen JammyLab']]) { const button = el('button', 'traffic ' + kind, kind === 'close' ? '×' : kind === 'minimize' ? '−' : '+');button.setAttribute('aria-label', label);if (kind !== 'maximize') listen(button, 'click', hideLab);lights.append(button); }
      header.append(lights, el('strong', '', 'JammyLab'), el('small', '', 'Private research wing'));
      header.tabIndex = 0;header.setAttribute('aria-label', 'Move JammyLab with arrow keys');
      listen(header, 'keydown', e => { const delta = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key];if (e.target !== header || !delta || lab.classList.contains('app-fullscreen')) return;e.preventDefault();const r = lab.getBoundingClientRect();lab.style.transform = 'none';lab.style.left = Math.max(0, Math.min(innerWidth - r.width, r.left + delta[0])) + 'px';lab.style.top = Math.max(0, Math.min(innerHeight - 60, r.top + delta[1])) + 'px'; });
      const body = el('div', 'lab-body'), intro = el('div', 'lab-intro');intro.append(el('h1', '', 'You found the hatch.'), el('p', '', 'Small experiments. Absolutely no real science. Closing this room restores your desktop.'));
      const bench = el('div', 'lab-bench'), specimen = el('div', 'lab-specimen');const copy = sprite.cloneNode(true);copy.setAttribute('aria-hidden', 'true');specimen.append(copy, el('span', '', 'Specimen J · comfortably unbothered'));
      const switches = el('div', 'lab-switches');switches.append(el('h2', '', 'Desktop experiments'));
      for (const [value, title, detail] of [['aurora', 'Aurora glass', 'A soft wash behind your apps.'], ['stars', 'Star chart', 'Pinpricks of light across the desktop.'], ['blueprint', 'Blueprint', 'A quiet grid for imaginary inventions.']]) { const button = el('button', 'lab-switch');button.dataset.experiment = value;button.setAttribute('aria-pressed', 'false');button.append(el('strong', '', title), el('span', '', detail));listen(button, 'click', () => setExperiment(experiment === value ? '' : value));switches.append(button); }
      const reset = el('button', '', 'Reset experiments');listen(reset, 'click', () => setExperiment(''));switches.append(reset);bench.append(specimen, switches);
      const discovery = el('section', 'lab-discovery');discovery.append(el('h2', '', 'Discovery log'));log = el('ul');discovery.append(log);
      const clue = el('p', 'lab-clue', 'The terminal knows a magic word: xyzzy.');labStatus = el('p', 'lab-status');labStatus.setAttribute('role', 'status');
      body.append(intro, bench, discovery, clue, labStatus);lab.append(header, body);document.body.append(lab);lab.browClose = () => { hideLab();return true; };
      listen(lab, 'pointerdown', () => { lab.style.zIndex = String(Math.max(70, ...[...document.querySelectorAll('.os-window,#terminal')].map(n => Number(n.style.zIndex) || 0)) + 1); });
      listen(header, 'pointerdown', e => { if (e.button !== 0 || e.target.closest('button') || lab.classList.contains('app-fullscreen')) return;const r = lab.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;header.setPointerCapture(e.pointerId);const move = ev => { lab.style.transform = 'none';lab.style.left = Math.max(0, Math.min(innerWidth - r.width, ev.clientX - dx)) + 'px';lab.style.top = Math.max(0, Math.min(innerHeight - 60, ev.clientY - dy)) + 'px'; };const done = () => { header.removeEventListener('pointermove', move);header.removeEventListener('pointerup', done);header.removeEventListener('pointercancel', done); };header.addEventListener('pointermove', move);header.addEventListener('pointerup', done);header.addEventListener('pointercancel', done); });
      listen(lab, 'keydown', e => { if (e.key === 'Escape') { e.stopPropagation();hideLab(); } });
    }
    lab.hidden = false;lab.style.zIndex = String(Math.max(70, ...[...document.querySelectorAll('.os-window,#terminal')].map(n => Number(n.style.zIndex) || 0)) + 1);unlock('laboratory');renderLog();lab.querySelector('button').focus();schedulePlace();
  }
  const ready = (async () => {
    try { const saved = storage ? (await storage.get(key))[key] : JSON.parse(localStorage.getItem(key) || 'null');state = model.clean(saved); } catch { announce('Companion preferences could not be loaded. Defaults are active.'); }
    enabled.checked = state.pet.enabled;motion.checked = state.pet.motion;name.value = state.pet.name;colour.value=state.pet.colour;customControls.forEach(([input,property])=>input.value=String(state.pet[property]));petCaption.textContent = state.pet.name;controls.forEach(n => n.disabled = false);schedulePlace();
  })();
  async function command(name, args) {
    await ready;const request = model.parse(name, args);
    if (request.type === 'party') { if (request.action === 'on') return startParty();if (request.action === 'off') { stopParty();return 'Party off. Desktop restored.\n'; }return request.action === 'status' ? `Party is ${party ? 'on' : 'off'}.\n` : 'party on: 20 seconds of light and confetti. party off: stop immediately.\n'; }
    if (request.type === 'confetti') return confetti() ? 'Confetti! It clears itself in three seconds.\n' : 'Confetti skipped: reduced motion or a hidden tab is active.\n';
    if (request.type === 'lab') { if (request.action === 'open') { openLab();return 'JammyLab unlocked. Close the room or use lab reset to restore your desktop.\n'; }if (request.action === 'close') { hideLab();return 'Lab closed.\n'; }if (request.action === 'reset') { setExperiment('');return 'Experiments reset.\n'; }return 'jammylab: open the hidden room. lab close: close it. lab reset: clear experiments.\n'; }
    if (request.type === 'xyzzy') { unlock('secret');return 'A hatch clicks open somewhere. Try jammylab.\nFor after-hours research: party on. For a little celebration: confetti.\nCheck your discoveries with achievements.\n'; }
    return Object.entries(model.achievements).map(([id, [title, hint]]) => (state.earned[id] ? '[earned] ' + title + ' — ' + hint : '[locked] Undiscovered')).join('\n') + '\n';
  }
  window.jammyPlay = { command, stopEffects: () => { stopParty();setExperiment(''); } };
  listen(window, 'keydown', e => { if (e.key === 'Escape') stopParty(); });
  listen(window, 'resize', () => { if (lab) { lab.style.left = '';lab.style.top = '';lab.style.transform = ''; }schedulePlace(); });
  listen(reduced, 'change', () => { haltRoam();schedulePlace();petAnimation?.cancel();clearParticles();if (reduced.matches) clearInterval(burstTimer);else if (party) burstTimer = setInterval(confetti, 2800); });
  listen(document, 'visibilitychange', () => { if (document.hidden) { finishDrag(true);hovering=false;haltRoam();stopParty();petAnimation?.cancel(); }schedulePlace(); });
  const observer = new MutationObserver(records => { if (records.some(r => r.target === document.body || r.target.matches?.('.os-window,#terminal,#settings,#desktop .icon,.desktop-widget,#searchForm'))) { if (lab?.hidden && experiment) setExperiment('');schedulePlace(); } });
  observer.observe(document.body, { attributes: true, attributeFilter: ['hidden', 'style', 'class'], childList: true, subtree: true });
  listen(window, 'pagehide', e => { haltRoam();stopParty();clearTimeout(moodTimer);petAnimation?.cancel();cancelAnimationFrame(placeFrame);placeFrame = 0;if (!e.persisted) { observer.disconnect();lifetime.abort(); } });
  listen(window, 'pageshow', e => { if (e.persisted) schedulePlace(); });
})();
