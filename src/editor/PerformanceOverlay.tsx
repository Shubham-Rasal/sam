import React, { useEffect, useRef, useState } from 'react';

interface PerformanceOverlayProps {
  renderCountRef?: React.RefObject<number>;
}

export const PerformanceOverlay: React.FC<PerformanceOverlayProps> = ({
  renderCountRef,
}) => {
  const [fps, setFps] = useState(0);
  const [frameTime, setFrameTime] = useState(0);
  const [renderCount, setRenderCount] = useState(0);
  const frameCountRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  const rafRef = useRef<number>();

  useEffect(() => {
    const measure = () => {
      const now = performance.now();
      const delta = now - lastTimeRef.current;
      frameCountRef.current += 1;

      if (delta >= 1000) {
        setFps(Math.round((frameCountRef.current * 1000) / delta));
        setFrameTime(delta / frameCountRef.current);
        frameCountRef.current = 0;
        lastTimeRef.current = now;
      }
      if (renderCountRef?.current != null) {
        setRenderCount(renderCountRef.current);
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
      <div>FPS: {fps}</div>
      <div>Frame: {frameTime.toFixed(1)}ms</div>
      {renderCountRef && <div>Renders: {renderCount}</div>}
    </div>
  );
};

export function shouldShowPerformanceOverlay(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('perf') === '1') return true;
    return localStorage.getItem('perf') === '1';
  } catch {
    return false;
  }
}
