import React from 'react';
import { Composition, registerRoot } from 'remotion';
import { MainComposition, StillsComposition } from '../editor/compositions/MainComposition';
import { createDefaultTracks } from '../editor/spec-utils';
import type { EditSpec } from '../editor/types';
import type { Still } from '../editor/export-stills';

const EMPTY_SPEC: EditSpec = {
  tracks: createDefaultTracks(),
  clips: [],
  captions: [],
  overlays: [],
};

/** Props passed from `renderMedia` / `selectComposition` (includes metadata-only fields). */
export type ExportMainInputProps = {
  spec: EditSpec;
  workspaceFolder?: string | null;
  /** Local HTTP base (main process) so Chromium can load absolute file paths from the http:// bundle origin. */
  mediaBaseUrl?: string | null;
  /** Master gain for timeline audio (1 = 100%). */
  exportAudioGain?: number;
  durationInFrames?: number;
  renderWidth?: number;
  renderHeight?: number;
};

const ExportMain: React.FC<ExportMainInputProps> = (props) => {
  const { spec, workspaceFolder, mediaBaseUrl, exportAudioGain } = props;
  return (
    <MainComposition
      spec={spec}
      workspaceFolder={workspaceFolder ?? null}
      mediaBaseUrl={mediaBaseUrl ?? null}
      exportAudioGain={exportAudioGain ?? 1}
    />
  );
};

type ExportStillsInputProps = ExportMainInputProps & { stills: Still[] };

const ExportStills: React.FC<ExportStillsInputProps> = (props) => (
  <StillsComposition
    spec={props.spec}
    workspaceFolder={props.workspaceFolder ?? null}
    mediaBaseUrl={props.mediaBaseUrl ?? null}
    stills={props.stills}
  />
);

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="main"
      component={ExportMain}
      defaultProps={
        {
          spec: EMPTY_SPEC,
          workspaceFolder: null,
          exportAudioGain: 1,
          durationInFrames: 300,
          renderWidth: 1920,
          renderHeight: 1080,
        } satisfies ExportMainInputProps
      }
      calculateMetadata={async ({ props }) => {
        const p = props as ExportMainInputProps;
        const durationInFrames = Math.max(1, p.durationInFrames ?? 300);
        const width = Math.max(2, p.renderWidth ?? 1920);
        const height = Math.max(2, p.renderHeight ?? 1080);
        return {
          durationInFrames,
          width,
          height,
          fps: 30,
        };
      }}
    />
    <Composition
      id="stills"
      component={ExportStills}
      defaultProps={{ spec: EMPTY_SPEC, workspaceFolder: null, stills: [], renderWidth: 1920, renderHeight: 1080 } as ExportStillsInputProps}
      calculateMetadata={async ({ props }) => ({
        // One page per still, but as long as the timeline: Remotion never shows a moment past the composition's end.
        durationInFrames: Math.max(1, props.stills.length, props.durationInFrames ?? 1),
        width: Math.max(2, props.renderWidth ?? 1920),
        height: Math.max(2, props.renderHeight ?? 1080),
        fps: 30,
      })}
    />
  </>
);

registerRoot(RemotionRoot);
