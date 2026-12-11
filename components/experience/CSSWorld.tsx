'use client';

import { useEffect, useRef, type CSSProperties, type MutableRefObject } from 'react';
import { clampWorldProgress, sampleWorldCamera, worldTransition, type Triple } from './scroll-math';
import css from './CSSWorld.module.css';

type Props = { progressRef: MutableRefObject<number>; active?: boolean; className?: string };
type Pose = { at: Triple; angle: Triple; width: number; height: number };
type Piece = { kind: 'print' | 'gate' | 'rack'; index: number; stock: number };
const papers = [
  ['Richiesta', '#f1f0e9', '#1d1e1b'], ['In arrivo', '#ff6542', '#1d1f1b'],
  ['Agenda', '#d8d9d4', '#1b1d1e'], ['In coda', '#292b29', '#f1eee8'],
  ['Risposta', '#f5f2ea', '#222522'], ['Conferma', '#dedbd2', '#272927'],
  ['Ricevuto', '#242623', '#f1efdf'], ['In uscita', '#ebe9df', '#1d1f1a'],
];
const inks = ['#e9e9df', '#82878a', '#fc663e', '#e4e3db', '#383b39', '#a8a9a2'];
const pieces: Piece[] = [
  ...[0, 2, 4, 6, 9, 12].map((index, stock) => ({ kind: 'gate' as const, index, stock })),
  ...[0, 1, 2, 4, 8, 15, 20, 27, 34].map((index, stock) => ({ kind: 'print' as const, index, stock: [0,1,2,4,3,7,5,6,2][stock] })),
  { kind: 'rack', index: 0, stock: 0 },
];
const opening: Triple[] = [[2.78,.10,.95],[3.60,-.94,.32],[1.50,1.10,-.44],[3.28,1.36,-1.34],[1,-.66,-1.68]];
const units = 100;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function blend(a: Pose, b: Pose, t: number): Pose {
  const vec = (u: Triple, v: Triple): Triple => [mix(u[0],v[0],t),mix(u[1],v[1],t),mix(u[2],v[2],t)];
  return { at: vec(a.at,b.at), angle: vec(a.angle,b.angle), width:mix(a.width,b.width,t), height:mix(a.height,b.height,t) };
}
function archive(x:number,y:number,z:number): Triple {
  return [3.15 + Math.cos(.64)*x + Math.sin(.64)*z, y-.47, -32.1-Math.sin(.64)*x+Math.cos(.64)*z];
}

function paperPose(index: number, p: number): Pose {
  const phase=index*2.400, lane=index%3, n=Math.floor(index/3), side=index%2===0?1:-1;
  const w=index===0?2.85:2.24+.52*Math.cos(phase);
  const loose:Pose={ at:opening[index] || [3.16+1.6*Math.cos(phase),.14+1.66*Math.sin(phase),-.53*index], angle:index===0?[.16,-.42,-.22]:[.55*Math.sin(phase-.4),.92*Math.sin(phase+.54),.53*Math.cos(phase+.24)], width:w,height:w*.588 };
  const tunnel:Pose={ at:[1.32+side*(2.88+.52*Math.cos(phase)),.17+1.42*Math.sin(phase),-.3-index*.82], angle:[.12*Math.cos(phase),side*(-.9+.35*Math.cos(phase)),.11*Math.sin(phase)],width:2.68,height:1.56 };
  const station:Pose={ at:[2.45+(n-5.5)*.49,.19+(lane-1)*1.20+.22*Math.sin(n*.34),-24.85-(n-5.5)*.39-lane*.38], angle:[-.15+(lane-1)*.09,.29+(n-5.5)*.13,-.048*(n-5.5)],width:1.93,height:1.14 };
  const bound:Pose={ at:archive((n-5.5)*.46,.44+(lane===1?.18:0),(lane-1)*.64),angle:[-.18,1.68,-.11],width:1.77,height:1.17 };
  let pose=blend(loose,tunnel,worldTransition(.085+index%5*.011,.40+index%5*.012,p));
  pose=blend(pose,station,worldTransition(.45+lane*.022,.69+lane*.024,p));
  return blend(pose,bound,worldTransition(.70+index%4*.015,.955,p));
}
function gatePose(index: number,p:number): Pose {
  const phase=index*.92;
  const loose:Pose={at:[3.35+.32*Math.sin(phase),.24*Math.cos(phase),-.48-index*2.15],angle:[-.23*Math.cos(phase),-.45+.23*Math.sin(phase),.34*Math.cos(phase-.6)],width:4.72,height:4.44};
  const tunnel:Pose={at:[1.32+.25*Math.sin(phase),.16*Math.sin(phase+.7),1-index*2.21],angle:[.05*Math.cos(phase),.1*Math.sin(phase),.44*Math.sin(index*.61-.85)],width:5.05,height:4.38};
  const station:Pose={at:[2.9+(index-6)*.49,.03,-25.34-(index-6)*.55],angle:[-.10,.51+(index-6)*.14,.085*(index-6)],width:4.25,height:3.54};
  const bound:Pose={at:archive((index-6)*.48,.57,0),angle:[-.11,1.70,-.10],width:2.86,height:1.68};
  let pose=blend(loose,tunnel,worldTransition(.11,.38,p));
  pose=blend(pose,station,worldTransition(.50,.75,p));
  return blend(pose,bound,worldTransition(.71,.95,p));
}
function rackPose(p:number):Pose {
  const a=worldTransition(.60,.83,p);
  return {at:archive(0,-.6-(1-a)*1.85,0),angle:[-Math.PI/2,.64,0],width:6.40,height:Math.max(.001,3.27*a)};
}
function normalize(v:Triple):Triple { const l=Math.hypot(...v);return [v[0]/l,v[1]/l,v[2]/l]; }
function cross(a:Triple,b:Triple):Triple {return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];}
function dot(a:Triple,b:Triple) {return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}

// CSS perspective uses positive Z toward the reader and positive Y downward.
// A single camera matrix projects the same physical path as the WebGL studio.
function viewMatrix(camera:ReturnType<typeof sampleWorldCamera>, focal:number) {
  const { position:eye,target,roll }=camera;
  const back=normalize([eye[0]-target[0],eye[1]-target[1],eye[2]-target[2]]);
  const x=normalize(cross([0,1,0],back));
  const y=cross(back,x);
  const c=Math.cos(roll),s=Math.sin(roll);
  const r=x.map((n,i)=>n*c+y[i]*s) as Triple;
  const u=y.map((n,i)=>n*c-x[i]*s) as Triple;
  return `matrix3d(${[
    r[0],-u[0],back[0],0,-r[1],u[1],-back[1],0,r[2],-u[2],back[2],0,
    -dot(r,eye)*units,dot(u,eye)*units,focal-dot(back,eye)*units,1,
  ].join(',')})`;
}

export default function CSSWorld({progressRef,active=true,className}:Props) {
  const host=useRef<HTMLDivElement>(null), rig=useRef<HTMLDivElement>(null);
  const meshes=useRef<(HTMLDivElement|null)[]>([]);
  const enabled=useRef(active), wake=useRef<(() => void)|null>(null);
  useEffect(()=>{enabled.current=active;wake.current?.();},[active]);
  useEffect(()=>{
    const stage=host.current,camera=rig.current;
    if(!stage || !camera) return;
    let width=0,height=0,raf=0,visible=true,last=NaN,dead=false;
    function draw(){
      if(!stage || !camera || !width || !height) return;
      const p=clampWorldProgress(progressRef.current);
      if(p===last) return;
      last=p;
      const view=sampleWorldCamera(p,width/height);
      const focal=height/(2*Math.tan(view.fov*Math.PI/360));
      stage.style.perspective=`${focal}px`;
      const colors=([16,17,16] as Triple).map((value,i)=>Math.round(mix(value,[241,238,231][i],view.paper)));
      stage.style.backgroundColor=`rgb(${colors.join(',')})`;
      camera.style.transform=viewMatrix(view,focal);
      meshes.current.forEach((element,i)=>{
        if(!element) return;
        const piece=pieces[i];
        const pose=piece.kind==='gate'?gatePose(piece.index,p):piece.kind==='rack'?rackPose(p):paperPose(piece.index,p);
        const [x,y,z]=pose.at, [rx,ry,rz]=pose.angle;
        const w=piece.kind==='print'?320:300, h=piece.kind==='print'?188:300;
        const rotation=piece.kind==='rack'
          ? `rotateY(${ry}rad) rotateX(${-rx}rad)`
          : `rotateX(${-rx}rad) rotateY(${ry}rad) rotateZ(${-rz}rad)`;
        element.style.transform=`translate3d(${x*units}px,${-y*units}px,${z*units}px) ${rotation} scale3d(${pose.width*units/w},${pose.height*units/h},1)`;
        if(piece.kind==='rack') element.style.visibility=p>.60?'visible':'hidden';
      });
      stage.dataset.worldState='ready';
    }
    function tick(){raf=0;if(dead || !enabled.current || !visible || document.hidden) return;draw();raf=requestAnimationFrame(tick);}
    function sync(){if(raf) cancelAnimationFrame(raf);raf=0;if(!dead && enabled.current && visible && !document.hidden) tick();}
    function measure(){if(!stage)return;const box=stage.getBoundingClientRect();width=box.width;height=box.height;last=NaN;sync();}
    const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}):undefined;
    const ro=typeof ResizeObserver==='function'?new ResizeObserver(measure):undefined;
    io?.observe(stage);ro?.observe(stage);wake.current=sync;measure();
    window.addEventListener('resize',measure);document.addEventListener('visibilitychange',sync);
    return ()=>{dead=true;wake.current=null;cancelAnimationFrame(raf);io?.disconnect();ro?.disconnect();window.removeEventListener('resize',measure);document.removeEventListener('visibilitychange',sync);};
  },[progressRef]);
  return <div ref={host} className={`${css.stage} ${className||''}`} data-world-engine="css" data-world-state="idle" aria-hidden="true">
    <div ref={rig} className={css.camera} data-css-camera="">
      {pieces.map((piece,i)=>{
        const [title,paper,ink]=papers[piece.stock];
        return <div key={`${piece.kind}-${piece.index}`} ref={node=>{meshes.current[i]=node;}} className={css[piece.kind]} data-css-piece={piece.kind} data-stock={piece.stock} style={{'--stock':piece.kind==='gate'?inks[piece.stock]:paper,'--ink':ink} as CSSProperties}>
          {piece.kind==='print' && <><i className={css.mark}/><span className={css.caption}>{title}</span></>}
        </div>;
      })}
    </div>
  </div>;
}
