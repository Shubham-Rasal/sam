import { useCallback, useEffect, useState } from 'react';
import type { Theme } from '../shared/theme';

const CHANGED = 'sam:theme';
const DARK = '(prefers-color-scheme: dark)';

/** The chosen theme, and whether the app is dark right now. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>('system');
  const [dark, setDark] = useState(() => window.matchMedia(DARK).matches);

  useEffect(() => {
    void window.electronAPI.theme?.get().then(setTheme);
    const query = window.matchMedia(DARK);
    const onScheme = () => setDark(query.matches);
    // The sidebar and the settings can be on screen together.
    const onChosen = (e: Event) => setTheme((e as CustomEvent<Theme>).detail);
    query.addEventListener('change', onScheme);
    window.addEventListener(CHANGED, onChosen);
    return () => {
      query.removeEventListener('change', onScheme);
      window.removeEventListener(CHANGED, onChosen);
    };
  }, []);

  const choose = useCallback(async (next: Theme) => {
    await window.electronAPI.theme?.set(next);
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: next }));
  }, []);

  return { theme, dark, choose };
}
