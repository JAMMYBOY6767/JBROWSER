(function(){
'use strict';
const inside=(x,y)=>x>=0&&x<8&&y>=0&&y<8;
const index=(x,y)=>y*8+x;
const xy=i=>[i%8,Math.floor(i/8)];
const side=p=>!p?null:p===p.toUpperCase()?'w':'b';
const opponent=c=>c==='w'?'b':'w';
const type=p=>p.toUpperCase();
const initial=()=>{const board=Array(64).fill('');'rnbqkbnr'.split('').forEach((p,x)=>{board[x]=p;board[8+x]='p';board[48+x]='P';board[56+x]=p.toUpperCase()});const s={board,turn:'w',rights:'KQkq',ep:-1,half:0,full:1,history:[],last:null};s.history=[key(s)];return s};
const key=s=>s.board.map(p=>p||'.').join('')+'|'+s.turn+'|'+s.rights+'|'+s.ep;
function attacked(board,target,by){
 const [x,y]=xy(target),pawn=by==='w'?'P':'p',sourceY=y-(by==='w'?-1:1);
 for(const dx of[-1,1])if(inside(x+dx,sourceY)&&board[index(x+dx,sourceY)]===pawn)return true;
 const knight=by==='w'?'N':'n';for(const[dx,dy]of[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]])if(inside(x+dx,y+dy)&&board[index(x+dx,y+dy)]===knight)return true;
 const king=by==='w'?'K':'k';for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)if((dx||dy)&&inside(x+dx,y+dy)&&board[index(x+dx,y+dy)]===king)return true;
 for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
  let nx=x+dx,ny=y+dy;while(inside(nx,ny)){const p=board[index(nx,ny)];if(p){if(side(p)===by&&(type(p)==='Q'||(dx===0||dy===0?type(p)==='R':type(p)==='B')))return true;break}nx+=dx;ny+=dy}
 }
 return false;
}
const kingAt=(board,c)=>board.indexOf(c==='w'?'K':'k');
const inCheck=(s,c)=>attacked(s.board,kingAt(s.board,c),opponent(c));
function pseudo(s,c){
 const b=s.board,moves=[];
 const add=(from,to,extra={})=>{const target=b[to];if(target&&side(target)===c)return;if(type(target||'')==='K')return;moves.push({from,to,piece:b[from],capture:target||'',...extra})};
 const pawnMove=(from,to,extra={})=>{const final=xy(to)[1]===(c==='w'?0:7);if(final)for(const p of(c==='w'?['Q','R','B','N']:['q','r','b','n']))add(from,to,{...extra,promo:p});else add(from,to,extra)};
 for(let from=0;from<64;from++){
  const p=b[from];if(!p||side(p)!==c)continue;const [x,y]=xy(from),t=type(p);
  if(t==='P'){
   const d=c==='w'?-1:1,ny=y+d;if(!inside(x,ny))continue;
   const one=index(x,ny);if(!b[one]){pawnMove(from,one);const two=index(x,y+2*d);if(y===(c==='w'?6:1)&&!b[two])add(from,two,{double:true})}
   for(const dx of[-1,1])if(inside(x+dx,ny)){const to=index(x+dx,ny);if(b[to]&&side(b[to])!==c)pawnMove(from,to);else if(to===s.ep&&b[index(x+dx,y)]===(c==='w'?'p':'P'))add(from,to,{epCapture:true,capture:c==='w'?'p':'P'})}
   continue;
  }
  if(t==='N'){for(const[dx,dy]of[[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]])if(inside(x+dx,y+dy))add(from,index(x+dx,y+dy));continue}
  if(t==='K'){
   for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)if((dx||dy)&&inside(x+dx,y+dy))add(from,index(x+dx,y+dy));
   if(c==='w'&&from===60&&!inCheck(s,c)){
    if(s.rights.includes('K')&&b[63]==='R'&&!b[61]&&!b[62]&&!attacked(b,61,'b')&&!attacked(b,62,'b'))add(60,62,{castle:'K'});
    if(s.rights.includes('Q')&&b[56]==='R'&&!b[59]&&!b[58]&&!b[57]&&!attacked(b,59,'b')&&!attacked(b,58,'b'))add(60,58,{castle:'Q'});
   }
   if(c==='b'&&from===4&&!inCheck(s,c)){
    if(s.rights.includes('k')&&b[7]==='r'&&!b[5]&&!b[6]&&!attacked(b,5,'w')&&!attacked(b,6,'w'))add(4,6,{castle:'k'});
    if(s.rights.includes('q')&&b[0]==='r'&&!b[3]&&!b[2]&&!b[1]&&!attacked(b,3,'w')&&!attacked(b,2,'w'))add(4,2,{castle:'q'});
   }
   continue;
  }
  const dirs=t==='B'?[[1,1],[-1,1],[1,-1],[-1,-1]]:t==='R'?[[1,0],[-1,0],[0,1],[0,-1]]:[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
  for(const[dx,dy]of dirs){let nx=x+dx,ny=y+dy;while(inside(nx,ny)){const to=index(nx,ny);if(!b[to])add(from,to);else{if(side(b[to])!==c)add(from,to);break}nx+=dx;ny+=dy}}
 }
 return moves;
}
function apply(s,m){
 const board=s.board.slice(),p=board[m.from],c=side(p),captured=board[m.to];board[m.from]='';board[m.to]=m.promo||p;
 if(m.epCapture)board[m.to+(c==='w'?8:-8)]='';
 if(m.castle){const rookFrom=m.castle==='K'?63:m.castle==='Q'?56:m.castle==='k'?7:0,rookTo=m.castle==='K'?61:m.castle==='Q'?59:m.castle==='k'?5:3;board[rookTo]=board[rookFrom];board[rookFrom]=''}
 let rights=s.rights;
 if(p==='K')rights=rights.replace(/[KQ]/g,'');if(p==='k')rights=rights.replace(/[kq]/g,'');
 for(const[pos,right]of[[63,'K'],[56,'Q'],[7,'k'],[0,'q']])if(m.from===pos||m.to===pos)rights=rights.replace(right,'');
 const next={board,turn:opponent(c),rights,ep:m.double?(m.from+m.to)/2:-1,half:type(p)==='P'||captured||m.epCapture?0:s.half+1,full:s.full+(c==='b'?1:0),history:s.history.slice(-100),last:{from:m.from,to:m.to}};
 next.history.push(key(next));return next;
}
function legal(s,c=s.turn){return pseudo(s,c).filter(m=>{const next=apply(s,m),king=kingAt(next.board,c);return king>=0&&!attacked(next.board,king,opponent(c))})}
function result(s){
 if(s.half>=100)return{type:'draw',reason:'50-move rule'};
 const current=key(s);if(s.history.filter(k=>k===current).length>=3)return{type:'draw',reason:'threefold repetition'};
 const material=s.board.filter(p=>p&&type(p)!=='K');if(material.length===0||material.length===1&&['B','N'].includes(type(material[0])))return{type:'draw',reason:'insufficient material'};
 const moves=legal(s);if(moves.length)return null;
 return inCheck(s,s.turn)?{type:'mate',winner:opponent(s.turn)}:{type:'draw',reason:'stalemate'};
}
const values={P:100,N:320,B:335,R:500,Q:900,K:0};
function evaluate(s){let score=0;for(let i=0;i<64;i++){const p=s.board[i];if(!p)continue;const[x,y]=xy(i),c=side(p),t=type(p),center=(3.5-Math.abs(x-3.5))+(3.5-Math.abs(y-3.5));let v=values[t]+(t==='P'?(c==='b'?y:7-y)*8:center*(t==='N'||t==='B'?5:2));score+=c==='b'?v:-v}return score}
function search(s,depth,alpha,beta,ply){const end=result(s);if(end)return end.type==='mate'?(end.winner==='b'?100000-ply:-100000+ply):0;if(depth===0)return evaluate(s);const moves=legal(s).sort((a,b)=>(!!b.capture*10+!!b.promo*8)-(!!a.capture*10+!!a.promo*8));if(s.turn==='b'){let best=-Infinity;for(const m of moves){best=Math.max(best,search(apply(s,m),depth-1,alpha,beta,ply+1));alpha=Math.max(alpha,best);if(alpha>=beta)break}return best}let best=Infinity;for(const m of moves){best=Math.min(best,search(apply(s,m),depth-1,alpha,beta,ply+1));beta=Math.min(beta,best);if(alpha>=beta)break}return best}
function bestMove(s,level='strong'){
 const bot=s.turn,sign=bot==='b'?1:-1,moves=legal(s,bot);if(!moves.length)return null;
 if(level==='novice')return moves[Math.floor(Math.random()*moves.length)];
 if(level==='learner'||level==='casual'){
  const noise=level==='learner'?230:75;
  const ranked=moves.map(move=>{const next=apply(s,move),end=result(next);return{move,score:end?.type==='mate'&&end.winner===bot?100000:sign*evaluate(next)+Math.random()*noise-noise/2}});
  ranked.sort((a,b)=>b.score-a.score);
  if(level==='learner'&&Math.random()<.22)return ranked[Math.floor(Math.random()*Math.min(8,ranked.length))].move;
  return ranked[0].move;
 }
 const depth=s.board.filter(Boolean).length<=10?3:2;let best=-Infinity,choice=moves[0];for(const m of moves){const v=sign*search(apply(s,m),depth-1,-Infinity,Infinity,1)+Math.random()*.15;if(v>best){best=v;choice=m}}return choice
}
window.ChessEngine={initial,key,attacked,inCheck,pseudo,apply,legal,result,evaluate,bestMove,xy,index};
})();
