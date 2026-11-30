'use strict';
class BrowSnake {
 constructor(random=Math.random){this.random=random;this.reset();}
 reset(){this.body=[{x:7,y:10},{x:6,y:10},{x:5,y:10}];this.direction={x:1,y:0};this.pending=null;this.score=0;this.over=false;this.won=false;this.placeFood();}
 placeFood(){const empty=[];for(let y=0;y<20;y++)for(let x=0;x<20;x++)if(!this.body.some(p=>p.x===x&&p.y===y))empty.push({x,y});if(!empty.length){this.over=this.won=true;this.food=null;}else this.food=empty[Math.floor(this.random()*empty.length)];}
 turn(x,y){if(this.pending||this.over||Math.abs(x)+Math.abs(y)!==1)return;if(x===-this.direction.x&&y===-this.direction.y)return;this.pending={x,y};}
 step(){if(this.over)return;if(this.pending){this.direction=this.pending;this.pending=null;}const head={x:this.body[0].x+this.direction.x,y:this.body[0].y+this.direction.y};const eat=this.food&&head.x===this.food.x&&head.y===this.food.y;const collisionBody=eat?this.body:this.body.slice(0,-1);if(head.x<0||head.x>=20||head.y<0||head.y>=20||collisionBody.some(p=>p.x===head.x&&p.y===head.y)){this.over=true;return;}this.body.unshift(head);if(eat){this.score+=10;this.placeFood();}else this.body.pop();}
}
if(typeof module!=='undefined')module.exports=BrowSnake;
