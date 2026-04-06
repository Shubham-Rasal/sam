import React, { useEffect, useRef } from 'react';
import { isPerformanceOverlayEnabled } from '../settings/global-settings';

interface PerformanceOverlayProps {
  renderCountRef?: React.RefObject<number>;
}

export const PerformanceOverlay: React.FC<PerformanceOverlayProps> = ({
  renderCountRef,
}) => {
  const fpsRef = useRef<HTMLDivElement>(null);
  const frameTimeRef = useRef<HTMLDivElement>(null);
  const renderCountRefEl = useRef<HTMLDivElement>(null);
  const frameCountRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  const rafRef = useRef<number>();

  useEffect(() => {
    const measure = () => {
      const now = performance.now();
      const delta = now - lastTimeRef.current;
      frameCountRef.current += 1;

      if (delta >= 1000) {
        const fps = Math.round((frameCountRef.current * 1000) / delta);
        const frameTime = delta / frameCountRef.current;
        if (fpsRef.current) fpsRef.current.textContent = `FPS: ${fps}`;
        if (frameTimeRef.current) frameTimeRef.current.textContent = `Frame: ${frameTime.toFixed(1)}ms`;
        frameCountRef.current = 0;
        lastTimeRef.current = now;
      }
      if (renderCountRef?.current != null && renderCountRefEl.current) {
        renderCountRefEl.current.textContent = `Renders: ${renderCountRef.current}`;
      }

      rafRef.current = requestAnimationFrame(measure);
    };

    rafRef.current = requestAnimationFrame(measure);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [renderCountRef]);

  return (
    <div
      className="performance-overlay"
      style={{
        position: 'fixed',
        bottom: 8,
        right: 8,
        zIndex: 99999,
        padding: '6px 10px',
        background: 'rgba(0,0,0,0.85)',
        color: '#0f0',
        fontFamily: 'monospace',
        fontSize: 11,
        borderRadius: 4,
        pointerEvents: 'none',
      }}
    >
      <div ref={fpsRef}>FPS: 0</div>
      <div ref={frameTimeRef}>Frame: 0ms</div>
      {renderCountRef && <div ref={renderCountRefEl}>Renders: 0</div>}
    </div>
  );
};

export function shouldShowPerformanceOverlay(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('perf') === '1') return true;
  } catch {
    /* ignore */
  }
  return isPerformanceOverlayEnabled();
}
