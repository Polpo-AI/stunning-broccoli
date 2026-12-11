'use client';

import { useEffect, useRef, type MutableRefObject } from 'react';
import type { createScrollWorld } from './scroll-world';

type Props = {
  progressRef: MutableRefObject<number>;
  active?: boolean;
  className?: string;
  onReady?: () => void;
  onUnavailable?: () => void;
};

export default function ScrollWorld({ progressRef, active = true, className, onReady, onUnavailable }: Props) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const flags=useRef({active,onReady,onUnavailable}), wake=useRef<(() => void) | null>(null);
  useEffect(()=>{ flags.current={active,onReady,onUnavailable};wake.current?.(); },[active,onReady,onUnavailable]);

  useEffect(()=>{
    const element=host.current, surface=canvas.current;
    if (!element || !surface) return;
    const wrapper=element;
    let world:ReturnType<typeof createScrollWorld> | undefined;
    let dead=false, visible=false, loading=false, failed=false;
    let width=0, height=0, frame=0, last=NaN;
    const enabled=()=>!dead && !failed && flags.current.active && visible && !document.hidden && width>0 && height>0;
    const stop=()=>{if(frame) cancelAnimationFrame(frame);frame=0;};
    const unavailable=()=>{
      stop();failed=true;wrapper.dataset.worldState='unavailable';flags.current.onUnavailable?.();
    };
    const paint=()=>{
      if(!world) return;
      const p=progressRef.current;
      if(p===last) return;
      world.render(p);last=p;
    };
    function tick(){
      frame=0;
      if(!enabled() || !world) return;
      try {paint();} catch {unavailable();return;}
      frame=requestAnimationFrame(tick);
    }
    async function initialize(){
      loading=true;wrapper.dataset.worldState='loading';
      try {
        const engine=await import('./scroll-world');
        if(!enabled() || !surface) return;
        world=engine.createScrollWorld(surface);world.resize(width,height);paint();
        wrapper.dataset.worldState='ready';flags.current.onReady?.();synchronize();
      } catch { if(!dead) unavailable(); }
      finally {loading=false;}
    }
    function synchronize(){
      if(!enabled()) {stop();return;}
      if(!world) {if(!loading) void initialize();return;}
      if(!frame) frame=requestAnimationFrame(tick);
    }
    function measure(){
      const bounds=wrapper.getBoundingClientRect();const w=Math.round(bounds.width),h=Math.round(bounds.height);
      if(w!==width || h!==height) {
        width=w;height=h; last=NaN;
        try { if(w && h && !failed) world?.resize(w,h); } catch {unavailable();}
      }
      synchronize();
    }
    function onLoss(event:Event){event.preventDefault();unavailable();}
    function onRestore(){
      world?.dispose();world=undefined;last=NaN;failed=false;wrapper.dataset.worldState='idle';synchronize();
    }
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;synchronize();}):undefined;
    const resize=typeof ResizeObserver==='function'?new ResizeObserver(measure):undefined;
    const initial=wrapper.getBoundingClientRect();
    visible=observer ? initial.top<window.innerHeight && initial.bottom>0 && initial.left<window.innerWidth && initial.right>0 : true;
    observer?.observe(wrapper);resize?.observe(wrapper);measure();wake.current=synchronize;
    window.addEventListener('resize',measure);
    document.addEventListener('visibilitychange',synchronize);
    surface.addEventListener('webglcontextlost',onLoss);surface.addEventListener('webglcontextrestored',onRestore);
    return ()=>{
      dead=true;stop();wake.current=null;observer?.disconnect();resize?.disconnect();
      window.removeEventListener('resize',measure);document.removeEventListener('visibilitychange',synchronize);
      surface.removeEventListener('webglcontextlost',onLoss);surface.removeEventListener('webglcontextrestored',onRestore);world?.dispose();
    };
  },[progressRef]);
  return <div ref={host} className={className} aria-hidden="true" data-world-state="idle" style={{width:'100%',height:'100%',pointerEvents:'none'}}><canvas ref={canvas} aria-hidden="true" style={{width:'100%',height:'100%',display:'block'}} /></div>;
}
