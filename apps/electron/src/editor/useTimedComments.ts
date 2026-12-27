import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SentComment, TimedComment } from '../shared/timed-comments';
import { followRange } from './follow-edits';
import type { EditSpec } from './types';

/** The comment being written or changed. */
export interface CommentDraft {
  /** Set when an existing comment is being changed. */
  id: string | null;
  start: number;
  end?: number;
  text: string;
}

const storageKey = (folder: string) => `sam-comments:${folder}`;

function readSaved(folder: string | null): TimedComment[] {
  if (!folder) return [];
  try {
    const list = JSON.parse(localStorage.getItem(storageKey(folder)) ?? '[]') as TimedComment[];
    return list.filter((c) => typeof c?.text === 'string' && Number.isFinite(c.start));
  } catch {
    return [];
  }
}

/**
 * Comments on the video that have not been sent yet. They survive closing the project, and stay on
 * their shot when the cut changes underneath them.
 *
 * @param loaded False until the saved project is on the timeline; opening it is not an edit.
 */
export function useTimedComments(folder: string | null, spec: EditSpec, loaded: boolean) {
  const [comments, setComments] = useState<TimedComment[]>(() => readSaved(folder));
  const [draft, setDraft] = useState<CommentDraft | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    if (!folder) return;
    if (comments.length) localStorage.setItem(storageKey(folder), JSON.stringify(comments));
    else localStorage.removeItem(storageKey(folder));
  }, [folder, comments]);

  const previous = useRef<EditSpec | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const before = previous.current;
    previous.current = spec;
    if (!before || before === spec) return;
    setComments((list) => {
      const next = list.map((c) => followRange(c, before, spec));
      return next.some((c, i) => c !== list[i]) ? next : list;
    });
    setDraft((d) => d && followRange(d, before, spec));
  }, [spec, loaded]);

  const open = useCallback((at: { start: number; end?: number }) => setDraft({ id: null, text: '', ...at }), []);
  const edit = useCallback((c: TimedComment) => setDraft({ ...c }), []);
  const setRange = useCallback(
    (start: number, end?: number) => setDraft((d) => d && { ...d, start, end }),
    []
  );
  const cancel = useCallback(() => setDraft(null), []);
  const remove = useCallback((id: string) => {
    setComments((list) => list.filter((c) => c.id !== id));
    setDraft((d) => (d?.id === id ? null : d));
  }, []);
  const save = useCallback(
    (text: string) => {
      const d = draftRef.current;
      setDraft(null);
      const said = text.trim();
      if (!d) return;
      // Clearing the text of a comment is how one gets rid of it.
      if (!said) return d.id ? remove(d.id) : undefined;
      const saved: TimedComment = { id: d.id ?? crypto.randomUUID(), start: d.start, end: d.end, text: said };
      setComments((list) => [...list.filter((c) => c.id !== saved.id), saved].sort((a, b) => a.start - b.start));
    },
    [remove]
  );
  const clear = useCallback(() => {
    setComments([]);
    // One that is still being written stays open; it was not sent, so it is a new one now.
    setDraft((d) => d && { ...d, id: null });
  }, []);

  /** Brings back comments that were on their way in a message, so the message can be changed. */
  const putBack = useCallback(
    (list: SentComment[]) =>
      setComments((now) =>
        [...now, ...list.map((c) => ({ ...c, id: crypto.randomUUID() }))].sort((a, b) => a.start - b.start)
      ),
    []
  );

  return useMemo(
    () => ({ comments, draft, open, edit, setRange, cancel, remove, save, clear, putBack }),
    [comments, draft, open, edit, setRange, cancel, remove, save, clear, putBack]
  );
}

export type TimedCommentsState = ReturnType<typeof useTimedComments>;
