import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EditorShell } from '../EditorShell';

vi.mock('../useAgentChat', () => ({ useAgentChat: () => ({ running: false }) }));
vi.mock('../../shell/ProjectSidebar', () => ({
  useSidebar: () => ({ open: true }),
  ProjectSidebar: () => null,
}));

it('keeps Back to agent available during loading and preserves the chat draft', () => {
  const onToggleMode = vi.fn();
  const shell = (manual: boolean, loaded: boolean, handEditing = true) => (
    <EditorShell
      title="Video"
      projects={{
        list: [], currentId: null, open: vi.fn(), startNew: vi.fn(), create: vi.fn(),
        openFolder: vi.fn(), rename: vi.fn(), remove: vi.fn(), openSettings: vi.fn(),
      }}
      footage={[]}
      onAddFiles={vi.fn()}
      onUseFile={vi.fn()}
      loaded={loaded}
      hasCut
      canUndo={false}
      canRedo={false}
      onUndo={vi.fn()}
      onRedo={vi.fn()}
      onToggleMode={handEditing ? onToggleMode : undefined}
      manualEditor={manual ? <div>Timeline</div> : null}
      showChat={!manual}
      onExport={vi.fn()}
      exporting={false}
      isPlaying={false}
      onPlayPause={vi.fn()}
      chat={<textarea aria-label="Message" />}
      player={null}
      review={null}
    />
  );
  const { rerender } = render(shell(false, true));
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Trim intro' } });
  fireEvent.click(screen.getByRole('button', { name: 'Edit by hand' }));
  expect(onToggleMode).toHaveBeenCalledTimes(1);
  rerender(shell(true, false));
  expect(screen.queryByRole('textbox')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back to agent' }));
  expect(onToggleMode).toHaveBeenCalledTimes(2);
  rerender(shell(false, false));
  expect(screen.getByRole('textbox')).toHaveValue('Trim intro');
  expect(screen.getByRole('button', { name: 'Edit by hand' })).toBeDisabled();
  rerender(shell(false, true, false));
  expect(screen.queryByRole('button', { name: 'Edit by hand' })).toBeNull();
});
