import React, { useState } from 'react';
import { flushSync } from 'react-dom';
import type { ProjectsApi } from './projects';
import { StartScreen } from './StartScreen';
import { Welcome } from './Welcome';

/** Not in this TypeScript version's list of what a page can do. */
type WithTransitions = Document & { startViewTransition?: (update: () => void) => { finished: Promise<void> } };

const WELCOMED_KEY = 'sam-welcomed';

/** Help > Show the Welcome Again. */
export const welcomeAgain = () => localStorage.setItem(WELCOMED_KEY, 'again');

/** Someone who already has videos here knows Sam, unless they ask to meet him again. */
export function shouldWelcome(videos: number): boolean {
  const seen = localStorage.getItem(WELCOMED_KEY);
  return seen === 'again' || (!seen && videos === 0);
}

/** The start page, with the welcome before it the first time. */
export function Home({ projects }: { projects: ProjectsApi }) {
  const [welcoming, setWelcoming] = useState(() => shouldWelcome(projects.list.length));
  const [files, setFiles] = useState<string[]>([]);

  if (!welcoming) return <StartScreen projects={projects} initialFiles={files} />;

  const finish = (dropped: string[]) => {
    localStorage.setItem(WELCOMED_KEY, 'done');
    const show = () =>
      flushSync(() => {
        setFiles(dropped);
        setWelcoming(false);
      });
    const doc = document as WithTransitions;
    if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return show();
    // The yellow closes in on Sam, who lands on the start page. See welcome.css.
    const page = document.documentElement;
    page.dataset.leaving = 'welcome';
    const transition = doc.startViewTransition(() => {
      show();
      const duck = document.querySelector('.sam-start-duck')?.getBoundingClientRect();
      if (!duck) return;
      page.style.setProperty('--duck-x', `${duck.x + duck.width / 2}px`);
      page.style.setProperty('--duck-y', `${duck.y + duck.height / 2}px`);
    });
    void transition.finished.finally(() => delete page.dataset.leaving);
  };
  return <Welcome onDone={finish} />;
}
