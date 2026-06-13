// AirNormies — shared touchless engine (camera, hand tracking, cursor, dwell)
import { HandLandmarker, FaceLandmarker, FilesetResolver }
  from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const $ = id => document.getElementById(id);
function lp(){ let y=null; return (x,a)=>{ y=(y===null)?x:a*x+(1-a)*y; return y; }; }
class OneEuro{
  constructor(mc=0.35,b=0.08,dc=1){ this.mc=mc;this.b=b;this.dc=dc;this.t=null;this.xp=0;this.xl=lp();this.dl=lp(); }
  al(dt,c){ const t=1/(2*Math.PI*c); return 1/(1+t/dt); }
  reset(){ this.t=null;this.xl=lp();this.dl=lp(); }
  f(x,t){ if(this.t===null){ this.t=t;this.xp=x;return x; }
    const dt=Math.max(1e-3,(t-this.t)/1000); this.t=t;
    const dx=(x-this.xp)/dt, e=this.dl(dx,this.al(dt,this.dc)), c=this.mc+this.b*Math.abs(e), ex=this.xl(x,this.al(dt,c));
    this.xp=x; return ex; }
}

export const Engine = {
  // live hand state, updated every frame and passed to onFrame()
  hand:{ present:false, x:.5, y:.5, sx:0, sy:0, draw:false, erase:false, pose:null, lm:null },
  hands:[],   // up to 2 raw hands {x,y} (mirrored, screen-normalized), left→right
  face:{ present:false, smile:0, open:0, brow:0, pucker:0 },   // facial expression signals (Copy game)

  cfg:{ marginX:0.18, marginTop:0.25, marginBot:0.13, dwellMs:1800 },
  running:false, audio:null,
  onFrame:null, onReady:null, onStop:null,
  els:{},
  _:{ lm:null, fx:new OneEuro(), fy:new OneEuro(), lastVT:-1, lastT:0, pd:false, pe:false, seen:false,
      dEl:null, dMs:0, dFired:false, tuHold:0, tuFired:false, sens:1 },

  // 3 movement-sensitivity presets, cycled live with a thumbs-up gesture
  // margin = inset of the camera FOV that maps to the full screen.
  // bigger margin → smaller active box → less hand travel needed (more sensitive).
  SENS:[ {name:"PRECISE",margin:0.12,mc:0.4,beta:0.10},
         {name:"NORMAL", margin:0.18,mc:0.7,beta:0.22},
         {name:"FAST",   margin:0.24,mc:1.3,beta:0.5} ],
  setSensitivity(i){ i=((i%3)+3)%3; this._.sens=i; const p=this.SENS[i];
    this.cfg.marginX=p.margin; this.cfg.marginTop=Math.min(0.42,p.margin+0.10); this.cfg.marginBot=Math.max(0.05,p.margin-0.04);
    this._.fx=new OneEuro(p.mc,p.beta); this._.fy=new OneEuro(p.mc,p.beta);
    if(this.els.sens) this.els.sens.textContent="SENS "+["●○○","●●○","●●●"][i]+" "+p.name; },
  cycleSensitivity(){ this.setSensitivity(this._.sens+1); },

  start(opts={}){
    this.onFrame=opts.onFrame||null; this.onReady=opts.onReady||null; this.onStop=opts.onStop||null;
    if(opts.dwellMs) this.cfg.dwellMs=opts.dwellMs;
    const e=this.els={ cam:$("cam"), feed:$("feed"), cur:$("aircursor"), status:$("status"),
                       start:$("startOverlay"), btnStart:$("btnStart"), sens:$("sens") };
    this.setSensitivity(this._.sens);
    this._.dc=document.createElement("canvas"); this._.dc.width=480; this._.dc.height=360; this._.dctx=this._.dc.getContext("2d");
    e.feed.width=72; e.feed.height=54; e.fctx=e.feed.getContext("2d",{willReadFrequently:true});
    e.btnStart.addEventListener("click",()=>{ this._unlockAudio(); this._startCam(); });
    // air-only: block real mouse clicks on tiles (dwell uses programmatic click)
    document.addEventListener("click", ev=>{
      const t=ev.target.closest && ev.target.closest(".tile");
      if(t && ev.isTrusted){ ev.stopPropagation(); ev.preventDefault(); }
    }, true);
  },
  setStatus(t){ if(this.els.status) this.els.status.textContent=t; },
  // unlock audio inside the genuine user gesture (the start tap) so games can play later
  _unlockAudio(){ try{ if(!this.audio) this.audio=new (window.AudioContext||window.webkitAudioContext)(); if(this.audio.state==="suspended") this.audio.resume(); }catch(e){} },

  async _startCam(){
    const b=this.els.btnStart;
    try{
      b.textContent="Loading…"; b.disabled=true;
      if(!this._.lm){
        const v=await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm");
        this._.vision=v;
        this._.lm=await HandLandmarker.createFromOptions(v,{
          baseOptions:{ modelAssetPath:"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", delegate:"GPU" },
          runningMode:"VIDEO", numHands:2,
          minHandDetectionConfidence:0.5, minHandPresenceConfidence:0.4, minTrackingConfidence:0.4 });
      }
      const st=await navigator.mediaDevices.getUserMedia({ video:{width:640,height:480}, audio:false });
      this.els.cam.srcObject=st; await this.els.cam.play();
      this.running=true; this.els.start.style.display="none";
      document.querySelectorAll(".tile:not(.soon)").forEach(t=>t.disabled=false);
      this.setStatus("Ready.");
      if(this.onReady) this.onReady();
      this._loop();
    }catch(err){
      b.disabled=false; b.textContent="▶ Tap to start camera";
      this.setStatus("Camera error: "+err.message);
      alert("Camera error: "+err.message+"\nPlease allow camera access. The site must be opened over HTTPS.");
    }
  },

  _loop(){
    if(!this.running) return;
    const e=this.els;
    if(e.cam.readyState>=2) this._feed();
    if(e.cam.readyState>=2 && e.cam.currentTime!==this._.lastVT){
      this._.lastVT=e.cam.currentTime;
      // adaptive brightness/contrast → robust hand tracking in strong or weak light
      const bf=Math.min(2.0,Math.max(0.7, 0.55/(this._.lum||0.5))), dc=this._.dc, d=this._.dctx;
      d.filter=`brightness(${bf.toFixed(2)}) contrast(1.15)`;
      d.drawImage(e.cam,0,0,dc.width,dc.height); d.filter="none";
      this._process(this._.lm.detectForVideo(dc, performance.now()));
      if(this._.faceOn && this._.faceLm) this._face(this._.faceLm.detectForVideo(dc, performance.now()));
    }
    requestAnimationFrame(()=>this._loop());
  },

  _feed(){
    const fctx=this.els.fctx, FW=72, FH=54;
    fctx.save(); fctx.scale(-1,1); fctx.drawImage(this.els.cam,-FW,0,FW,FH); fctx.restore();
    const img=fctx.getImageData(0,0,FW,FH), p=img.data, n=FW*FH, L=new Float32Array(n);
    let mn=1,mx=0,raw=0;
    for(let i=0;i<n;i++){ const o=i*4,l=(0.299*p[o]+0.587*p[o+1]+0.114*p[o+2])/255; L[i]=l; raw+=l; if(l<mn)mn=l; if(l>mx)mx=l; }
    this._.lum = raw/n;   // raw mean luminance → drives adaptive detection brightness
    const r=Math.max(1e-3,mx-mn); let me=0;
    for(let i=0;i<n;i++){ L[i]=(L[i]-mn)/r; me+=L[i]; } me/=n;
    for(let i=0;i<n;i++){ const o=i*4, ink=L[i]<me; p[o]=ink?72:227; p[o+1]=ink?73:229; p[o+2]=ink?75:228; p[o+3]=255; }
    fctx.putImageData(img,0,0);
  },

  _process(res){
    const now=performance.now(), dt=this._.lastT?now-this._.lastT:16; this._.lastT=now;
    const H=this.hand, cur=this.els.cur;
    if(!res.landmarks || !res.landmarks.length){
      H.present=false; H.draw=H.erase=false; H.pose=null; H.lm=null; this.hands=[];
      cur.style.opacity=0; cur.classList.remove("draw","erase");
      this._.pd=this._.pe=false; this._.lastP=null; this._resetDwell();
      if(this._.seen){ this._.fx.reset(); this._.fy.reset(); this._.seen=false; }
      if(this.onFrame) this.onFrame(H,dt);
      return;
    }
    this._.seen=true;
    // stable primary hand: stick to the one nearest last frame (prevents jumping between hands)
    let pIdx=0;
    if(res.landmarks.length>1 && this._.lastP){ let best=1e9; res.landmarks.forEach((L,i)=>{ const d=Math.hypot((1-L[8].x)-this._.lastP.x,L[8].y-this._.lastP.y); if(d<best){ best=d; pIdx=i; } }); }
    const lm=res.landmarks[pIdx]; H.lm=lm;
    const tip=lm[8],mid=lm[12],thumb=lm[4],wrist=lm[0],imcp=lm[5];
    const mx=this.cfg.marginX, mt=this.cfg.marginTop, mb=this.cfg.marginBot;
    const mx0=this._.fx.f(1-tip.x,now), my0=this._.fy.f(tip.y,now);
    H.x=Math.min(1,Math.max(0,(mx0-mx)/(1-2*mx))); H.y=Math.min(1,Math.max(0,(my0-mt)/(1-mt-mb)));
    H.sx=H.x*innerWidth; H.sy=H.y*innerHeight; H.present=true;
    this._.lastP={ x:1-tip.x, y:tip.y };
    cur.style.opacity=1; cur.style.left=H.sx+"px"; cur.style.top=H.sy+"px";

    // Natural pinch: thumb+index = draw · thumb+middle = erase (forgiving + hysteresis)
    const ref=Math.hypot(wrist.x-imcp.x,wrist.y-imcp.y)||1;
    const dI=Math.hypot(tip.x-thumb.x,tip.y-thumb.y)/ref;
    const dM=Math.hypot(mid.x-thumb.x,mid.y-thumb.y)/ref;
    this._.pd=this._.pd ? dI<=0.70 : (dI<0.48 && dI<=dM);
    this._.pe=this._.pe ? dM<=0.70 : (dM<0.48 && dM<dI);
    H.draw=this._.pd; H.erase=this._.pe;
    cur.classList.toggle("draw",H.draw&&!H.erase);
    cur.classList.toggle("erase",H.erase);
    H.pose=this._pose(lm);
    this.hands=res.landmarks.map(L=>{ const rf=Math.hypot(L[0].x-L[5].x,L[0].y-L[5].y)||1;
      return { x:1-L[8].x, y:L[8].y, pose:this._pose(L), _r:Math.hypot(L[8].x-L[4].x,L[8].y-L[4].y)/rf }; }).sort((a,b)=>a.x-b.x);
    const hp=this._.hp||[]; this.hands.forEach((hd,i)=>{ hd.pinch = hp[i] ? hd._r<=0.62 : hd._r<0.42; }); this._.hp=this.hands.map(h=>h.pinch);

    const el=document.elementFromPoint(H.sx,H.sy);
    const tile=(el&&el.closest)?el.closest(".tile"):null;
    if(tile && !tile.disabled) this._dwell(tile,dt); else this._resetDwell();

    if(this.onFrame) this.onFrame(H,dt);
  },

  _pose(lm){
    const wr=lm[0];
    const ext=(tip,pip)=>Math.hypot(lm[tip].x-wr.x,lm[tip].y-wr.y) > Math.hypot(lm[pip].x-wr.x,lm[pip].y-wr.y)*1.05;
    const i=ext(8,6),m=ext(12,10),r=ext(16,14),p=ext(20,18);
    const c=(i?1:0)+(m?1:0)+(r?1:0)+(p?1:0);
    if(c<=1) return "rock";
    if(c>=4) return "paper";
    if(i&&m&&!r&&!p) return "scissors";
    return null;
  },

  async enableFace(){
    if(this._.faceLm){ this._.faceOn=true; return; }
    if(!this._.vision) return;
    try{
      this._.faceLm=await FaceLandmarker.createFromOptions(this._.vision,{
        baseOptions:{ modelAssetPath:"https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate:"GPU" },
        runningMode:"VIDEO", numFaces:1, outputFaceBlendshapes:true });
      this._.faceOn=true;
    }catch(e){ console.warn("FaceLandmarker init failed", e); }
  },
  disableFace(){ this._.faceOn=false; this.face.present=false; },
  _face(res){
    if(!res.faceBlendshapes || !res.faceBlendshapes.length){ this.face.present=false; return; }
    const m={}; for(const cat of res.faceBlendshapes[0].categories) m[cat.categoryName]=cat.score;
    const f=this.face; f.present=true;
    f.smile=((m.mouthSmileLeft||0)+(m.mouthSmileRight||0))/2;
    f.open=m.jawOpen||0;
    f.brow=(m.browInnerUp||0);
    f.pucker=m.mouthPucker||0;
  },

  // ── Dwell (hover-to-activate) ───────────────────────────────────────
  setRing(p){ this.els.cur.style.setProperty("--p",p); },
  resetDwell(){ this._resetDwell(); },
  _resetDwell(){ if(this._.dEl)this._.dEl.classList.remove("hot"); this._.dEl=null;this._.dMs=0;this._.dFired=false;this.setRing(0);this.els.cur.classList.remove("dwelling"); },
  _dwell(el,dt){
    const _=this._;
    if(el!==_.dEl){ if(_.dEl)_.dEl.classList.remove("hot"); _.dEl=el;_.dMs=0;_.dFired=false;el.classList.add("hot"); }
    this.els.cur.classList.add("dwelling");
    if(_.dFired) return;
    _.dMs+=dt; const p=Math.min(1,_.dMs/this.cfg.dwellMs); this.setRing(p);
    if(p>=1){ _.dFired=true; el.classList.add("fire"); setTimeout(()=>el.classList.remove("fire"),180); el.click(); }
  },

  stop(){
    this.running=false;
    const s=this.els.cam.srcObject; if(s)s.getTracks().forEach(t=>t.stop()); this.els.cam.srcObject=null;
    this.els.cur.style.opacity=0; this._resetDwell();
    document.querySelectorAll(".tile").forEach(t=>t.disabled=true);
    this.els.start.style.display="flex"; this.els.btnStart.disabled=false; this.els.btnStart.textContent="▶ Tap to start camera";
    if(this.onStop) this.onStop();
  }
};
