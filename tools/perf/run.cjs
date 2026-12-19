const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const {CDP}=require('./client.cjs');
const argument=name=>{const index=process.argv.indexOf(name);return index>=0?process.argv[index+1]:undefined;};
// The measured web export and where results go; temp/ is git-ignored and owned by Cocos Creator.
const root=path.resolve(argument('--build')??'build/web-desktop');
const out=path.resolve(argument('--out')??'temp/perf');
const only=argument('--only')?.split(',');
if(!fs.existsSync(path.join(root,'index.html')))throw Error(`No web export at ${root}; build web-desktop or pass --build <dir>.`);
fs.mkdirSync(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let activeBufferKB;
const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost');const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.wasm':'application/wasm','.png':'image/png','.ogg':'audio/ogg','.wav':'audio/wav'})[path.extname(file)]||'application/octet-stream');if(activeBufferKB&&url.pathname==='/src/settings.json'){const settings=JSON.parse(fs.readFileSync(file,'utf8'));settings.engine.macros.BATCHER2D_MEM_INCREMENT=activeBufferKB;return res.end(JSON.stringify(settings));}fs.createReadStream(file).pipe(res);});
let browser,cdp,edge;
async function main(){
 await new Promise(r=>server.listen(8765,'127.0.0.1',r));
 edge=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--remote-debugging-port=9228','--user-data-dir='+path.resolve(out+'/edge-'+Date.now()),'--no-first-run','--no-default-browser-check','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--window-size=1100,800','about:blank'],{windowsHide:true,stdio:'ignore'});
 console.log('Browser launched');
 let version;for(let i=0;i<50;i++){try{version=await(await fetch('http://127.0.0.1:9228/json/version',{signal:AbortSignal.timeout(1000)})).json();break;}catch{await sleep(200);}}
 if(!version)throw Error('Browser CDP unavailable');
 console.log('CDP endpoint ready');
 browser=await CDP.connect(version.webSocketDebuggerUrl);
 const gpu=await browser.send('SystemInfo.getInfo');console.log('GPU identified');
 const targets=await(await fetch('http://127.0.0.1:9228/json')).json();
 cdp=await CDP.connect((targets.find(t=>t.type==='page'&&t.url==='about:blank')||targets.find(t=>t.type==='page')).webSocketDebuggerUrl);
 await cdp.send('Page.enable');await cdp.send('Runtime.enable');await cdp.send('Performance.enable');await cdp.send('Network.enable');await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});
 const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 const report={date:new Date().toISOString(),browser:version.Browser,cpu:os.cpus()[0].model,logicalCpus:os.cpus().length,gpu:gpu.gpu,build:{mainSha256:hash(root+'/assets/main/index.js'),mainModified:fs.statSync(root+'/assets/main/index.js').mtime.toISOString(),settingsSha256:hash(root+'/src/settings.json')},runs:[]};
 if(process.argv.includes('--resume'))report.runs=JSON.parse(fs.readFileSync(out+'/results.json','utf8')).runs;
 fs.writeFileSync(out+'/environment.json',JSON.stringify(report,null,2));
 const quick=process.argv.includes('--quick');
 const diagnostic=process.argv.includes('--diagnostic');
 const base={warmupMs:5000,durationMs:15000,shotsPerSecond:0,fxPerSecond:0};
 const normal={name:'normal-15-cap',warmupMs:15000,durationMs:30000};
 const medium={population:150,shotsPerSecond:200,fxPerSecond:100};
 const heavy={population:500,shotsPerSecond:600,fxPerSecond:300};
 let cases=[normal,{name:'controlled-15',population:15,shotsPerSecond:10,fxPerSecond:5},
   {name:'stress-150',...medium},{name:'stress-150-no-fx',...medium,hideFx:true},{name:'stress-150-grid',...medium,grid:true},{name:'stress-150-static-atlas',...medium,staticAtlas:true},
   {name:'stress-500',...heavy},{name:'stress-500-grid',...heavy,grid:true},{name:'stress-500-no-fx',...heavy,hideFx:true},{name:'stress-500-half-resolution',...heavy,scale:.5},
   {name:'stress-500-no-fx-repeat',...heavy,hideFx:true},{name:'stress-500-grid-repeat',...heavy,grid:true},{name:'stress-500-repeat',...heavy},
   {name:'stress-150-grid-repeat',...medium,grid:true},{name:'stress-150-no-fx-repeat',...medium,hideFx:true},{name:'stress-150-repeat',...medium}];
 if(quick)cases=[{name:'quick',...medium,warmupMs:1000,durationMs:2000}];
 if(diagnostic)cases=[{name:'diagnostic-normal',motion:true,warmupMs:5000,durationMs:15000},{name:'diagnostic-500',...heavy,warmupMs:5000,durationMs:15000}];
 if(process.argv.includes('--paced'))cases=[{name:'normal-motion',motion:true,warmupMs:15000,durationMs:15000},{name:'normal-60hz-motion',motion:true,paced:true,warmupMs:15000,durationMs:15000},{name:'stress-500-60hz',...heavy,paced:true}];
 if(process.argv.includes('--followup'))cases=[{name:'stress-150-mixed',...medium,mixed:true},{name:'stress-150-mixed-grid',...medium,mixed:true,grid:true},{name:'stress-500-large-buffer',...heavy,bufferKB:1152},{name:'stress-500-large-buffer-grid',...heavy,bufferKB:1152,grid:true},{name:'normal-motion',motion:true,warmupMs:15000,durationMs:15000},{name:'normal-60hz-motion',motion:true,paced:true,warmupMs:15000,durationMs:15000}];
 if(process.argv.includes('--startup'))cases=[{name:'clean-startup-1'},{name:'clean-startup-2'}];
 if(process.argv.includes('--math'))cases=[{name:'math-control-500',...heavy,durationMs:8000},{name:'math-squared-500',...heavy,squaredCollision:true,durationMs:8000},{name:'math-squared-500-repeat',...heavy,squaredCollision:true,durationMs:8000},{name:'math-control-500-repeat',...heavy,durationMs:8000}];
 if(process.argv.includes('--math-confirm'))cases=[{name:'math-confirm-control-500',...heavy,durationMs:8000},{name:'math-confirm-squared-500',...heavy,squaredCollision:true,durationMs:8000}];
 if(only){const unknown=only.filter(name=>!cases.some(c=>c.name===name));if(unknown.length)throw Error(`Unknown case(s) for these flags: ${unknown.join(', ')}.`);cases=cases.filter(c=>only.includes(c.name));}
 if(process.argv.includes('--resume'))cases=cases.filter(c=>!report.runs.some(r=>r.options.name===c.name));
 for(const entry of cases){
   const options={...base,...entry};
   activeBufferKB=options.bufferKB;
   await cdp.send('Page.navigate',{url:'http://127.0.0.1:8765/?run='+entry.name});
   await cdp.send('Page.bringToFront');
   // Let the app's own bootstrap import cc first; probing System.import while it is bootstrapping races its import map.
   await sleep(7000);
   if(process.argv.includes('--startup')){
     const errors=cdp.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error');
     fs.writeFileSync(out+'/clean-startup-errors.json',JSON.stringify(errors,null,2));
     console.log(JSON.stringify({name:entry.name,errors:errors.length,state:await cdp.eval(`({url:location.href,hidden:document.hidden,canvas:[document.querySelector('canvas')?.width,document.querySelector('canvas')?.height]})`)}));
     continue;
   }
   let ready=false;
   for(let i=0;i<100;i++){
     await sleep(100);
     ready=await cdp.eval(`(async()=>{if(location.search!==${JSON.stringify('?run='+entry.name)}||typeof System==='undefined')return false;const cc=await System.import('cc');globalThis.perfCC=cc;cc.game.resume();const floor=cc.director?.getScene()?.getChildByPath('Canvas/World/Arena/Floor');return !!floor?.getComponent(cc.js.getClassByName('CombatController'))?.projectiles;})()`).catch(()=>false);
     if(ready)break;
   }
   if(!ready){
     const state=await cdp.eval(`({url:location.href,cc:typeof cc,system:typeof System,scene:globalThis.cc?.director.getScene()?.name,children:globalThis.cc?.director.getScene()?.children.map(n=>n.name),body:document.body.innerText})`);
     fs.writeFileSync(out+'/readiness-failure.json',JSON.stringify({state,events:cdp.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'||e.method==='Network.loadingFailed')},null,2));
     throw Error('Game failed to become ready for '+entry.name+': '+JSON.stringify(state));
   }
   await sleep(600);
   // A trusted browser input unlocks audio; preserve system volume and mute state.
   await cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x:450,y:300,button:'left',clickCount:1});
   await cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:450,y:300,button:'left',clickCount:1});
   await cdp.eval('globalThis.perfOptions='+JSON.stringify(options));
   let diagnosticReady;
   if(diagnostic)diagnosticReady=new Promise((resolve,reject)=>setTimeout(async()=>{
     try{await cdp.send('Profiler.enable');await cdp.send('Profiler.setSamplingInterval',{interval:1000});await cdp.send('Profiler.start');await cdp.send('HeapProfiler.startSampling',{samplingInterval:32768,includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true});await cdp.send('Tracing.start',{categories:'devtools.timeline,v8,disabled-by-default-v8.gc',transferMode:'ReportEvents'});resolve();}catch(error){reject(error);}
   },options.warmupMs+2000));
   console.log('Starting '+entry.name);
   const result=await cdp.eval(fs.readFileSync(path.join(__dirname,'scenario.js'),'utf8'));
   if(diagnostic){
     await diagnosticReady;
     const profile=await cdp.send('Profiler.stop');const heap=await cdp.send('HeapProfiler.stopSampling');
     await cdp.send('Tracing.end');for(let i=0;i<50&&!cdp.events.some(e=>e.method==='Tracing.tracingComplete');i++)await sleep(100);
     fs.writeFileSync(`${out}/${entry.name}.cpuprofile`,JSON.stringify(profile.profile));
     fs.writeFileSync(`${out}/${entry.name}.heapprofile`,JSON.stringify(heap.profile));
     fs.writeFileSync(`${out}/${entry.name}.trace.json`,JSON.stringify(cdp.events.filter(e=>e.method==='Tracing.dataCollected').flatMap(e=>e.params.value)));
     cdp.events=cdp.events.filter(e=>!e.method.startsWith('Tracing.'));
   }
   fs.writeFileSync(`${out}/${entry.name}.json`,JSON.stringify(result,null,2));
   const {raw,...summary}=result;report.runs.push(summary);
   fs.writeFileSync(diagnostic?out+'/diagnostic-results.json':process.argv.includes('--math-confirm')?out+'/math-confirm-results.json':process.argv.includes('--math')?out+'/math-results.json':process.argv.includes('--followup')?out+'/followup-results.json':process.argv.includes('--paced')?out+'/paced-results.json':quick?out+'/quick-results.json':out+'/results.json',JSON.stringify(report,null,2));
   console.log(JSON.stringify({name:entry.name,frames:result.frames,cpuP95:result.cpuMs.p95,renderP95:result.renderCpuMs.p95,gpuP95:result.gpuMs.p95,draws:result.draws.mean,enemies:result.enemies.mean,bullets:result.projectiles.mean,fx:result.fx.mean,intervalP99:result.intervalMs.p99,over33:result.over33Ms,checks:result.collisionChecks,canvas:result.canvas}));
   if(['normal-15-cap','stress-150','stress-500'].includes(entry.name)){
     const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(`${out}/${entry.name}.png`,Buffer.from(shot.data,'base64'));
   }
 }
 const errors=cdp.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'&&e.params.type==='error');
 fs.writeFileSync(out+'/browser-events.json',JSON.stringify(errors,null,2));
 fs.writeFileSync(`${out}/browser-events-${diagnostic?'diagnostic':process.argv.includes('--followup')?'followup':'main'}.json`,JSON.stringify(errors,null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;if(cdp)fs.writeFileSync(out+'/failure-events.json',JSON.stringify(cdp.events.filter(e=>e.method==='Runtime.exceptionThrown'||e.method==='Runtime.consoleAPICalled'||e.method==='Network.loadingFailed'),null,2));}).finally(async()=>{if(browser){await browser.send('Browser.close').catch(()=>{});browser.ws.close();}cdp?.ws.close();server.close();});
