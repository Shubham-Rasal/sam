import React, { useLayoutEffect, useRef, useState } from 'react';
import { AgentSetup } from './AgentSetup';
import { AddModel, ModelOptions } from './ChatParts';
import { IconCheck, IconChevronDown, IconSearch } from './EditorIcons';
import { Popover } from './Popover';
import { AGENT_NAMES, useAgentChat } from './useAgentChat';

export function AgentPicker({ onClose, anchor }: { onClose: () => void; anchor: React.RefObject<HTMLElement | null> }) {
  const chat = useAgentChat();
  return (
    <Popover anchor={anchor} onClose={onClose} width={332} label="Agent and model">
      <AgentSetup
        compact
        statuses={chat.statuses}
        current={chat.provider}
        hidden={chat.hidden}
        checking={chat.checking}
        disabled={chat.running}
        onChoose={chat.chooseProvider}
        onCheckAgain={chat.checkAgain}
      />
      {!chat.status && <p role="status">Checking agents…</p>}
      {chat.status?.state === 'ready' && (
        <ModelList
          key={chat.provider}
          onClose={() => {
            onClose();
            anchor.current?.focus();
          }}
        />
      )}
    </Popover>
  );
}

function ModelList({ onClose }: { onClose: () => void }) {
  const chat = useAgentChat();
  const [expanded, setExpanded] = useState(false);
  const [search, setSearch] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const models = chat.models ?? [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const catalog = models.some((m) => !m.id)
    ? models
    : [
        {
          id: '',
          label: 'Default',
          note: AGENT_NAMES[chat.provider],
          more: false,
        },
        ...models,
      ];
  const main = catalog.filter((m) => !m.more || m.id === chat.model);
  const olderCount = catalog.length - main.length;
  const rows = words.length
    ? catalog.filter((m) => words.every((word) => `${m.label} ${m.id} ${m.note ?? ''}`.toLowerCase().includes(word)))
    : expanded
      ? catalog
      : main;

  useLayoutEffect(() => {
    if (!search) list.current?.querySelector('[aria-checked="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [chat.models, chat.model, search]);

  function choose(id: string) {
    chat.chooseModel(id);
    onClose();
  }

  return (
    <>
      <label className="sam-model-search">
        <IconSearch />
        <input
          autoFocus
          type="search"
          aria-label="Search models"
          placeholder="Search models"
          spellCheck={false}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            if (list.current) list.current.scrollTop = 0;
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !chat.models || !rows.length) return;
            if (e.key === 'Enter' && words.length) choose(rows[0].id);
            else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              const buttons = list.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
              buttons?.[e.key === 'ArrowDown' ? 0 : rows.length - 1]?.focus();
            } else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        />
      </label>
      <div className="sam-models" ref={list}>
        {!chat.models ? (
          <p role="status">Loading models…</p>
        ) : !rows.length ? (
          <p role="status">No matching models</p>
        ) : (
          <div role="radiogroup" aria-label="Model">
            {rows.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={m.id === chat.model}
                title={m.note || m.id}
                onClick={() => choose(m.id)}
              >
                <span>{m.label}</span>
                {m.note && !m.id && <small>{m.note}</small>}
                {m.id === chat.model && <IconCheck />}
              </button>
            ))}
          </div>
        )}
        {!words.length && olderCount > 0 && (
          <button type="button" className="sam-models-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <IconChevronDown />
            {expanded ? 'Hide older models' : `Show ${olderCount} older ${olderCount === 1 ? 'model' : 'models'}`}
          </button>
        )}
      </div>
      <ModelOptions />
      {chat.models && (
        <div className="sam-model-actions">
          <AddModel onAdded={onClose} />
          {chat.custom?.includes(chat.model) && (
            <button type="button" title={chat.model} onClick={() => chat.forgetModel(chat.model)}>
              Remove current model
            </button>
          )}
        </div>
      )}
    </>
  );
}
