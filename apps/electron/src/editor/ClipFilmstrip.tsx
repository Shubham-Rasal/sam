import React, { useEffect, useRef } from 'react';
import {
  getSourceAspect,
  getThumbnail,
  requestThumbnails,
  subscribeThumbnails,
  thumbnailStep,
} from './thumbnail-cache';

interface ClipFilmstripProps {
  src: string;
  sourceStartSec: number;
  /** Timeline pixels per second of source (already divided by speed). */
  pixelsPerSourceSecond: number;
  widthPx: number;
  heightPx: number;
  /** Part of the clip that is on screen, in px from the clip's left edge. */
  visibleFromPx: number;
  visibleToPx: number;
}

/**
 * Frames along a clip. Tiles sit on a grid of source time, so trimming the head uncovers the same
 * pictures instead of reloading the whole strip.
 */
export const ClipFilmstrip = React.memo(function ClipFilmstrip({
  src,
  sourceStartSec,
  pixelsPerSourceSecond,
  widthPx,
  heightPx,
  visibleFromPx,
  visibleToPx,
}: ClipFilmstripProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const from = Math.max(0, Math.floor(visibleFromPx));
  const width = Math.max(0, Math.ceil(Math.min(widthPx, visibleToPx)) - from);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || pixelsPerSourceSecond <= 0) return;

    const paint = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.ceil(width * dpr);
      canvas.height = Math.ceil(heightPx * dpr);
      ctx.scale(dpr, dpr);
      const tileW = Math.max(12, heightPx * getSourceAspect(src));
      const step = thumbnailStep(tileW / pixelsPerSourceSecond);
      const slotW = step * pixelsPerSourceSecond;
      const toX = (t: number) => (t - sourceStartSec) * pixelsPerSourceSecond - from;
      const first = Math.floor((sourceStartSec + from / pixelsPerSourceSecond) / step);
      const missing: number[] = [];
      for (let k = first; toX(k * step) < width; k++) {
        const time = k * step;
        const x = toX(time);
        const image = getThumbnail(src, time);
        if (!image) {
          missing.push(time);
          continue;
        }
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, 0, slotW, heightPx);
        ctx.clip();
        for (let dx = 0; dx < slotW; dx += tileW) ctx.drawImage(image, x + dx, 0, tileW, heightPx);
        ctx.restore();
      }
      if (missing.length > 0) requestThumbnails(src, missing);
    };

    paint();
    return subscribeThumbnails(paint);
  }, [src, sourceStartSec, pixelsPerSourceSecond, width, heightPx, from]);

  return (
    <canvas
      ref={canvasRef}
      className="editor-timeline-filmstrip"
      style={{ left: from, width, height: heightPx }}
      aria-hidden
    />
  );
});
