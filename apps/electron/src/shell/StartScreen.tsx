import React, { useLayoutEffect, useRef, useState } from 'react';
import { IconArrowUp, IconClose, IconPlus, IconSearch } from '../editor/EditorIcons';
import { fileName, Thumb, useFileDrop } from './Footage';
import { ProjectSidebar, SidebarButton, useSidebar } from './ProjectSidebar';
import { SamDuck } from './SamDuck';
import { describeAge, type ProjectsApi } from './projects';

const IDEAS = ['Cut out the silences', 'Make a 30 second vertical cut', 'Add captions to the speech'];
/** With only a few videos there is nothing to search. */
const SEARCH_FROM = 9;

/** Where every video starts: footage, one sentence, go. */
export function StartScreen({ projects, initialFiles = [] }: { projects: ProjectsApi; initialFiles?: string[] }) {
  const sidebar = useSidebar();
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<string[]>(initialFiles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);

  const addFiles = (paths: string[]) => setFiles((prev) => [...new Set([...prev, ...paths])]);
  const dropping = useFileDrop(addFiles);
  const canStart = !busy && (files.length > 0 || message.trim().length > 0);

  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [message]);

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setError(null);
    try {
      await projects.create({ message: message.trim(), files });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const words = search.trim().toLowerCase();
  const shown = projects.list.filter((p) => p.name.toLowerCase().includes(words));

  return (
    <div className="sam-shell">
      <ProjectSidebar projects={projects} sidebar={sidebar} />
      <main className="sam-main sam-home">
        <header className="sam-top">{!sidebar.open && <SidebarButton sidebar={sidebar} />}</header>
        <div className="sam-start">
          <div className="sam-start-composer">
            <header className="sam-start-intro">
              <SamDuck className="sam-start-duck" mood={dropping ? 'hungry' : 'awake'} talking={busy} />
              <h1>What are we making?</h1>
            </header>
            <form
              className={`sam-start-box${dropping ? ' is-dropping' : ''}`}
              onSubmit={(e) => {
                e.preventDefault();
                void start();
              }}
            >
              {files.length > 0 && (
                <ul className="sam-files">
                  {files.map((path) => (
                    <li key={path} title={fileName(path)}>
                      <Thumb path={path} />
                      <span>{fileName(path)}</span>
                      <button
                        type="button"
                        className="sam-icon-btn"
                        aria-label={`Leave out ${fileName(path)}`}
                        disabled={busy}
                        onClick={() => setFiles((prev) => prev.filter((p) => p !== path))}
                      >
                        <IconClose />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <textarea
                ref={input}
                autoFocus
                rows={2}
                value={message}
                disabled={busy}
                aria-label="What to make"
                placeholder={dropping ? 'Drop them here' : files.length ? 'Say what to do with it' : 'Drop in your footage and say what you want'}
                onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void start();
                  }
                }}
              />
              <div className="sam-start-bar">
                <button
                  type="button"
                  className="sam-button"
                  disabled={busy}
                  onClick={async () => addFiles((await window.electronAPI.workspace.pickMediaFiles()) ?? [])}
                >
                  <IconPlus />
                  Add footage
                </button>
                <span role="status">{busy ? (files.length ? 'Copying your footage…' : 'Starting…') : ''}</span>
                <button type="submit" className="sam-send" title="Start" aria-label="Start" disabled={!canStart}>
                  <IconArrowUp />
                </button>
              </div>
            </form>
            {error && (
              <p className="sam-msg-error" role="alert">
                {error}
              </p>
            )}
            <div className="sam-start-ideas">
              {IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setMessage(idea);
                    input.current?.focus();
                  }}
                >
                  {idea}
                </button>
              ))}
            </div>
            <button type="button" className="sam-link" disabled={busy} onClick={projects.openFolder}>
              Open a folder of footage as a project
            </button>
          </div>

          {projects.list.length > 0 && (
            <section className="sam-recent" aria-label="Your videos">
              <header>
                <h2>Your videos</h2>
                {projects.list.length >= SEARCH_FROM && (
                  <label className="sam-search">
                    <IconSearch />
                    <input
                      id="homeProjectSearch"
                      type="search"
                      value={search}
                      placeholder="Search"
                      aria-label="Search your videos"
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </label>
                )}
              </header>
              <ul>
                {shown.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => projects.open(p.id)} disabled={busy}>
                      {p.previewVideo ? <Thumb path={p.previewVideo} /> : <span className="sam-thumb" />}
                      <strong>{p.name}</strong>
                      <small>{describeAge(p.openedAt)}</small>
                    </button>
                  </li>
                ))}
              </ul>
              {shown.length === 0 && <p>No video is called that.</p>}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
