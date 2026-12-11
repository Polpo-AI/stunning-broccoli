'use client';

import { useEffect, useRef } from 'react';
import type { createStudio } from './scene-studio';

type PolpoSceneProps = { className?: string; paused?: boolean; onReady?: () => void };

export default function PolpoScene({ className, paused = false, onReady }: PolpoSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controls = useRef<(() => void) | null>(null);
  const pausedRef = useRef(paused);
  const readyCallback = useRef(onReady);

  useEffect(() => { readyCallback.current = onReady; }, [onReady]);
  useEffect(() => {
    pausedRef.current = paused;
    controls.current?.();
  }, [paused]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    const wrapper = host, surface = canvas;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let studio: ReturnType<typeof createStudio> | undefined;
    let visible = false, dead = false, failed = false, loading = false;
    let frame = 0, idle = 0, timer = 0, time = 0, previous = 0;
    let width = 0, height = 0, x = 0, y = 0, targetX = 0, targetY = 0;
    const canDraw = () => visible && !document.hidden && width > 0 && height > 0;
    const canAnimate = () => canDraw() && !pausedRef.current && !reduced.matches;

    function stop() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      previous = 0;
    }
    function unavailable() {
      stop();
      failed = true;
      wrapper.dataset.sceneState = 'unavailable';
    }
    function paint() {
      try {
        studio?.draw(time, x, y);
      } catch {
        unavailable();
      }
    }
    function tick(now: number) {
      frame = 0;
      if (!studio || dead || failed || !canAnimate()) return;
      const dt = previous ? Math.min((now - previous) / 1000, .055) : 0;
      time += dt;
      previous = now;
      const mix = 1 - Math.exp(-dt * 4.3);
      x += (targetX - x) * mix;
      y += (targetY - y) * mix;
      paint();
      if (!failed) frame = requestAnimationFrame(tick);
    }
    async function initialize() {
      idle = 0;
      timer = 0;
      if (dead || failed || loading || studio || !canDraw()) return;
      loading = true;
      wrapper.dataset.sceneState = 'loading';
      try {
        const studioModule = await import('./scene-studio');
        if (dead || failed || !canDraw()) return;
        studio = studioModule.createStudio(surface, window.matchMedia('(max-width: 700px), (pointer: coarse)').matches);
        studio.resize(width, height);
        paint();
        if (failed) return;
        wrapper.dataset.sceneState = 'ready';
        readyCallback.current?.();
        synchronize();
      } catch {
        if (!dead) unavailable();
      } finally {
        loading = false;
      }
    }
    function synchronize() {
      if (dead || failed) return;
      if (studio) {
        if (!canAnimate()) stop();
        else if (!frame) frame = requestAnimationFrame(tick);
      } else if (canDraw() && !loading && !idle && !timer) {
        if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(initialize, { timeout: 350 });
        else timer = window.setTimeout(initialize, 0);
      }
    }
    function resize() {
      const rect = wrapper.getBoundingClientRect();
      const w = Math.round(rect.width), h = Math.round(rect.height);
      if (width !== w || height !== h) {
        width = w;
        height = h;
        if (studio && width && height && !failed) {
          studio.resize(width, height);
          if (canDraw()) paint();
        }
      }
      synchronize();
    }
    function onPointer(event: PointerEvent) {
      if (event.pointerType === 'touch' || !canAnimate()) return;
      const bounds = wrapper.getBoundingClientRect();
      targetX = clampPointer((event.clientX - bounds.left) / bounds.width * 2 - 1);
      targetY = clampPointer((event.clientY - bounds.top) / bounds.height * 2 - 1);
    }
    function onLeave() { targetX = 0; targetY = 0; }
    function onLoss(event: Event) { event.preventDefault(); unavailable(); }
    function onRestore() {
      if (dead) return;
      studio?.dispose();
      studio = undefined;
      failed = false;
      wrapper.dataset.sceneState = 'idle';
      synchronize();
    }
    function detectVisibility() {
      const rect = wrapper.getBoundingClientRect();
      const next = rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth;
      if (next && !visible && studio && !failed) paint();
      visible = next;
      synchronize();
    }
    const intersection = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && studio && !failed && canDraw() && !canAnimate()) paint();
      synchronize();
    }) : undefined;
    intersection?.observe(wrapper);
    if (!intersection) window.addEventListener('scroll', detectVisibility, { passive: true });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : undefined;
    observer?.observe(wrapper);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', synchronize);
    reduced.addEventListener('change', synchronize);
    wrapper.addEventListener('pointermove', onPointer, { passive: true });
    wrapper.addEventListener('pointerleave', onLeave);
    surface.addEventListener('webglcontextlost', onLoss);
    surface.addEventListener('webglcontextrestored', onRestore);
    controls.current = synchronize;
    detectVisibility();
    resize();
    return () => {
      dead = true;
      stop();
      if (idle) window.cancelIdleCallback(idle);
      if (timer) window.clearTimeout(timer);
      controls.current = null;
      observer?.disconnect();
      intersection?.disconnect();
      if (!intersection) window.removeEventListener('scroll', detectVisibility);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', synchronize);
      reduced.removeEventListener('change', synchronize);
      wrapper.removeEventListener('pointermove', onPointer);
      wrapper.removeEventListener('pointerleave', onLeave);
      surface.removeEventListener('webglcontextlost', onLoss);
      surface.removeEventListener('webglcontextrestored', onRestore);
      studio?.dispose();
    };
  }, []);

  return (
    <div ref={hostRef} className={className} aria-hidden="true" data-scene-state="idle" style={{ width: '100%', height: '100%', touchAction: 'pan-y' }}>
      <canvas ref={canvasRef} aria-hidden="true" style={{ display: 'block', width: '100%', height: '100%' }} />
    </div>
  );
}

function clampPointer(value: number) { return Math.max(-1, Math.min(1, value)); }
