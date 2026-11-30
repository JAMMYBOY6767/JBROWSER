'use strict';
// A small browser shell: no eval, native execution, or access to host files.
class BrowShell {
  constructor(saved) {
    this.fs = Object.assign(Object.create(null), saved?.fs || {'/':null,'/home':null,'/home/jammy':null,'/home/jammy/readme.txt':'Welcome to JammyOS!\nTry: mkdir projects\n     echo "hello world" > projects/hello.txt\n     cat projects/hello.txt | grep hello\n     cmatrix\n\nThese files live in browser storage, not on your computer.\n'});
    this.cwd = '/home/jammy'; this.started = Date.now();
    this.history = Array.isArray(saved?.history) ? saved.history.slice(-200) : [];
  }
  path(p = '~') {
    if (p === '~' || p.startsWith('~/')) p = '/home/jammy' + p.slice(1);
    const parts = (p.startsWith('/') ? p : this.cwd + '/' + p).split('/'), out = [];
    for (const part of parts) { if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); }
    return '/' + out.join('/');
  }
  exists(p) { return Object.hasOwn(this.fs,p); }
  read(p) { p=this.path(p); if (!this.exists(p)) throw Error('No such file: '+p); if(this.fs[p]===null) throw Error('Is a directory: '+p); return this.fs[p]; }
  write(p,text) { p=this.path(p); if(this.fs[p]===null) throw Error('Is a directory: '+p); const parent=p.slice(0,p.lastIndexOf('/'))||'/'; if(!this.exists(parent)||this.fs[parent]!==null) throw Error('No such directory: '+parent); if(text.length>1000000) throw Error('File exceeds 1 MB limit'); this.fs[p]=text; }
  tokenize(line) {
    const tokens=[]; let word='', active=false, quote='';
    for(let i=0;i<line.length;i++) { const c=line[i];
      if(c==='\\' && quote!=="'") { if(++i>=line.length) throw Error('Trailing escape'); word+=line[i]; active=true; }
      else if(quote) { if(c===quote) quote=''; else word+=c; }
      else if(c==='"'||c==="'") { quote=c; active=true; }
      else if(/\s/.test(c)) { if(active) tokens.push({v:word}); word='';active=false; }
      else if('|><;&'.includes(c)) { if(active) tokens.push({v:word});word='';active=false; let op=c; if(c==='>'&&line[i+1]==='>'){op+='>';i++;} tokens.push({op}); }
      else {word+=c;active=true;}
    }
    if(quote) throw Error('Unclosed quote'); if(active) tokens.push({v:word}); return tokens;
  }
  async run(line, bridge={}) {
    const tokens=this.tokenize(line); if(!tokens.length)return '';
    if(tokens.some(t=>t.op && !['|','>','>>'].includes(t.op))) throw Error('Supported operators: |, >, >>');
    let dest,append=false; const redirect=tokens.findIndex(t=>t.op==='>'||t.op==='>>');
    if(redirect>=0) { if(redirect!==tokens.length-2||tokens[redirect+1].op)throw Error('Use > file or >> file at the end'); dest=tokens[redirect+1].v;append=tokens[redirect].op==='>>';tokens.splice(redirect); }
    const stages=[[]]; for(const t of tokens) { if(t.op==='|')stages.push([]);else stages.at(-1).push(t.v); }
    if(stages.some(s=>!s.length))throw Error('Missing command');
    let output=''; for(const [i,stage] of stages.entries()) output=await this.command(stage, i ? output : null, bridge);
    if(dest!==undefined) { const p=this.path(dest);this.write(p,(append&&this.exists(p)?this.read(p):'')+output);return ''; }return output;
  }
  async command([raw,...args], stdin, bridge) {
    const cmd=raw.toLowerCase(), text=()=>args.length?args.map(p=>this.read(p)).join(''):stdin??'';
    const required=(n=1)=>{if(args.length<n)throw Error(cmd+': missing operand');};
    switch(cmd) {
      case 'help': case 'man': return `JammyOS shell — browser workspace\nFiles: pwd, ls [path], cd [path], mkdir [-p] path, touch file, cat file,\n       cp source target, mv source target, rm [-r] path, download file\nText:  echo text, grep [-i] text [file], head [file], tail [file],\n       wc [file], sort [file], uniq [file], rev [file]\nSystem: htop, top, screensaver, whoami, hostname, uname, date, uptime, history, clear, exit\nBrowser: open URL, search words, tabs, tab ID, settings\nFun: tty-clock [-s] [-12], cmatrix (or Cmatrix), neofetch, cowsay words, fortune, flip, roll [sides]\nShell: quotes, pipes |, > overwrite, >> append; paths support ~ and ..\nKeys: ↑/↓ history, Tab complete, Ctrl+L clear, Ctrl+C stop, Esc close\nExample: echo "hello JammyOS" > hello.txt\n         cat hello.txt | grep hello\nFiles persist in this browser profile. This is not a native Linux shell.\n`;
      case 'pwd':return this.cwd+'\n';
      case 'cd': {const p=this.path(args[0]);if(!this.exists(p)||this.fs[p]!==null)throw Error('No such directory: '+p);this.cwd=p;return '';}
      case 'ls': {const p=this.path(args.find(a=>!a.startsWith('-'))||'.');if(!this.exists(p))throw Error('No such path: '+p);if(this.fs[p]!==null)return p.split('/').pop()+'\n';const prefix=p==='/'?'/':p+'/';return Object.keys(this.fs).filter(k=>k.startsWith(prefix)&&k!==p&&!k.slice(prefix.length).includes('/')).sort().map(k=>k.slice(prefix.length)+(this.fs[k]===null?'/':'')).join('  ')+'\n';}
      case 'mkdir': {const recursive=args[0]==='-p';if(recursive)args.shift();required();for(const name of args){const p=this.path(name);const paths=recursive?p.split('/').slice(1).map((_,i)=>'/'+p.split('/').slice(1,i+2).join('/')):[p];for(const dir of paths){if(this.exists(dir)){if(recursive&&this.fs[dir]===null)continue;throw Error('Already exists: '+dir);}this.write(dir,'');this.fs[dir]=null;}}return '';}
      case 'touch': required();for(const p of args)if(!this.exists(this.path(p)))this.write(p,'');return '';
      case 'cat':required(stdin===null?1:0);return text();
      case 'echo':return args.join(' ')+'\n';
      case 'cp': case 'mv': {required(2);const source=this.path(args[0]);let target=this.path(args[1]);if(this.fs[target]===null)target=target+'/'+source.split('/').pop();if(source===target)throw Error('Source and destination are the same');this.write(target,this.read(source));if(cmd==='mv')delete this.fs[source];return '';}
      case 'rm': {const recursive=args[0]==='-r';if(recursive)args.shift();required();for(const name of args){const p=this.path(name);if(['/','/home','/home/jammy'].includes(p)||this.cwd===p||this.cwd.startsWith(p+'/'))throw Error('Cannot remove home or current directory');if(!this.exists(p))throw Error('No such path: '+p);if(this.fs[p]===null&&!recursive)throw Error('Is a directory; use rm -r');for(const k of Object.keys(this.fs))if(k===p||k.startsWith(p+'/'))delete this.fs[k];}return '';}
      case 'grep': {const insensitive=args[0]==='-i';if(insensitive)args.shift();required();const needle=args.shift();const value=text();return value.split('\n').filter(l=>(insensitive?l.toLowerCase():l).includes(insensitive?needle.toLowerCase():needle)).join('\n')+'\n';}
      case 'head':return text().split('\n').slice(0,10).join('\n')+'\n';
      case 'tail':return text().replace(/\n$/,'').split('\n').slice(-10).join('\n')+'\n';
      case 'wc': {const s=text();return `${(s.match(/\n/g)||[]).length} lines  ${s.trim()?s.trim().split(/\s+/).length:0} words  ${new TextEncoder().encode(s).length} bytes\n`;}
      case 'sort':return text().replace(/\n$/,'').split('\n').sort().join('\n')+'\n';
      case 'uniq':return text().replace(/\n$/,'').split('\n').filter((l,i,a)=>!i||l!==a[i-1]).join('\n')+'\n';
      case 'rev':return text().split('\n').map(l=>Array.from(l).reverse().join('')).join('\n');
      case 'whoami':return 'jammy\n';case 'hostname':return 'JammyOS\n';
      case 'uname':return 'JammyOS browser shell 1.0 (JavaScript; no Linux kernel)\n';
      case 'date':return new Date().toString()+'\n';case 'uptime':return Math.floor((Date.now()-this.started)/1000)+' seconds this session\n';
      case 'history':return this.history.map((s,i)=>`${i+1}  ${s}`).join('\n')+'\n';
      case 'neofetch':return `   JJJJJJJJJJ    jammy@JammyOS\n       JJ        -------------\n       JJ        OS: JammyOS\n       JJ        Shell: brow shell 2.0\n  JJ   JJ        Files: ${Object.keys(this.fs).filter(k=>this.fs[k]!==null).length}\n  JJ   JJ        Uptime: ${Math.floor((Date.now()-this.started)/1000)}s\n   JJJJJ         Theme: midnight glass\n                 Home: /home/jammy\n`;
      case 'cowsay': {const s=(args.join(' ')||stdin||'Moo. Have you tried turning it off and on?').trim().slice(0,150);return ` ${'_'.repeat(s.length+2)}\n< ${s} >\n ${'-'.repeat(s.length+2)}\n        \\   ^__^\n         \\  (oo)\\_______\n            (__)\\       )\\/\\\n                ||----w |\n                ||     ||\n`;}
      case 'fortune':return ['There is no cloud. Just someone else’s computer.','You are one semicolon away from greatness.','sudo make me a sandwich','The bug is always in the last place you look.','A tiny hatch hums behind the terminal. The old magic word is xyzzy.'][Math.floor(Math.random()*5)]+'\n';
      case 'flip':return (Math.random()<.5?'Heads':'Tails')+'\n';
      case 'roll': {const n=Number(args[0]||6);if(!Number.isInteger(n)||n<2||n>1000000)throw Error('Sides must be 2–1000000');return String(1+Math.floor(Math.random()*n))+'\n';}
      case 'sudo':return 'jammy is already the supreme ruler of this browser tab.\n';
      default: if(bridge[cmd])return await bridge[cmd](args, this);throw Error(raw+': command not found. Type help.');
    }
  }
}
if(typeof module!=='undefined')module.exports=BrowShell;
