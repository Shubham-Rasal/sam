import React, { useEffect, useRef, useState } from 'react';
import { describeWhen } from '../shared/timed-comments';
import type { CommentDraft } from './useTimedComments';

interface CommentEditorProps {
  draft: CommentDraft;
  /** Shown while the comment is about one moment and could cover more. */
  hint?: string;
  onSave: (text: string) => void;
  onCancel: () => void;
  onDelete?: () => void;
  style?: React.CSSProperties;
}

/** A small box for one comment. Enter keeps it, Esc drops it. Give it a `key` per draft. */
export function CommentEditor({ draft, hint, onSave, onCancel, onDelete, style }: CommentEditorProps) {
  const [text, setText] = useState(draft.text);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = input.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  return (
    <form
      className="sam-comment-editor"
      style={style}
      aria-label={`Comment at ${describeWhen(draft)}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.target === input.current) {
          e.preventDefault();
          onSave(text);
        }
      }}
    >
      <textarea
        ref={input}
        rows={2}
        value={text}
        placeholder="What should change here?"
        aria-label="Comment"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="sam-comment-editor-bar">
        <span className="sam-when">{describeWhen(draft)}</span>
        {hint && draft.end == null && <small>{hint}</small>}
        {draft.id && onDelete && (
          <button type="button" className="sam-button" onClick={onDelete}>
            Delete
          </button>
        )}
        <button type="submit" className="sam-button is-primary" disabled={!text.trim() && !draft.id}>
          {draft.id ? 'Save' : 'Add'}
        </button>
      </div>
    </form>
  );
}
