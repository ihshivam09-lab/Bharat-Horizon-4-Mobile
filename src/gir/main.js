import {profiles,pixelBudget} from './fidelity.js'
import {showPlates} from './plates.js'
import {warmDevice,loaderProgress} from './warmup.js'
import {Journey} from './journey.js'
import {FramePacer,frameRates} from './pacing.js'
import {nextScale,resolutionPlan,WorkTimer} from './driving-resolution.js'
import {stillSamples} from './lens.js'
import {impactRate,captureImpact,wreckDuration} from './incident.js'
import {designFor,normalizedPaint} from './livery.js'
import {SectorBook} from './sectors.js'
import {Trial} from './trial.js'
import {climate} from './climate.js'
import {Renderer} from './renderer.js'
import {Drive,TICK} from './drive.js'
import {lineup,colours,paint} from './motor.js'
import {clamp,tunnelShade,sections} from './route.js'
import {Input} from './input.js'
import {HUD} from './hud.js'
import {Menu} from './menu.js'
import {Duo} from './duo.js'
import {AudioDirector,tracks} from './audio.js'
import {addCoins,formatTimeMs,getProgress,recordBestScore,recordBestTime} from '../gameModes.ts'
import {CARS,isCarUnlocked} from '../cars.ts'
import {recordTaskDistance,recordTaskDriftScore,recordTaskEventComplete,recordTaskNearMiss,recordTaskTopSpeed} from '../tasks.ts'
import {musicPlayer} from '../musicPlayer.ts'

const params=new URLSearchParams(location.search)
const staging=params.get('test')==='1'
const canvas=document.getElementById('world')
const loader=document.getElementById('load')
const saveKey='bharat-horizon-gir-1'
function parseCarParam(raw){
  if(raw===null||raw==='')return CARS.r34.girIndex
  const map={corsa:0,falco:1,strale:2,r34:3,mclaren:4,bugatti:5}
  if(raw in map){
    return isCarUnlocked(raw)?map[raw]:CARS.r34.girIndex
  }
  const n=Number(raw)
  if(Number.isInteger(n)&&n>=0&&n<lineup.length){
    const found=Object.values(CARS).find(c=>c.girIndex===n)
    if(found&&isCarUnlocked(found.id))return n
  }
  return CARS.r34.girIndex
}
function settings(){
  const rawCar=params.get('car')
  const hasCarParam=rawCar!==null&&rawCar!==''
  const mobile=matchMedia('(pointer:coarse)').matches||innerWidth<=900
  const p={
    sky:0,weather:0,layout:0,difficulty:0,camera:0,car:parseCarParam(rawCar),assist:0,gearbox:0,quality:mobile?1:0,dynamic:true,frameLimit:mobile?1:0,traffic:true,hands:true,imperial:false,vibration:false,cinematic:!matchMedia('(prefers-reduced-motion: reduce)').matches,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,
    steering:0,reach:1,controlSize:1,contrast:1,leftPedals:false,
    muted:false,track:0,rival:0,sfx:.8,music:.38,fps:false,best:0,paints:lineup.map(c=>c.tint),designs:lineup.map(()=>designFor())
  }
  if(staging)return p
  let data
  try{data=JSON.parse(localStorage.getItem(saveKey))}catch{}
  if(!data)return p
  const caps={steering:1,reach:2,controlSize:2,contrast:2,layout:1,difficulty:1,sky:2,weather:3,car:lineup.length-1,assist:1,gearbox:1,camera:4,quality:profiles.length-1,frameLimit:2,rival:2,track:tracks.length-1}
  for(const key in p){
    const value=data[key]
    if(typeof value==='boolean'&&typeof p[key]==='boolean')p[key]=value
    if(typeof p[key]==='number'&&Number.isFinite(value)){
      if(key==='car'&&hasCarParam)continue
      if(key in caps)p[key]=clamp(Math.round(value),0,caps[key])
      else p[key]=clamp(value,0,key==='best'?1e6:1)
    }
  }
  p.paints=p.paints.map((col,i)=>normalizedPaint(colours,col,data.paints?.[i]))
  p.designs=lineup.map((_,i)=>designFor(data.designs?.[i]))
  return p
}
function fatal(e){
  console.error(e)
  loader.hidden=false;loader.className='error'
  loader.dataset.error=e?.stack||String(e)
  document.getElementById('loadMessage').textContent=/webgl|context/i.test(e?.message)?
    'WebGL 2 is unavailable. Enable graphics acceleration in your browser and refresh this page.':
    'The game could not load. '+(e?.message||'Please check the game files and refresh.')
}
export class Strada {
  constructor(){
    this.prefs=settings()
    this.pacer=new FramePacer()
    this.hud=new HUD(name=>this.action(name))
    this.state=new Drive((type,data)=>this.event(type,data))
    this.trial=new Trial()
    this.sectors=new SectorBook(staging)
    this.journey=new Journey(staging)
    this.audio=new AudioDirector(this.prefs)
    void musicPlayer.init().then(()=>{
      if(musicPlayer.getState().hasCustom){
        this.prefs.music=0
      }
    })
    window.addEventListener('pointerdown',()=>{
      if(musicPlayer.getState().hasCustom){
        this.prefs.music=0
        musicPlayer.startGameplayMusic()
      }
    },{once:true})
    this.audio.onTrack=id=>{
      this.save()
      if(!this.menu.page)this.hud.toast('Now playing   /   '+tracks[id],3)
    }
    this.input=new Input(this)
    this.menu=new Menu(this)
    this.duo=new Duo(this,staging)
    this.hideHud=false
    this.record=false
    this.fps=0
    this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
    this.still=true;this.samples=0;this.saving=false
    this.step=0
    this.last=0;this.lastDraw=0;this.autoScale=.88;this.cooldown=0
    this.resetStats()
    this.frame=this.frame.bind(this)
    this.gameMode=(['freeroam','checkpoint','drift','dodge','timetrial'].includes(params.get('mode'))?params.get('mode'):'freeroam')
    this.initGameMode()
    document.getElementById('summary-replay')?.addEventListener('click',()=>this.restart(0,this.state.mode))
    document.getElementById('summary-menu')?.addEventListener('click',()=>{location.href='/'})
  }
  initGameMode(){
    this.gm={
      countdown:this.gameMode==='freeroam'?0:3.4,
      elapsedMs:0,
      driftLeft:120,
      cpIdx:0,
      trapIdx:0,
      trapBest:0,
      score:0,
      liveDrift:0,
      mult:1,
      streak:0,
      nearMiss:0,
      missedSet:new Set(),
      flash:'',
      flashTimer:0,
      finished:false
    }
    const sum=document.getElementById('mode-summary')
    if(sum)sum.hidden=true
  }
  async prepare(){
    const report=loaderProgress(loader,document.getElementById('loadMessage'),!!window.__stradaFiles)
    report(0,'Opening the route')
    const game=this.game=new Renderer(canvas,v=>report(.54*v,v<.49?'Loading the landscape':'Preparing the road'))
    await Promise.all([game.prepare(this.prefs.quality,()=>{game.force=true;this.invalidate()},this.prefs.car),this.trial.prepare(this.prefs.best,staging)])
    this.hud.chart.attach(game)
    this.workTimer=new WorkTimer(game.r.getContext())
    const sample=Promise.race([
      this.audio.surfaceMaps(game.rig.u,game.r,game.funivia?.run)
        .then(()=>{this.state.sampleWater=game.trails.sample=this.audio.sonic.water})
        .catch(()=>{}),
      new Promise(resolve=>setTimeout(resolve,2500))
    ])
    this.state.select(this.prefs.car)
    this.applyDesign()
    this.applyPrefs()
    this.state.reset()
    this.journey.begin(this.state)
    report(.55,'Preparing the light')
    await Promise.all([sample,warmDevice(game,(v,stage)=>report(.55+.4*v,stage),this.prefs.camera===4)])
    report(.97,'Ready at Gir Forest')
    game.draw(this.state,0,null,true)
    this.samples=1;this.dirty=false
    this.hud.update(this.state,performance.now(),0)
    report(1,'Ready at Gir Forest')
    this.hud.root.hidden=staging&&!params.has('hud')
    if(staging)loader.hidden=true
    else{
      loader.classList.add('done')
      setTimeout(()=>loader.hidden=true,470)
    }
    this.ready=true
    this.duo.ready()
    if(staging||import.meta.env.DEV||params.has('diagnostics')){
      Object.assign(window,{game,state:this.state,app:this,ready:true})
      if(staging)this.installStudio()
    }
    if(!staging)requestAnimationFrame(this.frame)
    const checkpoint=()=>this.state.pair?this.duo.checkpoint():this.journey.checkpoint(this.state,true)
    addEventListener('pagehide',checkpoint)
    addEventListener('resize',()=>{this.plan=null;this.quality();game.resize();this.invalidate()})
    document.addEventListener('fullscreenchange',()=>{
      if(this.menu.page==='settings')this.menu.build()
    })
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)checkpoint()
      if(document.hidden&&this.state.started&&!this.menu.page&&!staging)this.menu.show('pause')
      this.audio.sleep(document.hidden)
      this.last=0
      this.clearInput()
      this.invalidate()
    })
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault()
      this.lost=true
      this.audio.sleep(true)
      if(!this.menu.page)this.menu.show('pause')
      loader.hidden=false;loader.className='error'
      document.getElementById('loadMessage').textContent='Graphics paused. Waiting for the browser to restore WebGL.'
    })
    canvas.addEventListener('webglcontextrestored',()=>{
      game.force=true
      this.workTimer=new WorkTimer(game.r.getContext())
      this.lost=false;this.last=0
      this.audio.sleep(false)
      loader.hidden=true
      this.invalidate()
    })
  }
  installStudio(){
    const g=this.game,s=this.state
    g.scale=1;g.nature.density=1;g.resize()
    window.show=(d=0,style='afternoon',view=0,orb=null,l=1.38)=>{
      s.select(g.car.data.id)
      s.weather=g.rig.weather
      s.reset(d);s.l=l;s.lamps=tunnelShade(d)
      g.rig.style=style;g.camIndex=view
      this.hud.updatePrefs({...this.prefs,camera:view})
      g.force=true
      g.draw(s,0,orb)
      g.draw(s,0,orb)
      for(let i=1;i<Math.min(8,Number(params.get('samples')));i++)g.refine(s,i)
      this.hud.nextMap=0
      if(!this.hud.root.hidden)this.hud.update(s,performance.now(),0)
    }
    window.show()
  }
  save(){
    if(!staging)try{localStorage.setItem(saveKey,JSON.stringify(this.prefs))}catch{}
  }
  invalidate(){this.dirty=true}
  clearInput(){this.pacer.reset();this.input.clear();this.state.request=0;this.step=0;this.last=0;this.resetStats()}
  resetStats(){this.stats={start:0,count:0,steady:0,seconds:0,fast:0,lag:0}}
  restart(distance=0,mode=this.state.mode){
    this.state.difficulty=this.prefs.difficulty
    this.state.reset(distance,mode)
    this.journey.begin(this.state)
    this.trial.start(this.state)
    this.sectors.result=null
    this.record=false
    this.game.crashes.reset()
    this.hud.peer('')
    this.hud.expire(Infinity)
    this.game.trails.reset()
    this.game.leaves.reset()
    this.game.cockpit.repair?.()
    this.game.force=true
    this.hud.nextMap=0
    this.audio.bird=3
    this.menu.close()
    this.applyPrefs()
    this.initGameMode()
  }
  async select(id){
    if(id===this.state.carId||(this.state.competing||this.state.racing)&&this.state.started)return
    await this.game.changeCar(id,this.prefs.paints[id])
    this.state.select(id)
    this.prefs.car=id
    this.applyDesign()
    this.save()
    this.invalidate()
  }
  applyDesign(){
    const id=this.state.carId
    this.game.car.setPaint(this.prefs.paints[id])
    this.state.railPaint=paint(this.prefs.paints[id]).toArray()
    this.game.car.setDesign(this.prefs.designs[id])
  }
  setPaint(){
    this.applyDesign()
    this.save()
    this.invalidate()
  }
  quality(){
    const g=this.game,q=this.prefs.quality
    const rate=frameRates[this.prefs.frameLimit]||60
    if(!this.plan||q!==this.plan.profile||rate!==this.plan.rate){
      g.images?.select(q)
      this.plan=resolutionPlan(profiles[q],g.canvas.clientWidth,g.canvas.clientHeight,devicePixelRatio,rate)
      Object.assign(this.plan,{profile:q,rate})
      this.autoScale=this.plan.initial
      this.cooldown=0
    }
    const {view,scale,mirrorScale,driving}=pixelBudget(q,this.autoScale,this.still,this.prefs.dynamic)
    if(g.view!==view||g.scale!==scale||g.mirrorScale!==mirrorScale||g.adaptive!==driving){
      this.workTimer?.reset()
      g.setFidelity(view,scale,mirrorScale,driving)
    }
  }
  applyPrefs(){
    const p=this.prefs,g=this.game,s=this.state
    const light=s.pair&&this.duo.setup||p
    const style=['journey','afternoon','sunset'][light.sky]
    if(g.rig.style!==style||g.rig.weather!==light.weather)g.force=true
    s.weather=g.rig.weather=light.weather
    climate(s,light.weather,s.d)
    g.rig.style=style
    g.camIndex=p.camera;g.motion=p.motion
    if(s.pair||!p.cinematic||this.reducedMotion.matches)s.incident=null
    g.cockpit.imperial=!!p.imperial
    g.cockpit.hands=p.hands
    this.quality()
    s.assist=p.assist?'sport':'tour'
    s.manual=p.gearbox===1
    if(!s.manual)s.request=0
    if(!s.competing)s.difficulty=p.difficulty
    s.trafficEnabled=p.traffic&&!s.racing&&!s.competing&&!s.pair
    s.updateTraffic(0)
    this.trial.show(s,p.rival)
    this.audio.apply()
    this.hud.updatePrefs(p)
    this.hud.nextMap=0
    this.save()
    this.invalidate()
  }
  async fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{this.hud.toast('Fullscreen is unavailable in this browser')}
    this.invalidate()
  }
  async photo(){
    if(this.saving||this.lost||this.menu.page!=='photo')return
    const {state:s,game:g}=this
    const orbit=this.menu.orbit
    const button=this.menu.root.querySelector('[data-action="download"]')
    const label=button?.innerHTML
    const name=sections[Math.min(5,s.sector)].name
    const pixels=matchMedia('(pointer:coarse)').matches?2073600:3686400
    this.saving=true
    if(button){button.disabled=true;button.textContent='Exposing…'}
    try{
      g.resize(pixels)
      g.draw(s,s.time,{...orbit},true)
      // One GPU submission per refresh keeps large captures responsive.
      for(let i=1;i<stillSamples(orbit,true);i++){
        await new Promise(resolve=>requestAnimationFrame(resolve))
        if(this.lost||this.menu.page!=='photo'||this.menu.orbit!==orbit||g.force)return
        g.refine(s,i)
      }
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if(!blob)throw new Error('Empty image')
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download='Bharat Horizon - '+name+' - '+Date.now()+'.png'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),3000)
    }catch(error){
      console.warn('Photo unavailable',error)
      this.hud.toast('Could not save this photo')
    }finally{
      if(button){button.disabled=false;button.innerHTML=label}
      this.saving=false
      if(!this.lost)g.resize()
      this.invalidate()
    }
  }
  action(name){
    if(!this.ready||this.menu.page)return
    const s=this.state,p=this.prefs
    if(name==='pause'||name==='photo'){
      this.audio.cue('confirm')
      this.menu.show(name)
    }
    if(name==='sound'){
      p.muted=!p.muted
      this.applyPrefs()
      this.audio.cue('tap')
    }
    if(name==='hud'){
      this.hideHud=!this.hideHud
      this.hud.root.hidden=this.hideHud
      this.hud.nextMap=0
    }
    if(name==='recover')s.recover()
    if(name==='reset')this.restart(0,s.mode)
    if(name==='upshift'||name==='downshift')s.paddle(name==='upshift'?1:-1)
    if(name==='pilot'){
      if(s.competing)this.hud.toast('Cruise is off during races')
      else if(s.racing)this.hud.toast('Cruise is off during time trials')
      else s.toggleCruise()
    }
    if(name==='camera'){
      if(s.wrecked&&s.incident){s.incident=null;this.invalidate();return}
      p.camera=(p.camera+1)%5
      this.applyPrefs()
    }
    if(name==='next'){
      p.muted=false
      if(!p.music)p.music=.38
      this.audio.switchTrack((p.track+1)%tracks.length)
      this.applyPrefs()
    }
    if(name==='full')this.fullscreen()
    this.invalidate()
  }
  event(type,data){
    const {state:s,hud,game:g}=this
    this.audio.cue(type,data)
    if(type==='blowout')this.input.feedback.blowout()
    if(type==='impact'){
      hud.expire(Infinity)
      if(data.critical)s.incident=captureImpact(s,data,!s.pair&&this.prefs.cinematic&&!this.reducedMotion.matches)
      this.input.feedback.impact(data)
      g.crashes.impact(data)
      g.cockpit.impact?.(data)
      if(data.penalty>0)hud.toast('Impact   +'+data.penalty+' s',1.45)
    }
    if(type==='recover'){
      this.input.feedback.stop()
      g.crashes.reset(s)
      g.trails.reset()
      g.leaves.reset()
      g.cockpit.repair?.()
      g.force=true
      hud.toast(data?.penalty?'Car repaired   +'+data.penalty+' s':'Car repaired',1.55)
    }
    if(type==='shiftLimit')hud.toast('Too fast for that gear',1.18)
    if(type==='pilot')this.audio.cue(data?'confirm':'back')
    if(type==='split')hud.toast(this.sectors.notice(s,this.trial,this.prefs.rival),3)
    if(type==='finish'){
      if(s.pair){this.menu.show('duoFinish');return}
      if(s.racing&&s.valid&&(!this.prefs.best||s.timing<this.prefs.best)){
        this.record=true;this.prefs.best=s.timing;this.save()
      }
      this.journey.finish(s)
      this.sectors.finish(s,this.trial,this.prefs.rival)
      this.trial.finish(s,this.record,!staging)
      this.menu.show('finish')
    }
  }
  measure(now,dt){
    const f=this.stats
    const target=frameRates[this.prefs.frameLimit]||60
    if(!f.start){f.start=now;return}
    f.count++
    // Include every interval in displayed FPS. Use only normal frame
    // intervals to decide whether fewer shaded pixels would actually help.
    if(dt>0&&dt<.157){
      f.steady++;f.seconds+=dt
      if(dt*target>1.32)f.lag++
      if(dt*target<1.08)f.fast++
    }
    const elapsed=now-f.start
    if(elapsed<1160)return
    this.fps=1000*f.count/elapsed
    if(this.prefs.dynamic&&now>this.cooldown&&f.seconds>.59){
      const next=nextScale(this.autoScale,this.plan,f,target,this.workTimer.cost())
      if(next!==this.autoScale){
        this.cooldown=now+(next>this.autoScale?3390:1060)
        this.autoScale=next
        this.quality()
      }
    }
    this.resetStats()
  }
  tickGameMode(dt){
    const gm=this.gm,s=this.state,mode=this.gameMode
    const hudEl=document.getElementById('mode-hud')
    const badgeEl=document.getElementById('mode-hud-badge')
    const primEl=document.getElementById('mode-hud-primary')
    const secEl=document.getElementById('mode-hud-secondary')
    const flashEl=document.getElementById('mode-hud-flash')
    const cdEl=document.getElementById('mode-countdown')
    const sumEl=document.getElementById('mode-summary')
    if(!hudEl)return
    if(this.menu.page||this.hideHud){hudEl.hidden=true;if(cdEl)cdEl.hidden=true;return}
    hudEl.hidden=false
    if(gm.flashTimer>0){gm.flashTimer=Math.max(0,gm.flashTimer-dt);if(gm.flashTimer===0)gm.flash=''}
    if(gm.countdown>0&&!gm.finished){
      gm.countdown=Math.max(0,gm.countdown-dt)
      if(cdEl){
        cdEl.hidden=false
        cdEl.textContent=gm.countdown>2.4?'3':gm.countdown>1.4?'2':gm.countdown>0.4?'1':'GO!'
      }
    }else if(cdEl)cdEl.hidden=true
    if(!gm.finished&&gm.countdown<=0){
      const stepMeters=Math.abs(s.vel)*dt
      const kmh=Math.abs(s.vel)*3.6
      recordTaskDistance(stepMeters)
      recordTaskTopSpeed(kmh)
      if(mode==='freeroam'){
        gm.freeRoamDist=(gm.freeRoamDist||0)+stepMeters
        if(gm.freeRoamDist>=1000){
          gm.freeRoamDist-=1000
          addCoins(15)
          gm.flash='+15 COINS · 1 KM EXPLORED'
          gm.flashTimer=1.8
        }
      }else{
      gm.elapsedMs+=dt*1000
      if(mode==='checkpoint'){
        const target=(gm.cpIdx+1)*350
        if(s.d>=target){
          gm.cpIdx++
          if(gm.cpIdx>=10){
            gm.finished=true
            const isBest=recordBestTime('gir-checkpoint',gm.elapsedMs)
            const coins=Math.max(60,Math.min(140,Math.round(170-gm.elapsedMs/1200)))
            addCoins(coins)
            recordTaskEventComplete()
            this.showModeSummary('CHECKPOINT SPRINT COMPLETE!','10/10 Gates Cleared in Gir Forest','Completion Time',formatTimeMs(gm.elapsedMs),coins,isBest)
          }else{gm.flash=`CHECKPOINT ${gm.cpIdx}/10`;gm.flashTimer=1.8}
        }
      }else if(mode==='drift'){
        gm.driftLeft=Math.max(0,gm.driftLeft-dt)
        const slip=Math.abs(s.lat)
        if(s.wrecked||s.hitTimer>0){
          if(gm.liveDrift>0){gm.flash='CRASH! DRIFT LOST';gm.flashTimer=1.8}
          gm.liveDrift=0;gm.streak=0;gm.mult=1
        }else if(slip>2.2&&kmh>25){
          gm.streak+=dt
          gm.mult=gm.streak>6?5:gm.streak>3.5?3:gm.streak>1.5?2:1
          gm.liveDrift+=(slip*18+kmh*0.65)*dt
        }else if(gm.liveDrift>0){
          const banked=Math.round(gm.liveDrift*gm.mult)
          gm.score+=banked
          recordTaskDriftScore(banked)
          gm.flash=`+${banked} PTS (${gm.mult}×)`;gm.flashTimer=1.8
          gm.liveDrift=0;gm.streak=0;gm.mult=1
        }
        if(gm.driftLeft<=0){
          gm.finished=true
          const tail=Math.round(gm.liveDrift*gm.mult)
          if(tail>0){gm.score+=tail;recordTaskDriftScore(tail)}
          const isBest=recordBestScore('gir-drift',gm.score)
          const coins=Math.max(45,Math.min(150,Math.round(gm.score/150)))
          addCoins(coins)
          recordTaskEventComplete()
          this.showModeSummary(gm.score>=15000?'DRIFT TARGET CLEARED!':'DRIFT CHALLENGE OVER','Target: 15,000 PTS','Final Drift Score',`${gm.score.toLocaleString('en-US')} PTS`,coins,isBest)
        }
      }else if(mode==='dodge'){
        gm.score+=Math.round(kmh*dt*1.5)
        if(s.wrecked||s.damage>0.28){
          gm.finished=true
          const isBest=recordBestScore('gir-dodge',gm.score)
          const coins=Math.max(30,Math.min(130,Math.round(gm.score/120)))
          addCoins(coins)
          recordTaskEventComplete()
          this.showModeSummary('TRAFFIC COLLISION!',`Near Misses: ${gm.nearMiss} · Time: ${formatTimeMs(gm.elapsedMs)}`,'High Score',`${gm.score.toLocaleString('en-US')} PTS`,coins,isBest)
        }else if(s.nearby){
          for(const t of s.nearby){
            if(!gm.missedSet.has(t)&&Math.abs(t.d-s.d)<4.5&&Math.abs(t.l-s.l)<3.4&&kmh>65){
              gm.missedSet.add(t);gm.nearMiss++;gm.score+=250
              recordTaskNearMiss(1)
              gm.flash='NEAR MISS! +250';gm.flashTimer=1.6
            }
          }
        }
      }else if(mode==='timetrial'){
        const traps=[600,1400,2200,3000]
        if(gm.trapIdx<traps.length&&s.d>=traps[gm.trapIdx]){
          const spd=Math.round(kmh)
          gm.trapBest=Math.max(gm.trapBest,spd)
          gm.flash=`SPEED TRAP ${gm.trapIdx+1}: ${spd} KM/H`;gm.flashTimer=2.0
          gm.trapIdx++
        }
        if(s.d>=3600){
          gm.finished=true
          const won=gm.elapsedMs<=95000
          const isBest=recordBestTime('gir-timetrial',gm.elapsedMs)
          const coins=won?130:55
          addCoins(coins)
          recordTaskEventComplete()
          this.showModeSummary(won?'TIME TRIAL TARGET BEATEN!':'FINISH REACHED!',`Top Speed Trap: ${gm.trapBest} KM/H · Target: 01:35.0`,'Finish Time',formatTimeMs(gm.elapsedMs),coins,isBest)
        }
      }
      }
    }
    if(badgeEl)badgeEl.textContent=mode==='checkpoint'?'CHECKPOINT SPRINT':mode==='drift'?'DRIFT CHALLENGE':mode==='dodge'?'TRAFFIC DODGE':mode==='timetrial'?'TIME TRIAL':'FREE ROAM'
    if(primEl)primEl.textContent=mode==='checkpoint'?`Gate ${Math.min(gm.cpIdx+1,10)}/10`:mode==='drift'?`${gm.score.toLocaleString('en-US')} PTS`:mode==='dodge'?`${gm.score.toLocaleString('en-US')} PTS`:mode==='timetrial'?formatTimeMs(gm.elapsedMs):'OPEN EXPLORE'
    if(secEl)secEl.textContent=mode==='checkpoint'?formatTimeMs(gm.elapsedMs):mode==='drift'?(gm.liveDrift>0?`+${Math.round(gm.liveDrift)} × ${gm.mult} · ${Math.ceil(gm.driftLeft)}s`:`${Math.ceil(gm.driftLeft)}s left`):mode==='dodge'?`Near Miss: ${gm.nearMiss}`:mode==='timetrial'?`Trap ${Math.min(gm.trapIdx+1,4)}/4 · Peak ${gm.trapBest} KM/H`:`Coins: ${getProgress().coins}`
    if(flashEl){flashEl.hidden=!gm.flash;if(gm.flash)flashEl.textContent=gm.flash}
    if(sumEl&&!gm.finished)sumEl.hidden=true
  }
  showModeSummary(title,sub,label,val,coins,isRecord){
    const sumEl=document.getElementById('mode-summary')
    if(!sumEl)return
    document.getElementById('summary-title').textContent=isRecord?`${title} (NEW RECORD!)`:title
    document.getElementById('summary-sub').textContent=sub
    document.getElementById('summary-stat-label').textContent=label
    document.getElementById('summary-stat-val').textContent=val
    document.getElementById('summary-coins').textContent=`+${coins} COINS`
    sumEl.hidden=false
  }
  frame(now){
    requestAnimationFrame(this.frame)
    if(document.hidden||this.lost||this.saving)return
    const s=this.state,g=this.game
    const seconds=this.last?(now-this.last)*.001:0
    this.last=now
    this.tickGameMode(seconds)
    const input=this.gm.countdown>0.4||this.gm.finished?{throttle:0,brake:0,turn:0,hand:0}:this.input.read()
    if(s.pair)this.duo.tickGate()
    if(g.look.update(input,seconds,!!this.menu.page,this.reducedMotion.matches))this.invalidate()
    const parked=!s.pair&&!s.time&&!s.started&&!s.autopilot&&s.rain<.01&&
      !input.brake&&!input.hand&&!input.throttle&&!input.turn
    const still=!!this.menu.page||parked||this.duo.locked
    if(this.still!==still){
      this.still=still
      this.dirty=true
      this.fps=0
      this.resetStats()
      this.quality()
    }
    if(!still){
      this.step+=clamp(seconds,0,.1)
      while(this.step>=TICK&&!s.finished){
        const budget=TICK/impactRate(s)
        if(this.step<budget)break
        this.step-=budget
        s.tick(input)
        this.input.feedback.sample(s,TICK)
        if(s.racing)this.trial.tick(s)
        if(s.wrecked&&s.wreckTime>wreckDuration)s.recover()
      }
      this.journey.checkpoint(s)
      this.input.feedback.flush(now)
      if(s.racing&&!s.finished)this.trial.show(s,this.prefs.rival)
      const active=!!s.pair||s.wrecked||s.autopilot||Math.abs(s.vel)>.12||s.idle<1.6||(s.racing||s.competing)&&s.started
      if(!active&&!this.dirty&&now-this.lastDraw<65)return
      if(!this.pacer.present(now,frameRates[this.prefs.frameLimit],this.dirty||s.finished))return
      if(active)this.measure(now,(now-this.lastDraw)*.001)
      else{this.fps=0;this.resetStats()}
      this.audio.update(s)
      if(!this.hud.root.hidden){
        if(s.pair&&now>=this.hud.nextMap)this.hud.peer(this.duo.status())
        this.hud.update(s,now,this.fps)
      }
    }else{
      if(!this.menu.page&&this.dirty){
        this.audio.update(s)
        if(!this.hud.root.hidden)this.hud.update(s,now,0)
      }
      this.hud.expire(now)
      if(!this.dirty){
        if(this.samples<stillSamples(this.menu.page==='photo'?this.menu.orbit:null))g.refine(s,this.samples++)
        return
      }
    }
    this.lastDraw=now
    this.dirty=false
    this.samples=1
    const measure=!still&&this.prefs.dynamic&&this.workTimer.begin()
    try{g.draw(s,s.time,this.menu.page?this.menu.orbit:null,still)}
    finally{if(measure)this.workTimer.end()}
  }
}

async function start(){
  if(matchMedia('(pointer:coarse)').matches||innerWidth<=900){
    const lock=()=>{
      document.documentElement.requestFullscreen?.().catch(()=>{})
      screen.orientation?.lock?.('landscape').catch(()=>{})
    }
    addEventListener('pointerdown',lock,{once:true,passive:true})
  }
  const app=new Strada()
  await app.prepare()
}
export function launch(){return start().catch(fatal)}
