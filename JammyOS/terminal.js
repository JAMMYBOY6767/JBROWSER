(() => {
  'use strict';
  const $=s=>document.querySelector(s), key='browOSTerminalV1';
  const panel=$('#terminal'), input=$('#terminalInput'), output=$('#terminalOutput'), prompt=$('#terminalPrompt');
  let shell, historyIndex=0, draft='', timer=null, busy=false, commandFocus=true;
  const storage=globalThis.chrome?.storage?.local;
  async function save(){if(window.parent!==window&&window.parent.browFiles){await window.parent.browFiles.save();document.dispatchEvent(new Event('browos:files-changed'));return;}const value={fs:shell.fs,history:shell.history};if(storage)await storage.set({[key]:value});else localStorage.setItem(key,JSON.stringify(value));document.dispatchEvent(new Event('browos:files-changed'));}
  function print(text,kind=''){if(!text)return;const row=document.createElement('div');row.className=kind;row.textContent=text;output.append(row);while(output.childElementCount>400)output.firstChild.remove();output.scrollTop=output.scrollHeight;}
  function update(){prompt.textContent=`jammy@JammyOS:${shell.cwd.replace(/^\/home\/jammy(?=\/|$)/,'~')}$`;historyIndex=shell.history.length;}
  function stop(){if(timer!==null){clearInterval(timer);timer=null;$('#terminalMatrix').hidden=true;$('#terminalClock').hidden=true;output.hidden=false;panel.classList.remove('matrix-mode');print('Stopped.');}}
  function close(){stop();panel.hidden=true;$('#terminalBtn').setAttribute('aria-expanded','false');$('#terminalBtn').focus();}
  function open(){if(shell)update();panel.hidden=false;$('#terminalBtn').setAttribute('aria-expanded','true');input.focus();}
  function url(value){if(!value)throw Error('Usage: open example.com');const u=new URL(/^[a-z][a-z0-9+.-]*:/i.test(value)?value:'https://'+value);if(!['https:','http:'].includes(u.protocol))throw Error('Only http(s) URLs are supported');return u.href;}
  async function openUrl(u){if(globalThis.chrome?.tabs)await chrome.tabs.create({url:u});else window.open(u,'_blank','noopener');return 'Opened '+u+'\n';}
  const clockView=document.createElement('div');clockView.id='terminalClock';clockView.hidden=true;clockView.setAttribute('aria-label','Live terminal clock');$('#terminalBody').append(clockView);
  const digits=['111101101101111','010110010010111','111001111100111','111001111001111','101101111001001','111100111001111','111100111101111','111001001001001','111101111101111','111101111001111'];
  function ttyClock(args){
    if(args.includes('--help')||args.includes('-h'))return 'tty-clock [-s] [-12] [-C 0..7]\n-s show seconds · -12 use 12-hour time · -C choose colour\nClock is centered. Press q, Escape or Ctrl+C to stop.\n';
    let seconds=false,twelve=false,colour=null;for(let i=0;i<args.length;i++){if(args[i]==='-s')seconds=true;else if(args[i]==='-12')twelve=true;else if(args[i]==='-c'){}else if(args[i]==='-C'){const v=args[++i];if(!/^[0-7]$/.test(v||''))throw Error('tty-clock: -C needs a colour from 0 to 7');colour=Number(v);}else throw Error('tty-clock: unknown option '+args[i]+' (try --help)');}
    stop();output.hidden=true;clockView.hidden=false;clockView.style.color=colour===null?'var(--tty-clock-color, #c5b5e8)':['#a1a1aa','#ff7b86','#8eb4ff','#f5d980','#91b8ff','#d3a3fa','#79dde5','#f4f6fb'][colour];
    const face=document.createElement('div');face.className='tty-face';const date=document.createElement('div');date.className='tty-date';const hint=document.createElement('div');hint.className='tty-hint';hint.textContent='LIVE LOCAL TIME  ·  Q / ESC / CTRL+C TO EXIT';clockView.replaceChildren(face,date,hint);
    let last='';const draw=()=>{const now=new Date(),hour=now.getHours();const value=String(twelve?(hour%12||12):hour).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0')+(seconds?':'+String(now.getSeconds()).padStart(2,'0'):'');if(value!==last){last=value;face.replaceChildren();for(const char of value){const digit=document.createElement('span');digit.className=char===':'?'tty-colon':'tty-digit';const mask=char===':'?'01010':digits[Number(char)];for(const bit of mask){const pixel=document.createElement('i');pixel.className=bit==='1'?'lit':'';digit.append(pixel);}face.append(digit);}face.setAttribute('aria-label',value+(twelve?(hour<12?' AM':' PM'):''));}date.textContent=now.toLocaleDateString([],{weekday:'long',day:'numeric',month:'long',year:'numeric'})+(twelve?(hour<12?' · AM':' · PM'):'');};draw();timer=setInterval(draw,250);return '';
  }
  input.addEventListener('keydown',e=>{if(!clockView.hidden&&e.key.toLowerCase()==='q'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();stop();}});
  function systemAction(action){const host=parent!==window?parent:window;if(!host.browSystem)throw Error('Desktop tools are still loading. Try again.');host.browSystem[action]();return action==='screensaver'?'':'Opened Task Manager.\n';}
  async function playful(name,args){const host=parent!==window?parent:window;if(!host.jammyPlay)throw Error('Desktop extras are still loading. Try again.');const result=await host.jammyPlay.command(name,args);if(['lab','jammylab'].includes(name)&&(!args.length||args[0]==='open'))commandFocus=false;return result;}
  const bridge={
    party:args=>playful('party',args),
    confetti:args=>playful('confetti',args),
    jammylab:args=>playful('jammylab',args),
    lab:args=>playful('lab',args),
    xyzzy:args=>playful('xyzzy',args),
    achievements:args=>playful('achievements',args),
    htop:()=>systemAction('taskManager'),
    top:()=>systemAction('taskManager'),
    screensaver:()=>systemAction('screensaver'),
    'tty-clock':ttyClock,
    files:()=>{document.dispatchEvent(new Event('browos:files'));return 'Opened Files.\n';},
    clear:()=>{output.textContent='';return '';}, exit:()=>{close();return '';},
    open:args=>openUrl(url(args[0])),search:args=>{if(!args.length)throw Error('Usage: search words');return openUrl('https://www.google.com/search?q='+encodeURIComponent(args.join(' ')));},
    settings:()=>{$('#setBtn').click();return 'Settings toggled.\n';},
    tabs:async()=>{if(!globalThis.chrome?.tabs)throw Error('Load as an extension to list browser tabs');return (await chrome.tabs.query({})).map(t=>`${t.id}  ${t.title||'Untitled'}\n    ${t.url||''}`).join('\n')+'\n';},
    tab:async args=>{if(!globalThis.chrome?.tabs)throw Error('Load as an extension to switch tabs');if(!/^\d+$/.test(args[0]||''))throw Error('Usage: tab ID (see tabs)');const t=await chrome.tabs.update(Number(args[0]),{active:true});await chrome.windows.update(t.windowId,{focused:true});return 'Tab activated.\n';},
    download:args=>{if(!args[0])throw Error('Usage: download file');const data=shell.read(args[0]),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/plain'}));a.download=shell.path(args[0]).split('/').pop();a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return 'Downloaded '+a.download+'\n';},
    cmatrix:()=>{stop();const canvas=$('#terminalMatrix');canvas.hidden=false;output.hidden=true;panel.classList.add('matrix-mode');const ctx=canvas.getContext('2d');let drops=[];
      const resize=()=>{const w=canvas.clientWidth,h=canvas.clientHeight;if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;drops=Array.from({length:Math.ceil(w/16)},()=>Math.random()*-30);}};resize();
      timer=setInterval(()=>{if(document.hidden)return;resize();ctx.globalCompositeOperation='destination-out';ctx.fillStyle='rgba(0,0,0,.12)';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.globalCompositeOperation='source-over';ctx.font='15px monospace';drops.forEach((y,i)=>{ctx.fillStyle=Math.random()>.97?'#ece7ff':'#9b91ff';ctx.fillText(String.fromCharCode(0x30a0+Math.floor(Math.random()*90)),i*16,y*16);drops[i]=(y*16>canvas.height&&Math.random()>.97)?0:y+1;});},65);return 'Entering the Matrix… Ctrl+C or Esc to stop.\n';}

  };
  $('#terminalBtn').addEventListener('click',()=>panel.hidden?open():close());
  document.addEventListener('browos:terminal',open);
  document.addEventListener('browos:command',e=>{open();if(!shell||busy)return;input.value=e.detail;$('#terminalForm').requestSubmit();});
  document.addEventListener('browos:minimize-all',()=>{if(!panel.hidden)close();});
  $('#terminalMin').addEventListener('click',close);
  $('#terminalClose').addEventListener('click',close);
  $('#terminalMax').addEventListener('click',()=>{const max=panel.classList.toggle('maximized');$('#terminalMax').setAttribute('aria-label',max?'Restore terminal':'Maximize terminal');});
  $('#terminalForm').addEventListener('submit',async e=>{e.preventDefault();if(!shell||busy)return;stop();const line=input.value.trim();if(!line)return;input.value='';shell.history.push(line);shell.history=shell.history.slice(-200);print(prompt.textContent+' '+line,'terminal-command');busy=true;commandFocus=true;input.disabled=true;try{print(await shell.run(line,bridge));}catch(err){print(err.message,'terminal-error');}finally{try{await save();}catch{print('Could not save terminal files. Export important files with download.','terminal-error');}busy=false;input.disabled=false;update();if(!panel.hidden&&commandFocus)input.focus();}});
  input.addEventListener('keydown',e=>{
    if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();if(historyIndex===shell.history.length)draft=input.value;historyIndex=Math.max(0,Math.min(shell.history.length,historyIndex+(e.key==='ArrowUp'?-1:1)));input.value=historyIndex===shell.history.length?draft:shell.history[historyIndex];}
    if(e.key==='Tab'){e.preventDefault();const value=input.value;const words=value.split(/\s+/),last=words.at(-1);const commands='help man pwd ls cd mkdir touch cat cp mv rm echo grep head tail wc sort uniq rev whoami hostname uname date uptime history neofetch cowsay fortune flip roll sudo'.split(' ').concat(Object.keys(bridge));let candidates;if(words.length===1)candidates=commands.filter(s=>s.startsWith(last));else{const slash=last.lastIndexOf('/'),prefix=last.slice(0,slash+1),base=last.slice(slash+1),dir=shell.path(prefix||'.');const start=dir==='/'?'/':dir+'/';candidates=Object.keys(shell.fs).filter(p=>p.startsWith(start)&&!p.slice(start.length).includes('/')&&p.slice(start.length).startsWith(base)).map(p=>prefix+p.slice(start.length)+(shell.fs[p]===null?'/':''));}if(candidates.length===1)input.value=value.slice(0,value.length-last.length)+candidates[0];else if(candidates.length)print(candidates.join('  '));}
  });
  document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.altKey&&e.key.toLowerCase()==='t'){e.preventDefault();open();}if(panel.hidden||!panel.contains(document.activeElement))return;if(e.key==='Escape'){(parent!==window?parent:window).jammyPlay?.stopEffects();e.preventDefault();if(timer!==null)stop();else close();}if(e.ctrlKey&&e.key.toLowerCase()==='l'&&panel.contains(document.activeElement)){e.preventDefault();output.textContent='';}if(e.ctrlKey&&e.key.toLowerCase()==='c'&&!window.getSelection().toString()){e.preventDefault();(parent!==window?parent:window).jammyPlay?.stopEffects();stop();input.value='';print('^C');}});
  // Drag the window by its title bar, keeping controls in the viewport.
  $('#terminalHeader').addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('button')||panel.classList.contains('maximized'))return;const r=panel.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;const header=e.currentTarget;header.setPointerCapture(e.pointerId);function move(ev){panel.style.left=Math.max(0,Math.min(innerWidth-panel.offsetWidth,ev.clientX-dx))+'px';panel.style.top=Math.max(0,Math.min(innerHeight-80,ev.clientY-dy))+'px';}function done(){header.removeEventListener('pointermove',move);header.removeEventListener('pointerup',done);header.removeEventListener('pointercancel',done);}header.addEventListener('pointermove',move);header.addEventListener('pointerup',done);header.addEventListener('pointercancel',done);});
  window.addEventListener('resize',()=>{panel.style.left='';panel.style.top='';});
  (async()=>{let saved;try{saved=storage?(await storage.get(key))[key]:JSON.parse(localStorage.getItem(key)||'null');}catch{}shell=new BrowShell(saved);if(window.parent!==window&&window.parent.browFiles){shell.fs=window.parent.browFiles.shell.fs;}window.browFiles={shell,save};update();input.disabled=false;document.dispatchEvent(new Event('browos:files-ready'));print('JammyOS terminal','terminal-banner');print('Your own little corner of the command line.\nPersistent browser files · Type help to explore · Try cmatrix\n');})();
})();

