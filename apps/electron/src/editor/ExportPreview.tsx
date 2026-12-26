import React, { useEffect, useRef, useState } from 'react';
import { formatClock } from '../shared/timed-comments';
import type { AspectRatioId } from './types';

export type ExportConfirmPayload =
  | { kind: 'video'; width: number; height: number }
  | { kind: 'timeline-xml'; width: number; height: number };

interface Choice {
  id: string;
  title: string;
  note: string;
  payload: ExportConfirmPayload;
}

const LONG_SIDE: Record<AspectRatioId, (short: number) => [number, number]> = {
  '16:9': (short) => [Math.round((short * 16) / 9), short],
  '9:16': (short) => [short, Math.round((short * 16) / 9)],
  '1:1': (short) => [short, short],
};

/** Only sizes in the shape of the video: any other would add bars or cut something off. */
function choicesFor(shape: AspectRatioId): Choice[] {
  const video = (short: number, title: string, note: string): Choice => {
    const [width, height] = LONG_SIDE[shape](short);
    return { id: String(short), title, note: `${width} × ${height} · ${note}`, payload: { kind: 'video', width, height } };
  };
  const [width, height] = LONG_SIDE[shape](1080);
  return [
    video(1080, 'Full HD video', 'for posting'),
    video(720, 'Small video', 'quick to make and send'),
    {
      id: 'xml',
      title: 'Timeline for another editor',
      note: 'DaVinci Resolve or Final Cut Pro. Cuts only, without text and color.',
      payload: { kind: 'timeline-xml', width, height },
    },
  ];
}

interface ExportPreviewProps {
  totalDuration: number;
  /** Set when only part of the timeline is marked. */
  range?: { start: number; end: number } | null;
  aspectRatio: AspectRatioId;
  onConfirm: (payload: ExportConfirmPayload) => void;
  onCancel: () => void;
}

export function ExportPreview({ totalDuration, range = null, aspectRatio, onConfirm, onCancel }: ExportPreviewProps) {
  const choices = choicesFor(aspectRatio);
  const [chosen, setChosen] = useState(choices[0]!.id);
  const choice = choices.find((c) => c.id === chosen) ?? choices[0]!;
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus(), []);

  return (
    <div
      className="sam-overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
      onKeyDown={(e) => e.key === 'Escape' && onCancel()}
    >
      <form
        className="sam-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sam-export-title"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm(choice.payload);
        }}
      >
        <h2 id="sam-export-title">Export</h2>
        <p>
          {range
            ? `Only the marked part, ${formatClock(range.start, 0)} to ${formatClock(range.end, 0)}.`
            : `The whole video, ${formatClock(totalDuration, 0)} long.`}
        </p>
        <div className="sam-choices">
          {choices.map((c) => (
            <label key={c.id}>
              <input type="radio" name="export" value={c.id} checked={c.id === choice.id} onChange={() => setChosen(c.id)} />
              <span>
                {c.title}
                <small>{c.note}</small>
              </span>
            </label>
          ))}
        </div>
        <footer>
          <button type="button" className="sam-button" onClick={onCancel}>
            Cancel
          </button>
          <button ref={go} type="submit" className="sam-button is-primary">
            Export
          </button>
        </footer>
      </form>
    </div>
  );
}
