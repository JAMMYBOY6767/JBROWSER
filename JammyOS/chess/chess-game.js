const {setup,tone}=window.GameKit,E=window.ChessEngine;
const ui=setup({title:'Chess',instructions:'Choose white or black. Select a piece, then a highlighted square. Right-click to mark a square; right-drag to draw an arrow.',canvas:false});
ui.board.className='chess-board';
ui.wrap.classList.add('chess-layout');
ui.status.setAttribute('role','status');
document.querySelector('.game-head h1').innerHTML='Chess <small>JammyOS Club</small>';
document.querySelector('.scores').innerHTML='<span>Wins <strong id="score">0</strong></span><span>Best <strong id="best">0</strong></span>';
document.querySelector('.toolbar').insertAdjacentHTML('beforeend','<button id="takeback" disabled>↶ Take back</button><button id="hintMove">◇ Hint</button><button id="flipBoard" aria-pressed="false">⇅ Flip board</button>');
document.querySelector('.hint').textContent='Arrow keys to explore · Enter to select · Esc to clear · Right-drag to draw arrows';
ui.wrap.insertAdjacentHTML('beforeend',`<aside class="chess-panel" aria-label="Match details">
 <div class="chess-brand"><img class="chess-brand-mark" src="../icon128.png" width="35" height="35" alt=""><span>JammyOS<small>Chess Club</small></span></div>
 <div id="computerChip" class="player-chip"><span class="player-avatar computer-avatar">♟</span><span class="player-name"><strong>Computer</strong><small>Black pieces</small></span><span class="turn-lamp"></span></div>
 <div id="computerCaptures" class="captured-pieces" aria-label="Pieces captured by computer"></div>
 <label class="bot-setting" for="botLevel"><span>Bot strength</span><select id="botLevel"><option value="novice">Rookie · ~250 Elo</option><option value="learner" selected>Beginner · ~500 Elo</option><option value="casual">Challenger · ~800 Elo</option><option value="strong">Expert · ~1200 Elo</option></select></label>
 <label class="bot-setting" for="playerColor"><span>Play as</span><select id="playerColor"><option value="w">White · move first</option><option value="b">Black · bot moves first</option></select></label>
 <label class="bot-setting" for="boardTheme"><span>Board finish</span><select id="boardTheme"><option value="twilight">Twilight</option><option value="midnight">Midnight</option><option value="ice">Glacier</option></select></label>
 <div class="match-divider"><span>VS</span></div>
 <div id="humanChip" class="player-chip"><span class="player-avatar human-avatar">♙</span><span class="player-name"><strong>You</strong><small>White pieces</small></span><span class="turn-lamp"></span></div>
 <div id="humanCaptures" class="captured-pieces" aria-label="Pieces captured by you"></div>
 <div class="chess-insight"><div class="insight-head"><strong>Position estimate</strong><span id="evalText">Equal · 0.0</span></div><div class="eval-track" role="meter" aria-label="White's position share" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"><span id="evalFill"></span><i></i></div><small>Fast local engine estimate · white / black</small><div class="opening-head">Opening</div><strong id="openingName">Starting position</strong></div>
 <div class="moves-heading"><strong>Move history</strong><span id="moveCount">0 moves</span></div>
 <div id="chessMoves" class="chess-moves" aria-live="polite"><p>Your opening move goes here.</p></div>
 <p class="chess-tip">Changing colour starts a new match. Elo labels are estimates. Click a piece for legal moves; right-click to mark or draw arrows.</p>
 </aside>`);

const matchOptions=document.createElement('details');matchOptions.className='chess-options';
matchOptions.innerHTML='<summary>Match settings</summary>';
ui.wrap.querySelectorAll('.bot-setting,.chess-tip').forEach(control=>matchOptions.append(control));
ui.wrap.querySelector('.chess-insight').before(matchOptions);
const glyph={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const shapes={
 P:'<circle class="form" cx="32" cy="17" r="8"/><path class="form" d="M26 27h12l5 17H21z"/><path class="etch" d="M27 31h10"/>',
 R:'<path class="form" d="M17 13h8v6h5v-6h5v6h5v-6h8v14H17z"/><path class="form" d="M23 27h18l-2 18H25z"/><path class="etch" d="M24 30h16M28 33v10M36 33v10"/>',
 N:'<path class="form" d="M20 45c2-10 2-19 9-26l10-8 10 11-3 10-8-2-5-5-5 7 7 4 2 9z"/><circle class="eye" cx="39" cy="21" r="2"/><path class="etch" d="M24 38c4-2 8-2 12 0"/>',
 B:'<path class="form" d="M32 10c-8 7-13 14-13 23 0 6 5 11 13 13 8-2 13-7 13-13 0-9-5-16-13-23z"/><path class="etch" d="M37 19 27 35M23 40h18"/>',
 Q:'<circle class="form" cx="15" cy="17" r="3"/><circle class="form" cx="32" cy="11" r="3"/><circle class="form" cx="49" cy="17" r="3"/><path class="form" d="M15 23 24 31 32 17 40 31 49 23 44 45H20z"/><path class="etch" d="M22 38h20"/>',
 K:'<path class="form" d="M29 8h6v8h7v6h-7v8h-6v-8h-7v-6h7z"/><path class="form" d="M23 31c2-5 5-7 9-7s7 2 9 7l-3 14H26z"/><path class="etch" d="M25 38h14"/>'
};
const iconCache={};
function icon(piece){if(!piece)return'';if(iconCache[piece])return iconCache[piece];const side=piece===piece.toUpperCase()?'white':'black';return iconCache[piece]=`<svg class="piece-svg ${side}" viewBox="0 0 64 64" aria-hidden="true"><g stroke-linejoin="round" stroke-linecap="round">${shapes[piece.toUpperCase()]}<path class="form" d="M19 46h26l4 7H15z"/></g></svg>`}
ui.wrap.insertAdjacentHTML('beforeend',`<div id="promotion" class="promotion-backdrop" hidden><div class="promotion-dialog" role="dialog" aria-modal="true" aria-labelledby="promotionTitle"><div class="promotion-heading"><span>PAWN PROMOTION</span><button id="promotionCancel" type="button" aria-label="Cancel promotion">×</button></div><h2 id="promotionTitle">Choose your new piece</h2><div class="promotion-choices">${[['Q','Queen'],['R','Rook'],['B','Bishop'],['N','Knight']].map(([piece,name])=>`<button type="button" data-piece="${piece}">${icon(piece)}<strong>${name}</strong></button>`).join('')}</div><p>Select a piece to finish your move.</p></div></div>`);
const promotionDialog=ui.wrap.querySelector('#promotion');
const safeText=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pieceName=p=>({K:'king',Q:'queen',R:'rook',B:'bishop',N:'knight',P:'pawn'})[p.toUpperCase()];
const square=i=>String.fromCharCode(97+i%8)+(8-Math.floor(i/8));
const color=p=>p===p.toUpperCase()?'w':'b';
let state=E.initial(),selected=-1,focusIndex=60,thinking=false,animating=false,animationToken=0,promotionMoves=null,wins=0,generation=0,saved=null,moveList=[],moveKeys=[],botLevel='learner',playerColor='w',insightState=null,flipped=false,boardTheme='twilight';
const takebacks=[];let engineWorker=null,engineJob=0,pendingEngine=null,moveTimer=0;
const undoButton=document.querySelector('#takeback'),hintButton=document.querySelector('#hintMove');
const botSelect=ui.wrap.querySelector('#botLevel');
const colorSelect=ui.wrap.querySelector('#playerColor'),botColor=()=>playerColor==='w'?'b':'w',viewIndex=i=>(playerColor==='w')!==flipped?i:63-i;
const highlights=new Set(),arrows=new Map();let annotationStart=-1,annotationHover=-1,lastAnnotationPointerUp=0;
function arrowPath(from,to,preview=false){from=viewIndex(from);to=viewIndex(to);const fx=from%8*100+50,fy=Math.floor(from/8)*100+50,tx=to%8*100+50,ty=Math.floor(to/8)*100+50,dx=tx-fx,dy=ty-fy,len=Math.hypot(dx,dy),endX=tx-dx/len*28,endY=ty-dy/len*28;return `<path d="M${fx} ${fy} L${endX} ${endY}" stroke="${preview?'#c4b5fd':'#8aa8ff'}" stroke-width="${preview?12:16}" stroke-linecap="round" fill="none" opacity="${preview?'.6':'.78'}" marker-end="url(#chessArrowHead)"/>`}
function arrowMarkup(){let lines='';for(const[from,to]of arrows.values())lines+=arrowPath(from,to);if(annotationStart>=0&&annotationHover>=0&&annotationHover!==annotationStart)lines+=arrowPath(annotationStart,annotationHover,true);return `<defs><marker id="chessArrowHead" markerWidth="4" markerHeight="4" refX="2.6" refY="2" orient="auto" markerUnits="strokeWidth"><path d="M0 0 L4 2 L0 4 Z" fill="#8aa8ff"/></marker></defs>${lines}`}
function annotationSVG(){return `<svg class="chess-annotations" viewBox="0 0 800 800" preserveAspectRatio="none" aria-hidden="true">${arrowMarkup()}</svg>`}
function renderAnnotations(){ui.board.querySelector('.chess-annotations').innerHTML=arrowMarkup();ui.board.querySelectorAll('button[data-i]').forEach(b=>b.classList.toggle('annotated',highlights.has(Number(b.dataset.i))))}
function toggleHighlight(i){highlights.has(i)?highlights.delete(i):highlights.add(i);renderAnnotations()}
function toggleArrow(from,to){const key=`${from}-${to}`;arrows.has(key)?arrows.delete(key):arrows.set(key,[from,to]);renderAnnotations()}
function clearAnnotations(){if(!highlights.size&&!arrows.size)return;highlights.clear();arrows.clear();renderAnnotations()}
function valid(data){const s=data?.state;return !!s&&Array.isArray(s.board)&&s.board.length===64&&s.board.every(p=>typeof p==='string'&&/^[prnbqkPRNBQK]?$/.test(p))&&s.board.filter(p=>p==='K').length===1&&s.board.filter(p=>p==='k').length===1&&['w','b'].includes(s.turn)&&typeof s.rights==='string'&&/^[KQkq]*$/.test(s.rights)&&Number.isInteger(s.ep)&&s.ep>=-1&&s.ep<64&&Number.isInteger(s.half)&&s.half>=0&&Number.isInteger(s.full)&&s.full>0&&Array.isArray(s.history)&&s.history.length<=101&&s.history.every(k=>typeof k==='string'&&k.length<90)}
function persist(){saved={state,wins,botLevel,playerColor,boardTheme,moveList:moveList.slice(-100),moveKeys:moveKeys.slice(-100)};ui.b.send('progress',{value:saved})}
function notation(move,after){if(move.castle)return move.castle.toLowerCase()==='k'?'O-O':'O-O-O';let text=(move.piece.toUpperCase()==='P'?'':move.piece.toUpperCase())+square(move.from)+(move.capture?'×':'–')+square(move.to);if(move.promo)text+='='+move.promo.toUpperCase();if(E.inCheck(after,after.turn))text+='+';return text}
const moveKey=move=>square(move.from)+square(move.to)+(move.promo?move.promo.toLowerCase():'');
const openings=[
 ['e2e4','King’s Pawn Opening'],['d2d4','Queen’s Pawn Opening'],['c2c4','English Opening'],['g1f3','Réti Opening'],['f2f4','Bird’s Opening'],
 ['e2e4 e7e5','Open Game'],['e2e4 c7c5','Sicilian Defense'],['e2e4 e7e6','French Defense'],['e2e4 c7c6','Caro-Kann Defense'],['e2e4 d7d5','Scandinavian Defense'],['e2e4 g8f6','Alekhine Defense'],['e2e4 d7d6','Pirc Defense'],
 ['e2e4 e7e5 g1f3','King’s Knight Opening'],['e2e4 e7e5 f1c4','Bishop’s Opening'],['e2e4 e7e5 b1c3','Vienna Game'],['e2e4 e7e5 f2f4','King’s Gambit'],['e2e4 e7e5 f2f4 e5f4','King’s Gambit Accepted'],
 ['e2e4 e7e5 g1f3 b8c6','King’s Knight Opening'],['e2e4 e7e5 g1f3 b8c6 f1c4','Italian Game'],['e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4','Evans Gambit'],['e2e4 e7e5 g1f3 b8c6 f1b5','Ruy López'],['e2e4 e7e5 g1f3 b8c6 d2d4','Scotch Game'],['e2e4 e7e5 g1f3 g8f6','Petrov Defense'],['e2e4 e7e5 b1c3 g8f6 f2f4','Vienna Gambit'],['e2e4 e7e5 d2d4 e5d4 c2c3','Danish Gambit'],
 ['d2d4 d7d5','Closed Game'],['d2d4 d7d5 c2c4','Queen’s Gambit'],['d2d4 d7d5 c2c4 d5c4','Queen’s Gambit Accepted'],['d2d4 d7d5 c2c4 e7e6','Queen’s Gambit Declined'],['d2d4 d7d5 c2c4 c7c6','Slav Defense'],['d2d4 d7d5 c2c4 e7e5','Albin Countergambit'],
 ['d2d4 g8f6','Indian Defense'],['d2d4 g8f6 c2c4 g7g6','King’s Indian Defense'],['d2d4 g8f6 c2c4 e7e6 b1c3 f8b4','Nimzo-Indian Defense'],['d2d4 g8f6 c2c4 e7e5','Budapest Gambit'],['d2d4 f7f5','Dutch Defense'],['d2d4 d7d5 c1f4','London System'],
 ['e2e4 c7c5 g1f3 d7d6 d2d4','Open Sicilian'],['e2e4 c7c5 b1c3','Closed Sicilian'],['e2e4 c7c5 d2d4 c5d4 c2c3','Smith-Morra Gambit'],['e2e4 e7e6 d2d4 d7d5','French Defense'],['e2e4 c7c6 d2d4 d7d5','Caro-Kann Defense']
].map(([line,name])=>[line.split(' '),name]);
function openingName(){if(!moveKeys.length)return'Starting position';let best='Unclassified opening',depth=0;for(const [line,name] of openings){if(line.length>moveKeys.length||line.length<depth)continue;if(line.every((key,i)=>key===moveKeys[i])){best=name;depth=line.length}}return best}
function renderInsight(){if(insightState===state)return;insightState=state;const end=E.result(state),cp=end?.type==='draw'?0:-E.evaluate(state),mate=end?.type==='mate';const label=mate?`${end.winner==='w'?'White':'Black'} wins by mate`:end?.type==='draw'?'Draw · 0.0':Math.abs(cp)<10?'Equal · 0.0':`${cp>0?'White':'Black'} +${(Math.abs(cp)/100).toFixed(1)}`;const share=mate?(end.winner==='w'?100:0):Math.max(8,Math.min(92,50+40*Math.tanh(cp/450)));ui.wrap.querySelector('#evalText').textContent=label;ui.wrap.querySelector('#evalFill').style.width=`${share}%`;const meter=ui.wrap.querySelector('.eval-track');meter.setAttribute('aria-valuenow',String(Math.round(share)));meter.setAttribute('aria-valuetext',label);ui.wrap.querySelector('#openingName').textContent=openingName()}
function captured(side){const baseline={P:8,N:2,B:2,R:2,Q:1},current={P:0,N:0,B:0,R:0,Q:0};for(const p of state.board)if(p&&color(p)===side&&current[p.toUpperCase()]!==undefined)current[p.toUpperCase()]++;let out='';for(const p of['Q','R','B','N','P'])for(let n=0;n<Math.max(0,baseline[p]-current[p]);n++)out+=glyph[side==='w'?p:p.toLowerCase()];return out||'No captures yet'}
function renderPanel(){
 const computer=ui.wrap.querySelector('#computerChip'),human=ui.wrap.querySelector('#humanChip');
 computer.classList.toggle('on-turn',state.turn===botColor());human.classList.toggle('on-turn',state.turn===playerColor);
 computer.querySelector('small').textContent=botColor()==='w'?'White pieces':'Black pieces';human.querySelector('small').textContent=playerColor==='w'?'White pieces':'Black pieces';
 ui.wrap.querySelector('#computerCaptures').textContent=captured(playerColor);ui.wrap.querySelector('#humanCaptures').textContent=captured(botColor());
 ui.wrap.querySelector('#moveCount').textContent=`${moveList.length} ${moveList.length===1?'move':'moves'}`;
 const rows=[];for(let i=0;i<moveList.length;i+=2)rows.push(`<div class="move-row"><span>${Math.floor(i/2)+1}.</span><strong>${safeText(moveList[i]||'')}</strong><strong>${safeText(moveList[i+1]||'')}</strong></div>`);
 const log=ui.wrap.querySelector('#chessMoves');log.innerHTML=rows.join('')||(state.last?'<p>Earlier moves were not recorded.</p>':'<p>Your opening move goes here.</p>');log.scrollTop=log.scrollHeight;
 renderInsight();
}
function status(){if(ui.phase==='over')return;ui.setStatus(thinking||state.turn===botColor()?'Computer is choosing a move…':E.inCheck(state,playerColor)?'Check — protect your king.':`Your move · Turn ${state.full}`)}
function draw(){
 const restoreFocus=ui.board.contains(document.activeElement);
 undoButton.disabled=!takebacks.length||animating;hintButton.disabled=ui.phase!=='playing'||thinking||animating||state.turn!==playerColor;

 const options=selected>=0&&state.turn===playerColor?E.legal(state,playerColor).filter(m=>m.from===selected):[];
 const targets=new Set(options.map(m=>m.to)),checked=E.inCheck(state,state.turn)?state.board.indexOf(state.turn==='w'?'K':'k'):-1;
 ui.board.innerHTML=Array.from({length:64},(_,display)=>{
  const i=viewIndex(display),p=state.board[i],[x,y]=E.xy(display),classes=['chess-square',(x+y)%2?'dark':'light'];
  if(selected===i)classes.push('selected');if(targets.has(i))classes.push(p?'capture-target':'target');
  if(state.last&&(state.last.from===i||state.last.to===i))classes.push('last');if(checked===i)classes.push('checked');if(highlights.has(i))classes.push('annotated');
  return `<button class="${classes.join(' ')}" data-i="${i}" tabindex="${i===focusIndex?0:-1}" aria-pressed="${selected===i}" aria-label="${square(i)}${p?` ${color(p)==='w'?'white':'black'} ${pieceName(p)}`:''}">${p?icon(p):''}${x===0?`<small class="rank">${square(i)[1]}</small>`:''}${y===7?`<small class="file">${square(i)[0]}</small>`:''}</button>`;
 }).join('')+annotationSVG();
 ui.board.querySelectorAll('button[data-i]').forEach(b=>b.onclick=()=>choose(Number(b.dataset.i)));
 renderPanel();
 if(restoreFocus)ui.board.querySelector(`button[data-i="${focusIndex}"]`)?.focus({preventScroll:true});
}
function finish(){undoButton.disabled=!takebacks.length;hintButton.disabled=ui.phase!=='playing'||state.turn!==playerColor;const end=E.result(state);if(!end){status();return false}thinking=false;hintButton.disabled=true;
 if(end.type==='mate'){if(end.winner===playerColor){wins++;ui.setScore(wins);ui.b.achievement('Chess victory');ui.show('Checkmate — you win',`You defeated the computer in ${state.full} moves.`)}else ui.show('Checkmate — computer wins','Play again and try a new plan.');tone(ui.b,end.winner===playerColor?740:170,.18)}
 else ui.show('Draw',`Game drawn by ${end.reason}.`);persist();return true;
}
function animateMove(move,movingPiece,capturedPiece,done){
 const reduced=typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(reduced||typeof document.createElement!=='function'){done();return}
 const cell=ui.board.clientWidth/8;if(!cell){done();return}
 animating=true;const token=++animationToken,ghosts=[];
 function ghost(from,to,piece,className='chess-move-ghost'){
  from=viewIndex(from);to=viewIndex(to);const el=document.createElement('div');el.className=className;el.style.width=`${cell}px`;el.style.height=`${cell}px`;el.style.left=`${from%8*cell}px`;el.style.top=`${Math.floor(from/8)*cell}px`;el.innerHTML=icon(piece);ui.board.appendChild(el);ghosts.push(el);
  return{el,dx:(to%8-from%8)*cell,dy:(Math.floor(to/8)-Math.floor(from/8))*cell};
 }
 const movers=[ghost(move.from,move.to,movingPiece)];
 const landing=ui.board.querySelector(`button[data-i="${move.to}"] .piece-svg`);if(landing)landing.style.visibility='hidden';
 if(move.castle){const rookFrom=move.castle==='K'?63:move.castle==='Q'?56:move.castle==='k'?7:0,rookTo=move.castle==='K'?61:move.castle==='Q'?59:move.castle==='k'?5:3;movers.push(ghost(rookFrom,rookTo,movingPiece==='K'?'R':'r'));const rook=ui.board.querySelector(`button[data-i="${rookTo}"] .piece-svg`);if(rook)rook.style.visibility='hidden'}
 if(capturedPiece){const captureAt=move.epCapture?move.to+(movingPiece==='P'?8:-8):move.to;ghost(captureAt,captureAt,capturedPiece,'chess-capture-ghost')}
 void ui.board.offsetWidth;
 requestAnimationFrame(()=>{if(token!==animationToken)return;for(const m of movers)m.el.style.transform=`translate(${m.dx}px,${m.dy}px)`});
 moveTimer=setTimeout(()=>{if(token!==animationToken)return;for(const el of ghosts)el.remove();for(const m of movers){const to=m===movers[0]?move.to:(move.castle==='K'?61:move.castle==='Q'?59:move.castle==='k'?5:3);const piece=ui.board.querySelector(`button[data-i="${to}"] .piece-svg`);if(piece)piece.style.visibility=''}ui.board.querySelector(`button[data-i="${move.to}"]`)?.classList.add('landing');animating=false;done();undoButton.disabled=!takebacks.length;hintButton.disabled=thinking||ui.phase!=='playing'||state.turn!==playerColor},200);
}
function capturedOn(move){return move.epCapture?state.board[move.to+(move.piece==='P'?8:-8)]:state.board[move.to]}
function makeHumanMove(move){cancelEngine();takebacks.push({state,wins,moveList:moveList.slice(),moveKeys:moveKeys.slice()});if(takebacks.length>100)takebacks.shift();promotionMoves=null;promotionDialog.hidden=true;selected=-1;const piece=state.board[move.from],captured=capturedOn(move);state=E.apply(state,move);moveList.push(notation(move,state));moveKeys.push(moveKey(move));tone(ui.b,move.capture?480:330,.05);persist();draw();animateMove(move,piece,captured,()=>{if(!finish())computerTurn()})}
function showPromotion(options){promotionMoves=options;promotionDialog.querySelectorAll('[data-piece]').forEach(button=>{const piece=playerColor==='w'?button.dataset.piece:button.dataset.piece.toLowerCase();button.querySelector('.piece-svg').outerHTML=icon(piece)});promotionDialog.hidden=false;promotionDialog.querySelector('[data-piece="Q"]')?.focus?.();ui.setStatus('Choose a promotion piece.')}
function choose(i){
 clearAnnotations();if(ui.phase!=='playing'||thinking||animating||state.turn!==playerColor||promotionMoves)return;focusIndex=i;const p=state.board[i];
 if(i===selected){selected=-1;draw();return}
 if(selected>=0){const options=E.legal(state,playerColor).filter(m=>m.from===selected&&m.to===i);if(options.length){if(options.length>1)showPromotion(options);else makeHumanMove(options[0]);return}}
 selected=p&&color(p)===playerColor?i:-1;draw();
}
function cancelPromotion(){if(!promotionMoves)return;promotionMoves=null;promotionDialog.hidden=true;draw();ui.board.querySelector(`button[data-i="${selected}"]`)?.focus?.();status()}
promotionDialog.addEventListener('click',e=>{const button=e.target.closest('[data-piece]');if(button){const piece=playerColor==='w'?button.dataset.piece:button.dataset.piece.toLowerCase(),move=promotionMoves?.find(m=>m.promo===piece);if(move)makeHumanMove(move)}else if(e.target===promotionDialog||e.target.closest('#promotionCancel'))cancelPromotion()});
promotionDialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();cancelPromotion()}else if(e.key==='Tab'){const buttons=[...promotionDialog.querySelectorAll('button')],first=buttons[0],last=buttons[buttons.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});
// A packaged worker keeps local analysis off the desktop's UI thread.
function cancelEngine(){engineJob++;engineWorker?.terminate();engineWorker=null;pendingEngine=null;hintButton.disabled=false}
function analyse(level,callback){
 cancelEngine();const id=engineJob;hintButton.disabled=true;
 try{engineWorker=new Worker('engine-worker.js');pendingEngine=callback;
 engineWorker.onmessage=event=>{if(id!==engineJob)return;const move=event.data.move;engineWorker.terminate();engineWorker=null;pendingEngine=null;hintButton.disabled=false;callback(move)};
 engineWorker.onerror=()=>{if(id!==engineJob)return;cancelEngine();thinking=false;ui.setStatus('Analysis could not start. Take back or restart to try again.');draw()};
 engineWorker.postMessage({state,level});
 }catch{thinking=false;hintButton.disabled=false;ui.setStatus('Local analysis unavailable. Restart to try again.')}
}
function computerTurn(){
 if(state.turn!==botColor()||ui.phase!=='playing'||document.hidden)return;thinking=true;status();hintButton.disabled=true;const token=++generation;
 analyse(botLevel,move=>{if(token!==generation||ui.b.shutdown||ui.phase!=='playing')return;
 if(!move){thinking=false;finish();return}const piece=state.board[move.from],captured=capturedOn(move);state=E.apply(state,move);moveList.push(notation(move,state));moveKeys.push(moveKey(move));persist();tone(ui.b,move.capture?390:250,.05);draw();ui.setStatus('Computer moving…');animateMove(move,piece,captured,()=>{thinking=false;finish()});
 });
}
function stopAnalysis(){generation++;cancelEngine();thinking=false}
undoButton.onclick=()=>{if(!takebacks.length||animating)return;stopAnalysis();const previous=takebacks.pop();state=previous.state;wins=previous.wins;ui.setScore(wins);moveList=previous.moveList;moveKeys=previous.moveKeys;selected=-1;promotionMoves=null;promotionDialog.hidden=true;ui.play();clearAnnotations();persist();draw();ui.setStatus('Move taken back. Try another idea.')};
hintButton.onclick=()=>{if(ui.phase!=='playing'||thinking||animating||state.turn!==playerColor)return;const position=state;ui.setStatus('Finding an idea…');analyse('strong',move=>{if(state!==position||ui.phase!=='playing'||!move)return;selected=move.from;focusIndex=move.from;draw();arrows.clear();arrows.set('hint',[move.from,move.to]);renderAnnotations();ui.setStatus('Try '+pieceName(move.piece)+' '+square(move.from)+' to '+square(move.to)+'.')})};
document.querySelector('#flipBoard').onclick=event=>{if(animating)return;flipped=!flipped;event.currentTarget.setAttribute('aria-pressed',String(flipped));draw()};
const themeSelect=ui.wrap.querySelector('#boardTheme');themeSelect.onchange=()=>{boardTheme=themeSelect.value;document.body.dataset.boardTheme=boardTheme;persist()};
// Pause work with the game, and resume only when its normal controls resume play.
document.querySelector('#pause').addEventListener('click',()=>{if(ui.phase==='paused')stopAnalysis();else if(!animating&&state.turn===botColor())computerTurn();draw()});
document.querySelector('#overlayButton').addEventListener('click',()=>{if(ui.phase==='playing'&&!thinking&&!animating&&state.turn===botColor())computerTurn();draw()});
ui.b.onMessage(msg=>{if(msg.type==='pause'||msg.type==='shutdown')stopAnalysis()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopAnalysis();if(ui.phase==='playing')ui.pause()}});
window.addEventListener('pagehide',()=>{stopAnalysis();clearTimeout(moveTimer);animationToken++});
function startGame(){selected=-1;promotionMoves=null;promotionDialog.hidden=true;draw();if(E.result(state)){ui.show('Match complete','Start a fresh game to play again.');return}if(state.turn===botColor())computerTurn();else status()}
function restart(){stopAnalysis();takebacks.length=0;clearTimeout(moveTimer);generation++;animationToken++;thinking=false;animating=false;selected=-1;promotionMoves=null;moveList=[];moveKeys=[];highlights.clear();arrows.clear();annotationStart=-1;annotationHover=-1;promotionDialog.hidden=true;state=E.initial();persist();draw();if(ui.phase==='playing'&&state.turn===botColor())computerTurn();else status()}
ui.board.addEventListener('contextmenu',e=>{e.preventDefault();if(annotationStart>=0||Date.now()-lastAnnotationPointerUp<350)return;const cell=e.target.closest('button[data-i]');if(cell)toggleHighlight(Number(cell.dataset.i))});
botSelect.addEventListener('change',()=>{botLevel=botSelect.value;persist();if(ui.phase==='playing'&&state.turn===playerColor)ui.setStatus(`Bot changed to ${botSelect.selectedOptions[0].textContent}. Your move.`)});
colorSelect.addEventListener('change',()=>{playerColor=colorSelect.value;restart()});
ui.board.addEventListener('pointerdown',e=>{if(e.button!==2)return;const cell=e.target.closest('button[data-i]');if(!cell)return;e.preventDefault();annotationStart=Number(cell.dataset.i);annotationHover=annotationStart});
ui.board.addEventListener('pointermove',e=>{if(annotationStart<0)return;const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('button[data-i]');const hover=cell&&ui.board.contains(cell)?Number(cell.dataset.i):-1;if(hover!==annotationHover){annotationHover=hover;renderAnnotations()}});
window.addEventListener('pointerup',e=>{if(e.button!==2||annotationStart<0)return;e.preventDefault();const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('button[data-i]');const to=cell&&ui.board.contains(cell)?Number(cell.dataset.i):-1;if(to>=0){if(to===annotationStart)toggleHighlight(to);else toggleArrow(annotationStart,to)}annotationStart=-1;annotationHover=-1;lastAnnotationPointerUp=Date.now();renderAnnotations()});
ui.board.addEventListener('focusin',e=>{const cell=e.target.closest('button[data-i]');if(cell){focusIndex=Number(cell.dataset.i);ui.board.querySelectorAll('button[data-i]').forEach(b=>b.tabIndex=b===cell?0:-1)}});
ui.board.addEventListener('keydown',e=>{if(ui.phase!=='playing'||promotionMoves)return;
 if(e.key==='Escape'){selected=-1;clearAnnotations();draw();return}
 const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-8,ArrowDown:8}[e.code];if(step!==undefined){e.preventDefault();let display=viewIndex(focusIndex);if(step===-1&&display%8===0||step===1&&display%8===7)return;focusIndex=viewIndex(Math.max(0,Math.min(63,display+step)));ui.board.querySelectorAll('button[data-i]').forEach(b=>b.tabIndex=Number(b.dataset.i)===focusIndex?0:-1);ui.board.querySelector('button[tabindex="0"]')?.focus();return}
 if(e.code==='Enter'||e.code==='Space'){e.preventDefault();choose(focusIndex)}
});
ui.b.onMessage(msg=>{if(msg.type==='settings'&&valid(msg.progress)){saved=msg.progress;if(ui.phase==='start'){state=saved.state;wins=Math.max(0,Number(saved.wins)||0);moveList=Array.isArray(saved.moveList)?saved.moveList.filter(x=>typeof x==='string').slice(-100):[];moveKeys=Array.isArray(saved.moveKeys)?saved.moveKeys.filter(x=>typeof x==='string'&&/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(x)).slice(-100):moveList.map((text,i)=>{const found=text.match(/([a-h][1-8])[–×]([a-h][1-8])(?:=([QRBN]))?/);return found?found[1]+found[2]+(found[3]||'').toLowerCase():text.startsWith('O-O-O')?(i%2?'e8c8':'e1c1'):text.startsWith('O-O')?(i%2?'e8g8':'e1g1'):''});botLevel=['novice','learner','casual','strong'].includes(saved.botLevel)?saved.botLevel:'learner';playerColor=saved.playerColor==='b'?'b':'w';boardTheme=['twilight','midnight','ice'].includes(saved.boardTheme)?saved.boardTheme:'twilight';themeSelect.value=boardTheme;document.body.dataset.boardTheme=boardTheme;botSelect.value=botLevel;colorSelect.value=playerColor;ui.setScore(wins);draw();ui.setStatus('Saved game ready.')}}});
ui.start(startGame,restart);draw();ui.setStatus('Choose a side and bot. Your game saves automatically.');
document.querySelector('#overlayTitle').textContent='Your next good move';
document.querySelector('#overlayText').textContent='A quiet place to play, experiment, and improve. Choose your opponent beside the board.';
document.querySelector('#overlayButton').textContent='Play chess';
// Keep covered squares out of the tab order without blocking match settings.
const overlay=document.querySelector('#overlay');
const syncCoveredControls=()=>{ui.board.inert=!overlay.hidden||!promotionDialog.hidden;ui.wrap.querySelector('.chess-panel').inert=!promotionDialog.hidden;document.querySelector('.toolbar').inert=!promotionDialog.hidden};
const coverObserver=new MutationObserver(syncCoveredControls);
coverObserver.observe(overlay,{attributes:true,attributeFilter:['hidden']});
coverObserver.observe(promotionDialog,{attributes:true,attributeFilter:['hidden']});
syncCoveredControls();window.addEventListener('pagehide',()=>coverObserver.disconnect());
