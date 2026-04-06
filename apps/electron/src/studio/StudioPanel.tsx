import React, { useState } from 'react';
import type { EditSpec } from '../editor/types';
import type { AspectRatioId } from '../editor/types';
import { studioStateToEditSpec } from './studio-timeline-bridge';
import { ReferencesPanel } from './ReferencesPanel';
import { VideoBriefPanel } from './VideoBriefPanel';
import { SceneList } from './SceneList';
import { useStudio } from './studio-store';
import type { StudioVoiceover } from './studio-types';
import './studio.css';

export const StudioPanel: React.FC<{
  spec: EditSpec;
  onApplyToTimeline: (next: EditSpec) => void;
  onAspectRatioChange?: (id: AspectRatioId) => void;
}> = ({ spec, onApplyToTimeline, onAspectRatioChange }) => {
  const { workspaceFolder, state, dispatch } = useStudio();
  const [refsOpen, setRefsOpen] = useState(true);
  const [briefOpen, setBriefOpen] = useState(true);
  const [voScript, setVoScript] = useState('');

  const hasGeneratedScene = state.scenes.some((s) => s.variations.length > 0);

  const runVoiceover = async () => {
    if (!workspaceFolder || !voScript.trim()) return;
    const api = window.electronAPI?.studio as
      | {
          generateStudioVoiceover?: (p: {
            workspaceFolder: string;
            scriptText: string;
            provider: 'gemini' | 'elevenlabs';
          }) => Promise<{ voiceover?: StudioVoiceover }>;
        }
      | undefined;
    if (!api?.generateStudioVoiceover) return;
    const { voiceover } = await api.generateStudioVoiceover({
      workspaceFolder,
      scriptText: voScript.trim(),
      provider: 'gemini',
    });
    if (voiceover) dispatch({ type: 'setVoiceover', voiceover });
  };

  const sendTimeline = () => {
    const next = studioStateToEditSpec(state, spec);
    onApplyToTimeline(next);
    onAspectRatioChange?.(state.brief.aspectRatio);
  };

  return (
    <div className="studio-panel">
      <ReferencesPanel collapsed={!refsOpen} onToggle={() => setRefsOpen((o) => !o)} />
      <VideoBriefPanel collapsed={!briefOpen} onToggle={() => setBriefOpen((o) => !o)} />

      <section className="studio-panel__section">
        <div className="studio-panel__section-header" style={{ cursor: 'default' }}>
          <span>Voiceover (optional)</span>
        </div>
        <div className="studio-panel__section-body">
          <div className="studio-field">
            <label htmlFor="studio-vo">Narration script</label>
            <textarea
              id="studio-vo"
              value={voScript}
              onChange={(e) => setVoScript(e.target.value)}
              rows={3}
            />
          </div>
          <button
            type="button"
            className="editor-storyboard-btn"
            disabled={!workspaceFolder || !voScript.trim()}
            onClick={() => void runVoiceover()}
          >
            Generate voiceover (Gemini TTS)
          </button>
          {state.voiceover?.savedPath ? (
            <p style={{ fontSize: 12, marginTop: 8, opacity: 0.75 }}>
              Ready ({state.voiceover.durationSeconds?.toFixed(1) ?? '?'}s)
            </p>
          ) : null}
        </div>
      </section>

      <SceneList />

      <div className="studio-panel__footer">
        <button
          type="button"
          className="editor-storyboard-btn editor-storyboard-btn-primary"
          disabled={!hasGeneratedScene}
          onClick={sendTimeline}
        >
          Send to timeline
        </button>
      </div>
    </div>
  );
};
