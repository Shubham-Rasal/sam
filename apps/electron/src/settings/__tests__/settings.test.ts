import { afterEach, describe, it, expect, vi } from 'vitest';
import { mergeLayoutWithGlobal, normalizeWorkspaceSettingsFile, saveChatWidth } from '../workspace-merge';
import { CHAT_WIDTH_MAX, DEFAULT_EDITOR_LAYOUT, GLOBAL_SETTINGS_STORAGE_KEY, LEGACY_CHAT_WIDTH_KEY } from '../types';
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

describe('saved agent', () => {
  const saved = (settings: object) => {
    localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1, ...settings }));
    return readGlobalSettings();
  };

  it('starts over when SAM no longer has the agent that was picked', () => {
    expect(saved({ agentProvider: 'opencode', agentChosen: true, agentsHidden: ['codex', 'opencode'] })).toMatchObject({
      agentProvider: 'claude',
      agentChosen: false,
      agentsHidden: ['codex'],
    });
  });

  it('keeps the agent that was picked', () => {
    expect(saved({ agentProvider: 'codex', agentChosen: true })).toMatchObject({ agentProvider: 'codex', agentChosen: true });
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

describe('chat width', () => {
  const chatWidth = (saved: number, dragged?: string) => {
    localStorage.clear();
    if (dragged) localStorage.setItem(LEGACY_CHAT_WIDTH_KEY, dragged);
    localStorage.setItem(GLOBAL_SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1, editorLayout: { chatWidth: saved } }));
    return readGlobalSettings().editorLayout.chatWidth;
  };

  it('keeps the width people see when the setting takes over', () => {
    expect(chatWidth(540, '455')).toBe(455);
    expect(chatWidth(540)).toBe(DEFAULT_EDITOR_LAYOUT.chatWidth);
    expect(chatWidth(500)).toBe(500);
  });

  it('follows the setting from then on', () => {
    chatWidth(540, '455');
    patchGlobalSettings({ editorLayout: { ...DEFAULT_EDITOR_LAYOUT, chatWidth: 540 } });
    expect(readGlobalSettings().editorLayout.chatWidth).toBe(540);
  });
});

describe('saveChatWidth', () => {
  afterEach(() => vi.unstubAllGlobals());

  const files: Record<string, unknown> = {};
  const start = () => {
    files['/a'] = { version: 1, defaultAgentMode: 'edit', layoutOverride: { chatWidth: 600, timelineHeight: 400 } };
    files['/b'] = { version: 1, layoutOverride: { timelineHeight: 400 } };
    vi.stubGlobal('electronAPI', {
      workspace: {
        readSettings: async (folder: string) => files[folder] ?? null,
        writeSettings: async (folder: string, data: unknown) => {
          files[folder] = data;
          return { success: true };
        },
      },
    });
    patchGlobalSettings({ editorLayout: { ...DEFAULT_EDITOR_LAYOUT, chatWidth: 380 } });
  };

  it('stays in a project that has a width of its own', async () => {
    start();
    await saveChatWidth('/a', 450);
    expect(files['/a']).toMatchObject({ defaultAgentMode: 'edit', layoutOverride: { chatWidth: 450, timelineHeight: 400 } });
    expect(readGlobalSettings().editorLayout).toEqual({ ...DEFAULT_EDITOR_LAYOUT, chatWidth: 380 });
  });

  it('counts for every project otherwise', async () => {
    start();
    const before = structuredClone(files);
    for (const [folder, width] of [['/b', 460], ['/none', 470], [null, 480]] as const) {
      await saveChatWidth(folder, width);
      expect(readGlobalSettings().editorLayout).toEqual({ ...DEFAULT_EDITOR_LAYOUT, chatWidth: width });
    }
    expect(files).toEqual(before);
  });
});
