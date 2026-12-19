(async () => {
 const cc = await System.import('cc');
 const options = globalThis.perfOptions;
 const get = (node, name) => node.getComponent(cc.js.getClassByName(name));
 const scene = cc.director.getScene();
 const world = scene.getChildByPath('Canvas/World');
 const floor = world.getChildByPath('Arena/Floor');
 const combat = get(floor, 'CombatController');
 const spawner = get(floor, 'EnemySpawnController');
 const match = get(world, 'MatchController');
 const player = combat.player;
 match.model.survivalSeconds = 3600;
 get(player, 'HealthController').setInvulnerable('profile', true);
 let seed = 123456;
 const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
 Math.random = random;
 if(options.paced){cc.game.frameRate=30;cc.game.frameRate=60;}
 if (options.staticAtlas) cc.dynamicAtlasManager.enabled = false;
 if (options.scale) {
   cc.view.setFrameSize(960 * options.scale, 540 * options.scale);
 }
 const fxClass = cc.js.getClassByName('FadeOutEffect');
 const walk = (node, fn) => { fn(node); for (const child of node.children) walk(child, fn); };
 const hideSprites = node => walk(node, n => { const sprite = n.getComponent(cc.Sprite); if (sprite) sprite.enabled = false; });
 if (options.hideFx) {
   const onEnable = fxClass.prototype.onEnable;
   fxClass.prototype.onEnable = function () { onEnable.call(this); hideSprites(this.node); };
   walk(scene, node => {
     if (get(node, 'FadeOutEffect')) hideSprites(node);
     if (['Glow', 'Charge', 'Muzzle', 'Thruster', 'DashShield'].includes(node.name)) hideSprites(node);
   });
 }
 let syntheticShots = 0, syntheticFx = 0;
 const fxPool = get(floor, 'EffectPool');
 const fxPrefab = [...fxPool.pools.keys()].find(p => /EnemyExplosion/.test(p.name)) || [...fxPool.pools.keys()][0];
 const auto = get(player, 'PlayerAutoShoot');
 const prefab = auto.projectilePrefab;
 const projectileConfig = auto.config.projectile;
 const context = { bounds: combat.bounds, halted: false, getTargets: () => spawner.getLivingTargets() };
 if (options.population) {
   // Controlled worst-case misses: enemies occupy the upper half; injected shots cross the lower half.
   // Enemy movement and natural shooting are disabled so all A/B runs have equal collision/render loads.
   spawner.enabled = false;
   for (const node of [...spawner.enemies.children]) {
     const index = spawner.enemyPrefabs.findIndex(p => p.name === node.name);
     spawner.pools[index].recycle(node);
   }
   for (let i = 0; i < options.population; i++) {
     const index = i % spawner.pools.length;
     const pool = spawner.pools[index];
     const node = pool.spawn(spawner.enemies, node => {
       get(node, 'EnemyController').initialize(combat, spawner.prefabConfigs[index], () => pool.recycle(node));
       const columns = Math.ceil(Math.sqrt(options.population * 2));
       const rows = Math.ceil(options.population / columns);
       node.setPosition(-405 + (i % columns) * 810 / Math.max(1, columns - 1), 45 + Math.floor(i / columns) * 160 / Math.max(1, rows - 1), 0);
     });
     get(node, 'HealthController').setInvulnerable('profile', true);
     for (const name of ['ChaseMovement', 'SingleShotAttack', 'ContactDamage']) { const component = get(node, name); if (component) component.enabled = false; }
     if (options.hideFx) walk(node,n=>{if (['Glow','Charge','Muzzle','Thruster'].includes(n.name)) hideSprites(n);});
   }
   spawner.livingTargetsFrame = -1;
   auto.enabled = false;
   get(player, 'PlayerController').enabled = false;
   player.setPosition(0,-180,0);
 }
 const director = cc.director;
 const device = director.root.device;
 const gl = cc.game.canvas.getContext('webgl2');
 const timer = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
 const pending = [];
 const samples = [];
 const gpuMs = [];
 let frame = 0, lastStart = 0, recording = false, currentSample;
 let collisionChecks = 0, projectileSteps = 0, gridRebuilds = 0;
 // Obtain the real model constructor from an actual launch, rather than duplicating its code.
 combat.projectiles.spawn(prefab, projectileConfig, {x:-400,y:-150}, {x:1,y:0}, context);
 const probeProjectile = combat.projectiles.container.children.find(n=>get(n,'ProjectileController'));
 const modelPrototype = Object.getPrototypeOf(get(probeProjectile,'ProjectileController').model);
 const originalStep = modelPrototype.step;
 function squaredEntry(from,to,center,radius){
   const dx=to.x-from.x,dy=to.y-from.y,lengthSquared=dx*dx+dy*dy;
   const projection=lengthSquared>0?((center.x-from.x)*dx+(center.y-from.y)*dy)/lengthSquared:0;
   const t=Math.max(0,Math.min(1,projection));
   const closestX=from.x+t*dx-center.x,closestY=from.y+t*dy-center.y;
   if(closestX*closestX+closestY*closestY>radius*radius)return null;
   const fx=from.x-center.x,fy=from.y-center.y,startOutside=fx*fx+fy*fy-radius*radius;
   if(startOutside<=0||lengthSquared===0)return 0;
   const halfB=fx*dx+fy*dy,discriminant=Math.max(0,halfB*halfB-lengthSquared*startOutside);
   return Math.max(0,Math.min(1,(-halfB-Math.sqrt(discriminant))/lengthSquared));
 }
 // The same flight rules and object creation as ProjectileModel.step; only the closest-distance test changes.
 function squaredStep(deltaSeconds,candidates){
   if(this.finished)return {hitIndex:null,finished:true};
   if(!Number.isFinite(deltaSeconds)||deltaSeconds<0)return {hitIndex:null,finished:false};
   const {x,y}=this.currentPosition;
   if(x<this.bounds.left+this.radius||x>this.bounds.right-this.radius||y<this.bounds.bottom+this.radius||y>this.bounds.top-this.radius){this.finished=true;return {hitIndex:null,finished:true};}
   const horizontalSeconds=this.velocity.x>0?(this.bounds.right-this.radius-x)/this.velocity.x:this.velocity.x<0?(this.bounds.left+this.radius-x)/this.velocity.x:Infinity;
   const verticalSeconds=this.velocity.y>0?(this.bounds.top-this.radius-y)/this.velocity.y:this.velocity.y<0?(this.bounds.bottom+this.radius-y)/this.velocity.y:Infinity;
   const travelSeconds=Math.min(deltaSeconds,this.remainingSeconds,horizontalSeconds,verticalSeconds);
   const next={x:x+this.velocity.x*travelSeconds,y:y+this.velocity.y*travelSeconds};
   let hitIndex=null,hitFraction=Infinity;
   for(let i=0;i<candidates.length;i++){
     const candidate=candidates[i];
     const fraction=squaredEntry(this.currentPosition,next,candidate.position,this.radius+candidate.radius);
     if(fraction!==null&&fraction<hitFraction){hitIndex=i;hitFraction=fraction;}
   }
   if(hitIndex!==null){
     const hitSeconds=travelSeconds*hitFraction;
     this.currentPosition={x:x+this.velocity.x*hitSeconds,y:y+this.velocity.y*hitSeconds};
     this.remainingSeconds-=hitSeconds;this.finished=true;return {hitIndex,finished:true};
   }
   this.currentPosition=next;this.remainingSeconds-=travelSeconds;
   this.finished=this.remainingSeconds<=this.lifetimeToleranceSeconds||horizontalSeconds<=travelSeconds||verticalSeconds<=travelSeconds;
   return {hitIndex:null,finished:this.finished};
 }
 const stepImplementation=options.squaredCollision?squaredStep:originalStep;
 let gridTargets, gridFrame = -1;
 const grid = new Map();
 const scratch = new WeakMap();
 const cellSize = 64;
 function candidatesFor(model, dt, targets) {
   const totalFrames = director.getTotalFrames();
   if (gridTargets !== targets || gridFrame !== totalFrames) {
     grid.clear(); gridTargets = targets; gridFrame = totalFrames; gridRebuilds++;
     for (let i = 0; i < targets.length; i++) {
       const target = targets[i], p = target.position, r = target.radius;
       for(let y=Math.floor((p.y-r)/cellSize);y<=Math.floor((p.y+r)/cellSize);y++)
         for(let x=Math.floor((p.x-r)/cellSize);x<=Math.floor((p.x+r)/cellSize);x++) {
           const key=y*128+x;let cell=grid.get(key);if(!cell)grid.set(key,cell=[]);cell.push(i);
         }
     }
   }
   let work=scratch.get(model);if(!work)scratch.set(model,work={indices:[],targets:[],seen:new Set()});
   work.indices.length=0;work.targets.length=0;work.seen.clear();
   const p=model.currentPosition,v=model.velocity,r=model.radius;
   const nx=p.x+v.x*dt,ny=p.y+v.y*dt;
   for(let y=Math.floor((Math.min(p.y,ny)-r)/cellSize);y<=Math.floor((Math.max(p.y,ny)+r)/cellSize);y++)
     for(let x=Math.floor((Math.min(p.x,nx)-r)/cellSize);x<=Math.floor((Math.max(p.x,nx)+r)/cellSize);x++) {
       const cell=grid.get(y*128+x);if(!cell)continue;
       for(const index of cell)if(!work.seen.has(index)){work.seen.add(index);work.indices.push(index);}
     }
   work.indices.sort((a,b)=>a-b);
   for(const index of work.indices)work.targets.push(targets[index]);
   return work;
 }
 modelPrototype.step = function(dt,targets) {
   projectileSteps++;
   if(options.grid && targets.length>1) {
     const work=candidatesFor(this,dt,targets);collisionChecks+=work.targets.length;
     const result=stepImplementation.call(this,dt,work.targets);
     return result.hitIndex===null?result:{finished:result.finished,hitIndex:work.indices[result.hitIndex]};
   }
   collisionChecks+=targets.length;
   return stepImplementation.call(this,dt,targets);
 };
 let gridValidation = null;
 if(options.grid||options.squaredCollision) {
   const Model=get(probeProjectile,'ProjectileController').model.constructor;
   let mismatches=0;
   for(let trial=0;trial<1000;trial++){
     const position={x:-410+random()*820,y:-200+random()*400};
     const direction={x:random()-.5,y:random()-.5};
     const speed=100+random()*700,lifetime=.05+random()*5,dt=random()*2;
     const a=new Model(position,direction,speed,4,lifetime,combat.bounds);
     const b=new Model(position,direction,speed,4,lifetime,combat.bounds);
     const targets=Array.from({length:1+trial%64},()=>({position:{x:-430+random()*860,y:-220+random()*440},radius:4+random()*24}));
     const expected=originalStep.call(a,dt,targets),actual=b.step(dt,targets);
     if(expected.hitIndex!==actual.hitIndex||expected.finished!==actual.finished||Math.abs(a.position.x-b.position.x)>1e-8||Math.abs(a.position.y-b.position.y)>1e-8)mismatches++;
   }
   gridValidation={trials:1000,mismatches};
   if(mismatches)throw Error('Grid changed collision outcomes in '+mismatches+' trials');
 }
 let shotBudget=0, fxBudget=0;
 let motionTime=0,lastDash=-2,lastDirection=-1,dashes=0;
 const playerController=get(player,'PlayerController');
 const playerDash=get(player,'PlayerDash');
 if(options.motion)player.on(cc.js.getClassByName('PlayerDash').STARTED,()=>dashes++);
 const inject = dt => {
   if(options.motion){
     motionTime+=dt;
     const directions=['right','up','left','down'];
     const index=Math.floor(motionTime/1.5)%directions.length;
     if(index!==lastDirection){for(const direction of directions)playerController.controls.release(direction);playerController.controls.press(directions[index]);lastDirection=index;}
     if(motionTime-lastDash>=1.2){playerDash.controls.press('dash');playerDash.controls.release('dash');lastDash=motionTime;}
   }
   if (!options.population) return;
   shotBudget += options.shotsPerSecond * dt;
   for(let i=0,n=Math.min(100,Math.floor(shotBudget));i<n;i++) {
     shotBudget--;
     const position=options.mixed?{x:-420+random()*840,y:-210+random()*420}:{x:-420,y:-200+random()*140};
     const angle=options.mixed?random()*Math.PI*2:0;
     combat.projectiles.spawn(prefab,projectileConfig,position,{x:Math.cos(angle),y:Math.sin(angle)},context);
     syntheticShots++;
   }
   fxBudget += options.fxPerSecond * dt;
   for(let i=0,n=Math.min(50,Math.floor(fxBudget));i<n;i++) {
     fxBudget--;
     fxPool.spawn(fxPrefab,-400+random()*800,-200+random()*400);
     syntheticFx++;
   }
 };
 const originalTick = director.tick;
 const originalRender = director.root.frameMove;
 director.root.frameMove = function(...args) {
   let query;
   if(recording && timer && frame%4===0 && pending.length<16){query=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,query);}
   const start=performance.now();const result=originalRender.apply(this,args);
   if(currentSample)currentSample.renderCpuMs=performance.now()-start;
   if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);pending.push(query);}
   return result;
 };
 let observedProjectiles=0, observedFx=0;
 director.tick = function(dt) {
   const start=performance.now();
   if(timer && pending.length && !gl.getParameter(timer.GPU_DISJOINT_EXT)) {
     while(pending.length && gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
       const q=pending.shift();gpuMs.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(q);
     }
   }
   currentSample=recording?{intervalMs:lastStart?start-lastStart:0,cpuMs:0,renderCpuMs:0}:null;
   lastStart=start;
   inject(dt);
   const result=originalTick.call(this,dt);
   if(currentSample){
     currentSample.cpuMs=performance.now()-start;
     currentSample.draws=device.numDrawCalls;
     currentSample.triangles=device.numTris;
     currentSample.enemies=spawner.enemies.children.length;
     if(frame%60===0){observedProjectiles=0;observedFx=0;
       for(const node of combat.projectiles.container.children){if(get(node,'ProjectileController'))observedProjectiles++;if(get(node,'FadeOutEffect'))observedFx++;}
       for(const node of floor.children)if(get(node,'FadeOutEffect'))observedFx++;
     }
     currentSample.projectiles=observedProjectiles;
     currentSample.fx=observedFx;
     samples.push(currentSample);
   }
   frame++;
   return result;
 };
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 await wait(options.warmupMs);
 collisionChecks=0;projectileSteps=0;gridRebuilds=0;syntheticShots=0;syntheticFx=0;
 observedProjectiles=0;observedFx=0;
 for(const node of combat.projectiles.container.children){if(get(node,'ProjectileController'))observedProjectiles++;if(get(node,'FadeOutEffect'))observedFx++;}
 for(const node of floor.children)if(get(node,'FadeOutEffect'))observedFx++;
 recording=true;
 const measurementStart=performance.now();
 await wait(options.durationMs);
 const measurementEnd=performance.now();
 recording=false;
 const batches = await new Promise(resolve=>director.once(cc.Director.EVENT_BEFORE_RENDER,()=>{
   const batches=director.root.batcher2D.batches,ids=new Map();
   const id=value=>{if(!ids.has(value))ids.set(value,ids.size);return ids.get(value);};
   resolve(batches.array.slice(0,batches.length).map(batch=>({textureHash:batch.textureHash,samplerHash:batch.samplerHash,textureWidth:batch.texture?.width,textureHeight:batch.texture?.height,passHashes:batch.passes.map(p=>p.hash),vertexBuffers:batch.inputAssembler?.vertexBuffers?.map(id),indexCount:batch.inputAssembler?.indexCount})));
 }));
 const stats = values => {
   const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
   const q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]||0;
   return {mean:sorted.reduce((s,v)=>s+v,0)/Math.max(1,sorted.length),p50:q(.5),p95:q(.95),p99:q(.99),max:q(1)};
 };
 const textures=new Map();
 walk(scene,node=>{const sprite=node.getComponent(cc.Sprite);const texture=sprite?.spriteFrame?.texture;if(texture&&sprite.enabledInHierarchy){let record=textures.get(texture);if(!record)textures.set(texture,record={id:texture._uuid,width:texture.width,height:texture.height,sprites:0});record.sprites++;}});
 globalThis.perfResult={options,frames:samples.length,measurementWallMs:measurementEnd-measurementStart,observedFrameIntervalMs:samples.reduce((s,f)=>s+f.intervalMs,0),paused:cc.game.isPaused(),hidden:document.hidden,bufferKB:cc.macro.BATCHER2D_MEM_INCREMENT,canvas:[cc.game.canvas.width,cc.game.canvas.height],renderer:device.renderer,dynamicAtlas:cc.dynamicAtlasManager.enabled,
   intervalMs:stats(samples.map(s=>s.intervalMs)),cpuMs:stats(samples.map(s=>s.cpuMs)),renderCpuMs:stats(samples.map(s=>s.renderCpuMs)),gpuMs:stats(gpuMs),gpuSamples:gpuMs.length,
   draws:stats(samples.map(s=>s.draws)),triangles:stats(samples.map(s=>s.triangles)),enemies:stats(samples.map(s=>s.enemies)),projectiles:stats(samples.map(s=>s.projectiles)),fx:stats(samples.map(s=>s.fx)),
   over20Ms:samples.filter(s=>s.intervalMs>20).length,over33Ms:samples.filter(s=>s.intervalMs>33.34).length,
   collisionChecks,projectileSteps,gridRebuilds,gridValidation,syntheticShots,syntheticFx,dashes,fxPrefab:fxPrefab.name,
   batches,textureMemoryBytes:device.memoryStatus.textureSize,heap:performance.memory?{used:performance.memory.usedJSHeapSize,total:performance.memory.totalJSHeapSize}:null,textures:[...textures.values()],raw:samples};
 return globalThis.perfResult;
})()
