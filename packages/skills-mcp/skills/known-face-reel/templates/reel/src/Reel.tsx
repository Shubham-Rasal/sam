import { useMemo } from "react";
import { AbsoluteFill, Html5Audio, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Captions } from "./components/Captions.tsx";
import { Film } from "./components/Film.tsx";
import { Transition } from "./components/Transition.tsx";
import { ShotContext } from "./lib/shot.tsx";
import { resolveShots } from "./lib/timeline.ts";
import { SCENES } from "./scenes/index.ts";
import { subjects } from "./subjects/index.ts";

const Grain = ({ until }: { until: number }) => (useCurrentFrame() < until ? <Film /> : null);

export const Reel = ({ subjectId }: { subjectId: string }) => {
  const { fps } = useVideoConfig();
  const entry = subjects.find((s) => s.subject.id === subjectId);
  if (!entry) throw new Error(`Unknown subject "${subjectId}"`);
  const { subject, words } = entry;
  const shots = useMemo(() => resolveShots(subject, words, fps), [subject, words, fps]);
  const logo = shots.find((s) => s.scene === "Logo");
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {shots.map((shot) => {
        const Scene = SCENES[shot.scene];
        if (!Scene) throw new Error(`No scene called "${shot.scene}". Available: ${Object.keys(SCENES).join(", ")}`);
        return (
          <Sequence key={shot.index} from={shot.from} durationInFrames={shot.dur} name={`${shot.scene} · ${shot.cue}`}>
            <ShotContext.Provider value={{ subject, words: words.words, shot }}>
              <Transition><Scene {...(shot.props ?? {})} /></Transition>
              <Captions />
            </ShotContext.Provider>
          </Sequence>
        );
      })}
      <Grain until={logo?.from ?? Infinity} />
      <Html5Audio src={staticFile(`subjects/${subject.id}/audio/mix.wav`)} />
    </AbsoluteFill>
  );
};
