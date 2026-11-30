'use strict';
// Bounded arithmetic parser. No eval/Function, identifiers, assignments or JS execution.
function browCalculate(source) {
 const text=source.trim().replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-');
 if(!text||text.length>200||!/^[\d\s.+\-*/%()^]+$/.test(text))return null;
 const tokens=text.match(/(?:\d+(?:\.\d*)?|\.\d+)|\*\*|[()+\-*/%^]/g)||[];
 if(tokens.join('')!==text.replace(/\s/g,''))return null;
 let i=0,depth=0;
 const fail=()=>{throw Error('Enter a complete expression');};
 function atom(){if(++depth>32)fail();let value;if(tokens[i]==='('){i++;value=sum();if(tokens[i++]!==')')fail();}else {const token=tokens[i++];if(!token||!/^\d|^\./.test(token))fail();value=Number(token);}depth--;return value;}
 function power(){let value=atom();if(tokens[i]==='^'||tokens[i]==='**'){i++;value=value**unary();}return value;}
 function unary(){if(tokens[i]==='+'){i++;return unary();}if(tokens[i]==='-'){i++;return -unary();}return power();}
 function product(){let value=unary();while(['*','/','%'].includes(tokens[i])){const op=tokens[i++],right=unary();if((op==='/'||op==='%')&&right===0)throw Error('Cannot divide by zero');value=op==='*'?value*right:op==='/'?value/right:value%right;}return value;}
 function sum(){let value=product();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++],right=product();value=op==='+'?value+right:value-right;}return value;}
 try{const value=sum();if(i!==tokens.length)fail();if(!Number.isFinite(value))throw Error('Result is too large');return {value:Number(value.toPrecision(12))};}catch(e){return {error:e.message};}
}
if(typeof module!=='undefined')module.exports=browCalculate;
