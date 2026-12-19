const fs=require('node:fs'),path=require('node:path');
const index=process.argv.indexOf('--out');
const out=path.resolve(index>=0?process.argv[index+1]:'temp/perf');
const read=file=>JSON.parse(fs.readFileSync(out+'/'+file,'utf8'));
const round=n=>Math.round(n*1000)/1000;
if(fs.existsSync(out+'/results.json')){
 const runs=read('results.json').runs;
 console.table(runs.map(r=>({name:r.options.name,frames:r.frames,cpu95:round(r.cpuMs.p95),cpu99:round(r.cpuMs.p99),render95:round(r.renderCpuMs.p95),gpu95:round(r.gpuMs.p95),draws:round(r.draws.mean),bullets:round(r.projectiles.mean),fx:round(r.fx.mean),interval99:round(r.intervalMs.p99),over33:r.over33Ms,checksPerFrame:round(r.collisionChecks/r.frames)})));
}
for(const name of ['diagnostic-normal','diagnostic-500']){
 if(!fs.existsSync(out+'/'+name+'.cpuprofile'))continue;
 const cpu=read(name+'.cpuprofile'),byId=new Map(cpu.nodes.map(n=>[n.id,n])),times=new Map();
 for(let i=0;i<cpu.samples.length;i++){const n=byId.get(cpu.samples[i]);const key=JSON.stringify(n.callFrame);times.set(key,(times.get(key)||0)+(cpu.timeDeltas[i]||0)/1000);}
 const cpuTop=[...times].sort((a,b)=>b[1]-a[1]).slice(0,35).map(([k,ms])=>({frame:JSON.parse(k),selfMs:round(ms)}));
 const heap=read(name+'.heapprofile'),allocations=[];
 function walk(node,stack=[]){const next=[...stack,node.callFrame.functionName||'(anonymous)'];if(node.selfSize)allocations.push({function:node.callFrame.functionName,url:node.callFrame.url,line:node.callFrame.lineNumber,bytes:node.selfSize,stack:next});for(const child of node.children||[])walk(child,next);}
 walk(heap.head);
 const allocatedBytes=allocations.reduce((n,a)=>n+a.bytes,0);
 const trace=read(name+'.trace.json');
 const gcNames=[...new Set(trace.filter(e=>/GC|Scaveng/i.test(e.name)).map(e=>e.name))];
 const gcEvents=trace.filter(e=>['MinorGC','MajorGC'].includes(e.name)&&e.ph==='X');
 const durationSeconds=(cpu.endTime-cpu.startTime)/1e6;
 const bySite=new Map(),bySource={game:0,engine:0,other:0};
 for(const allocation of allocations){const key=JSON.stringify({function:allocation.function,url:allocation.url,line:allocation.line});bySite.set(key,(bySite.get(key)||0)+allocation.bytes);bySource[allocation.url.includes('/assets/main/')?'game':allocation.url.includes('/cocos-js/')?'engine':'other']+=allocation.bytes;}
 const summary={name,durationSeconds,allocatedBytes,allocationMBPerSecond:allocatedBytes/durationSeconds/1e6,bySource,sites:[...bySite].sort((a,b)=>b[1]-a[1]).map(([key,bytes])=>({...JSON.parse(key),bytes})),cpuTop,heapTop:allocations.sort((a,b)=>b.bytes-a.bytes).slice(0,35),gcNames,gcEvents:gcEvents.map(e=>({name:e.name,durationMs:e.dur/1000,ts:e.ts,tid:e.tid}))};
 fs.writeFileSync(out+'/'+name+'-summary.json',JSON.stringify(summary,null,2));
 console.log(JSON.stringify({name,durationSeconds,allocationMBPerSecond:round(summary.allocationMBPerSecond),gcEvents:summary.gcEvents.slice(0,10),cpuTop:cpuTop.slice(0,12),heapTop:summary.heapTop.slice(0,8)},null,2));
}
