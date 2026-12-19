const fs = require('node:fs');
class CDP {
 constructor(ws){this.ws=ws;this.id=0;this.pending=new Map();this.events=[];ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const p=this.pending.get(m.id);this.pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result);}else this.events.push(m);});}
 static async connect(url){const ws=new WebSocket(url);await new Promise((r,j)=>{const timer=setTimeout(()=>j(Error('CDP connect timeout')),10000);ws.addEventListener('open',()=>{clearTimeout(timer);r();},{once:true});ws.addEventListener('error',j,{once:true});});return new CDP(ws);}
 send(method,params={}){return new Promise((resolve,reject)=>{const id=++this.id;const timer=setTimeout(()=>reject(Error('CDP timeout: '+method)),method==='Runtime.evaluate'?180000:15000);this.pending.set(id,{resolve:r=>{clearTimeout(timer);resolve(r);},reject:e=>{clearTimeout(timer);reject(e);}});this.ws.send(JSON.stringify({id,method,params}));});}
 async eval(expression){const r=await this.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
}
module.exports={CDP};
if(require.main===module)(async()=>{const targets=await(await fetch('http://127.0.0.1:9228/json')).json();const c=await CDP.connect(targets.find(t=>t.type==='page'&&t.url.startsWith('http://127.0.0.1:8765')).webSocketDebuggerUrl);try{console.log(JSON.stringify(await c.eval(fs.readFileSync(process.argv[2],'utf8')),null,2));}finally{c.ws.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
