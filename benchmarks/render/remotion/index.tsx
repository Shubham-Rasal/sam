/** The same films as a Remotion project: OffthreadVideo for footage, as Remotion's docs advise for renders. */
import React, { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { AbsoluteFill, Audio, Composition, OffthreadVideo, Sequence, continueRender, delayRender, registerRoot, staticFile, useCurrentFrame } from 'remotion';
import { CSS, createScene } from '../scene.js';

const Film: React.FC<{ film: any }> = ({ film }) => {
  const frame = useCurrentFrame();
  const over = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const wraps = useRef<HTMLDivElement[]>([]);
  const draw = useRef<(t: number) => void>();
  const [handle] = useState(() => delayRender('font'));
  useEffect(() => {
    document.fonts.load('800 74px BenchSans').then(() => continueRender(handle));
  }, [handle]);
  useLayoutEffect(() => {
    draw.current ??= createScene(film, { over: over.current, layer: layer.current, wraps: wraps.current });
    draw.current!(frame / film.fps);
  }, [frame, film]);
  const fr = (s: number) => Math.round(s * film.fps);
  return (
    <AbsoluteFill>
      <style>{`@font-face{font-family:BenchSans;src:url(${staticFile('sans.ttf')});font-weight:100 900}*{margin:0}${CSS}`}</style>
      <div className="stage">
        <div ref={layer} style={{ position: 'absolute', inset: 0 }}>
          {film.videos.map((v: any, i: number) => (
            <div className="vw" key={i} ref={(e) => { if (e) wraps.current[i] = e; }}>
              <Sequence from={fr(v.start)} durationInFrames={fr(v.dur)} layout="none">
                <OffthreadVideo src={staticFile(v.src)} startFrom={fr(v.from)} muted />
              </Sequence>
            </div>
          ))}
        </div>
        <div className="over" ref={over} />
      </div>
      {film.audios.map((a: any, i: number) => (
        <Sequence key={i} from={fr(a.start)} durationInFrames={fr(a.dur)}>
          <Audio src={staticFile(a.src)} startFrom={fr(a.from)} volume={a.gain} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

registerRoot(() => (
  <Composition id="main" component={Film as any} defaultProps={{ film: null as any }} durationInFrames={1} fps={30} width={1920} height={1080}
    calculateMetadata={({ props }: any) => ({ durationInFrames: Math.round(props.film.dur * props.film.fps), fps: props.film.fps, width: props.film.width, height: props.film.height })} />
));
