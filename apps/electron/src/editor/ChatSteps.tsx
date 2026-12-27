/** What the agent did between two messages: one line that opens into the single steps. */
import React, { useMemo, useState } from 'react';

import {
  describeStep,
  readFields,
  readOutput,
  stepInputPicture,
  stepMedia,
  summarizeSteps,
  type StepEntry,
  type StepField,
  type StepItem,
} from './agent-steps';
import { ChatMarkdown } from './ChatMarkdown';
import { MediaTiles } from './ChatMedia';
import { IconCheck, IconChevronRight } from './EditorIcons';

function Fields({ fields }: { fields: StepField[] }) {
  return (
    <dl className="sam-fields">
      {fields.map(({ label, value, title }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd title={title}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function StepDetails({ item }: { item: StepItem }) {
  const command = typeof item.input?.command === 'string' ? item.input.command : null;
  const input = command === null ? readFields(item.input) : null;
  const output = readOutput(item.output);
  return (
    <div className="sam-step-details">
      {command !== null && <pre className="sam-step-command">{command}</pre>}
      {input && <Fields fields={input} />}
      <MediaTiles media={stepInputPicture(item)} />
      {output.fields && (
        <section aria-label="Result">
          <Fields fields={output.fields} />
        </section>
      )}
      {output.text && <pre>{output.text}</pre>}
      {item.error && <pre className="is-error">{item.error}</pre>}
    </div>
  );
}

function Step({ item, onToggle }: { item: StepItem; onToggle: (open: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const media = useMemo(() => stepMedia(item), [item]);
  const command = typeof item.input?.command === 'string';
  const { fields, text } = readOutput(item.output);
  const hasDetails = Boolean(command || readFields(item.input) || fields || text || item.error);
  return (
    <div className={`sam-step sam-step--${item.status}`}>
      <button
        type="button"
        aria-expanded={open}
        disabled={!hasDetails}
        onClick={() => {
          setOpen(!open);
          onToggle(!open);
        }}
      >
        <span className="sam-step-mark" aria-hidden>
          {item.status === 'completed' ? <IconCheck /> : item.status === 'error' ? '!' : null}
        </span>
        <span className="sam-step-label">
          {describeStep(item.name, item.input, item.status !== 'running')}
          {item.status === 'error' && <em> · failed</em>}
          {item.note && <small> · {item.note}</small>}
        </span>
        {hasDetails && <IconChevronRight className="sam-step-chevron" />}
      </button>
      {open && <StepDetails item={item} />}
      <MediaTiles media={media} />
    </div>
  );
}

function Thought({ text, live }: { text: string; live: boolean }) {
  return (
    <details className="sam-thought">
      <summary>{live ? 'Thinking…' : 'Thought about it'}</summary>
      <ChatMarkdown>{text}</ChatMarkdown>
    </details>
  );
}

interface StepsProps {
  steps: StepEntry[];
  /** The agent is still adding to these. */
  live: boolean;
}

export const Steps = React.memo(
  function Steps({ steps, live }: StepsProps) {
    const [open, setOpen] = useState(false);
    const tools = steps.flatMap(({ item }) => (item.kind === 'tool' ? [item] : []));
    // A single step is its own summary.
    const grouped = tools.length > 1;
    const last = steps[steps.length - 1]!.item;
    const now = [...tools].reverse().find((t) => t.status === 'running');
    const failed = tools.filter((t) => t.status === 'error').length;

    let label = '';
    if (grouped && !live) label = summarizeSteps(tools);
    else if (grouped) {
      const current = now ?? tools[tools.length - 1]!;
      label = !now && last.kind === 'reasoning' ? 'Thinking…' : describeStep(current.name, current.input, current.status !== 'running');
    }

    const seen = new Set<string>();
    const media =
      grouped && !open
        ? tools.flatMap(stepMedia).filter((m) => !seen.has(m.path) && seen.add(m.path))
        : [];

    return (
      <div className="sam-steps">
        {grouped && (
          <div className={`sam-step sam-step--${live ? 'running' : 'completed'} sam-steps-head`}>
            <button type="button" aria-expanded={open} title={label} onClick={() => setOpen(!open)}>
              <span className="sam-step-mark" aria-hidden>
                {!live && <IconCheck />}
              </span>
              <span className="sam-step-label">
                {label}
                {live && now?.note && <small> · {now.note}</small>}
              </span>
              {live && <small>{tools.length} steps</small>}
              {failed > 0 && <em>{failed} failed</em>}
              <IconChevronRight className="sam-step-chevron" />
            </button>
          </div>
        )}
        {(!grouped || open) && (
          <div className={grouped ? 'sam-steps-list' : 'sam-steps-list is-flat'}>
            {steps.map(({ item, index }) =>
              item.kind === 'tool' ? (
                // Opened before others joined it: the group then starts out open, so it does not vanish.
                <Step key={index} item={item} onToggle={(o) => !grouped && setOpen(o)} />
              ) : (
                <Thought key={index} text={item.text} live={live && item === last} />
              )
            )}
          </div>
        )}
        <MediaTiles media={media} />
      </div>
    );
  },
  // The list is made anew with every piece of streamed text, but its items stay the same.
  (a, b) => a.live === b.live && a.steps.length === b.steps.length && a.steps.every((s, i) => s.item === b.steps[i]!.item && s.index === b.steps[i]!.index)
);
