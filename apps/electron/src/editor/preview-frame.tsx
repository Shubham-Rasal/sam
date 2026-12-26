import React from 'react';
import { AbsoluteFill } from 'remotion';
import type { ClipCrop } from './types';

export interface PreviewFrameProps {
  /** Horizontal center of the layer in the composition (0–100). Same as video `Clip.previewX`. */
  previewX?: number;
  /** Vertical center of the layer in the composition (0–100). Same as video `Clip.previewY`. */
  previewY?: number;
  /** Uniform scale around the center (1 = default). */
  previewScale?: number;
  /** Inset crop as % of the layer box (same as video). */
  crop?: ClipCrop;
  /** Clockwise degrees around the center. */
  rotation?: number;
  /** 0–1. */
  opacity?: number;
  children: React.ReactNode;
}

/**
 * Same geometry as video/image clips: center %, uniform scale, crop insets.
 * Used for {@link TextClip} preview/export and matches {@link DraggableVideoOverlay}.
 */
export const PreviewFrame: React.FC<PreviewFrameProps> = ({
  previewX = 50,
  previewY = 50,
  previewScale = 1,
  crop,
  rotation = 0,
  opacity,
  children,
}) => {
  const px = previewX ?? 50;
  const py = previewY ?? 50;
  const sc = previewScale != null && previewScale > 0 ? previewScale : 1;
  const cr = {
    left: crop?.left ?? 0,
    right: crop?.right ?? 0,
    top: crop?.top ?? 0,
    bottom: crop?.bottom ?? 0,
  };
  const hasCrop = cr.left > 0 || cr.right > 0 || cr.top > 0 || cr.bottom > 0;
  const clipPath = hasCrop
    ? `inset(${cr.top}% ${cr.right}% ${cr.bottom}% ${cr.left}%)`
    : undefined;

  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: `${px}%`,
          top: `${py}%`,
          width: '100%',
          height: '100%',
          transform: `translate(-50%, -50%) scale(${sc})${rotation ? ` rotate(${rotation}deg)` : ''}`,
          transformOrigin: 'center center',
          clipPath,
          opacity,
        }}
      >
        <AbsoluteFill>{children}</AbsoluteFill>
      </div>
    </AbsoluteFill>
  );
};
