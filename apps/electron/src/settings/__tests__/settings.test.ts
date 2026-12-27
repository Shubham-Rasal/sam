import { describe, it, expect } from 'vitest';
import { mergeLayoutWithGlobal, normalizeWorkspaceSettingsFile } from '../workspace-merge';
import { CHAT_WIDTH_MAX, DEFAULT_EDITOR_LAYOUT, GLOBAL_SETTINGS_STORAGE_KEY } from '../types';
import { clampPartialEditorLayout, patchGlobalSettings, readGlobalSettings } from '../global-settings';

describe('mergeLayoutWithGlobal', () => {
  it('returns global clone when no override', () => {
    const g = { ...DEFAULT_EDITOR_LAYOUT };
    const m = mergeLayoutWithGlobal(g, null);
    expect(m).toEqual(g);
    expect(m).not.toBe(g);
  });

  it('merges partial override', () => {
    const g = { ...DEFAULT_EDITOR_LAYOUT };
    const m = mergeLayoutWithGlobal(g, { chatWidth: 400 });
    expect(m.chatWidth).toBe(400);
    expect(m.timelineHeight).toBe(g.timelineHeight);
  });
});

describe('normalizeWorkspaceSettingsFile', () => {
  it('handles empty input', () => {
    expect(normalizeWorkspaceSettingsFile(null)).toEqual({ version: 1 });
  });

  it('parses agent mode and tab', () => {
    const n = normalizeWorkspaceSettingsFile({
      version: 1,
      defaultAgentMode: 'edit',
      defaultActiveTab: 'studio',
    });
    expect(n.defaultAgentMode).toBe('edit');
    expect(n.defaultActiveTab).toBe('studio');
  });

  it('maps legacy Studio agent mode to Explore', () => {
    const n = normalizeWorkspaceSettingsFile({
      version: 1,
      defaultAgentMode: 'studio',
    });
    expect(n.defaultAgentMode).toBe('explore');
  });
});

describe('clampPartialEditorLayout', () => {
  it('only includes defined keys', () => {
    expect(clampPartialEditorLayout({ chatWidth: 9999 })).toEqual({ chatWidth: CHAT_WIDTH_MAX });
  });
});

describe('Edit by hand', () => {
  it('stays off for settings saved before it existed, until it is turned on', () => {
    localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1 }));
    expect(readGlobalSettings().handEditingEnabled).toBe(false);
    patchGlobalSettings({ handEditingEnabled: true });
    expect(readGlobalSettings().handEditingEnabled).toBe(true);
  });
});
