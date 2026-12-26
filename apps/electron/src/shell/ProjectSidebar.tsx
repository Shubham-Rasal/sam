import React, { useCallback, useEffect, useRef, useState } from 'react';
import { IconMoon, IconMoreVertical, IconPlus, IconSettings, IconSidebar, IconSun } from '../editor/EditorIcons';
import { Popover } from '../editor/Popover';
import type { ProjectsApi, ProjectSummary } from './projects';
import { useTheme } from './useTheme';

const OPEN_KEY = 'sam-sidebar-open';
/** Below this width the list would leave too little room, so it only comes out when asked. */
const NARROW = '(max-width: 1040px)';

/** Whether the list of videos is showing. Remembered, except in a narrow window. */
export function useSidebar() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  const [wanted, setWanted] = useState(() => localStorage.getItem(OPEN_KEY) !== 'false');
  const [peeking, setPeeking] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const onChange = () => {
      setNarrow(query.matches);
      setPeeking(false);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  const toggle = useCallback(() => {
    if (narrow) return setPeeking((p) => !p);
    setWanted((w) => {
      localStorage.setItem(OPEN_KEY, String(!w));
      return !w;
    });
  }, [narrow]);
  return { open: narrow ? peeking : wanted, floating: narrow, toggle };
}

export type SidebarState = ReturnType<typeof useSidebar>;

export function SidebarButton({ sidebar }: { sidebar: SidebarState }) {
  const label = sidebar.open ? 'Hide your videos' : 'Show your videos';
  return (
    <button type="button" className="sam-icon-btn" title={label} aria-label={label} aria-expanded={sidebar.open} onClick={sidebar.toggle}>
      <IconSidebar />
    </button>
  );
}

function ProjectRow({ project, projects }: { project: ProjectSummary; projects: ProjectsApi }) {
  const [menu, setMenu] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setMenu(false), []);
  const current = project.id === projects.currentId;

  if (name != null) {
    const done = (save: boolean) => {
      const next = name.trim();
      setName(null);
      if (save && next && next !== project.name) void projects.rename(project.id, next);
    };
    return (
      <li>
        <input
          className="sam-rename"
          value={name}
          autoFocus
          aria-label="Name of the video"
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => done(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) done(true);
            if (e.key === 'Escape') done(false);
          }}
        />
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        className="sam-project"
        aria-current={current || undefined}
        title={project.name}
        onClick={() => !current && projects.open(project.id)}
      >
        {project.name}
      </button>
      <button
        ref={button}
        type="button"
        className="sam-icon-btn"
        aria-label={`More about ${project.name}`}
        aria-haspopup="dialog"
        aria-expanded={menu}
        onClick={() => setMenu((m) => !m)}
      >
        <IconMoreVertical />
      </button>
      {menu && (
        <Popover anchor={button} onClose={closeMenu} width={190} label={project.name}>
          <div className="sam-menu">
            <button
              type="button"
              onClick={() => {
                closeMenu();
                setName(project.name);
              }}
            >
              Rename
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                void window.electronAPI.editor?.showItemInFolder?.(project.folder);
              }}
            >
              Show in Finder
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu();
                void projects.remove(project.id);
              }}
            >
              Remove from SAM…
            </button>
          </div>
        </Popover>
      )}
    </li>
  );
}

/** Every video, one click away. */
export function ProjectSidebar({ projects, sidebar }: { projects: ProjectsApi; sidebar: SidebarState }) {
  const { dark, choose } = useTheme();
  if (!sidebar.open) return null;
  const themeLabel = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <>
      {sidebar.floating && <div className="sam-sidebar-backdrop" onClick={sidebar.toggle} />}
      <nav className={`sam-sidebar${sidebar.floating ? ' is-floating' : ''}`} aria-label="Your videos">
        <div className="sam-sidebar-top">
          <SidebarButton sidebar={sidebar} />
        </div>
        <button type="button" className="sam-project" aria-current={projects.currentId == null || undefined} onClick={projects.startNew}>
          <IconPlus />
          New video
        </button>
        {projects.list.length > 0 && <h2>Recent</h2>}
        <ul>
          {projects.list.map((p) => (
            <ProjectRow key={p.id} project={p} projects={projects} />
          ))}
        </ul>
        <div className="sam-sidebar-foot">
          <button type="button" className="sam-project" onClick={projects.openSettings}>
            <IconSettings />
            Settings
          </button>
          <button type="button" className="sam-icon-btn" title={themeLabel} aria-label={themeLabel} onClick={() => choose(dark ? 'light' : 'dark')}>
            {dark ? <IconSun /> : <IconMoon />}
          </button>
        </div>
      </nav>
    </>
  );
}
