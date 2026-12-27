import React from 'react';
import type { CSSProperties } from 'react';
import type { TextAlign, TimedWord } from './types';

/** Split block-level caption typography into a flex row + per-word active/inactive spans. */
function splitCaptionStyleForKaraokeWords(full: CSSProperties): {
  line: CSSProperties;
  wordActive: CSSProperties;
  wordInactive: CSSProperties;
} {
  /* eslint-disable @typescript-eslint/no-unused-vars -- block-level props stripped for inline word spans */
  const {
    padding,
    backgroundColor,
    boxShadow,
    border,
    borderBottom,
    backdropFilter,
    WebkitBackgroundClip,
    WebkitTextFillColor,
    backgroundClip,
    backgroundImage,
    ...rest
  } = full;
  /* eslint-enable @typescript-eslint/no-unused-vars */

  const isGradient = Boolean(backgroundImage && WebkitBackgroundClip === 'text');

  const line: CSSProperties = {
    ...rest,
    backgroundColor: 'transparent',
    boxShadow: 'none',
    border: undefined,
    borderBottom: undefined,
    backdropFilter: undefined,
    padding: 0,
    backgroundImage: undefined,
    WebkitBackgroundClip: undefined,
    WebkitTextFillColor: undefined,
    backgroundClip: undefined,
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
    alignItems: 'center',
  };

  const wordActive: CSSProperties = {
    ...full,
    display: 'inline-block',
  };

  const wordInactive: CSSProperties = {
    ...rest,
    display: 'inline-block',
    backgroundColor: 'transparent',
    boxShadow: 'none',
    border: undefined,
    borderBottom: undefined,
    backdropFilter: undefined,
    backgroundImage: undefined,
    WebkitBackgroundClip: undefined,
    WebkitTextFillColor: undefined,
    backgroundClip: undefined,
    padding: '4px 8px',
    borderRadius: 4,
    ...(isGradient
      ? { color: 'rgba(255,255,255,0.5)' }
      : { color: rest.color, opacity: 0.52 }),
  };

  return { line, wordActive, wordInactive };
}

interface WordRowProps {
  words: string[];
  isActive: (index: number) => boolean;
  textStyle: CSSProperties;
  align: TextAlign;
}

const WordRow: React.FC<WordRowProps> = ({ words, isActive, textStyle, align }) => {
  const { line, wordActive, wordInactive } = splitCaptionStyleForKaraokeWords(textStyle);
  line.justifyContent =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';

  return (
    <div style={line}>
      {words.map((word, i) => (
        <span key={i} style={isActive(i) ? wordActive : wordInactive}>
          {word}
        </span>
      ))}
    </div>
  );
};

export interface KaraokeWordRowProps {
  words: TimedWord[];
  textStyle: CSSProperties;
  align: TextAlign;
  /** Timeline time in seconds (same reference as `TimedWord.start` / `end`). */
  absoluteCurrentTime: number;
}

export const KaraokeWordRow: React.FC<KaraokeWordRowProps> = ({
  words,
  textStyle,
  align,
  absoluteCurrentTime,
}) => {
  const activeIndex = words.findIndex(
    (w) => absoluteCurrentTime >= w.start && absoluteCurrentTime < w.end
  );
  return (
    <WordRow
      words={words.map((w) => w.text)}
      isActive={(i) => i === activeIndex}
      textStyle={textStyle}
      align={align}
    />
  );
};

export interface BracketKaraokeWordRowProps {
  words: string[];
  /** Inclusive */
  highlightStart: number;
  /** Exclusive */
  highlightEnd: number;
  textStyle: CSSProperties;
  align: TextAlign;
}

export const BracketKaraokeWordRow: React.FC<BracketKaraokeWordRowProps> = ({
  words,
  highlightStart,
  highlightEnd,
  textStyle,
  align,
}) => (
  <WordRow
    words={words}
    isActive={(i) => i >= highlightStart && i < highlightEnd}
    textStyle={textStyle}
    align={align}
  />
);
