import { Composition, Folder } from "remotion";
import { Reel } from "./Reel.tsx";
import { subjects } from "./subjects/index.ts";

const FPS = 30;
/** One timeline per subject, two frames: the original's 16:9 and a native 9:16 (re-laid-out, not cropped). */
export const Root = () => (
  <>
    {subjects.map(({ subject }) => (
      <Folder key={subject.id} name={subject.id}>
        {([["9x16", 1080, 1920], ["16x9", 1920, 1080]] as const).map(([name, width, height]) => (
          <Composition key={name} id={`${subject.id}-${name}`} component={Reel} width={width} height={height} fps={FPS}
            durationInFrames={Math.round(subject.duration * FPS)} defaultProps={{ subjectId: subject.id }} />
        ))}
      </Folder>
    ))}
  </>
);
