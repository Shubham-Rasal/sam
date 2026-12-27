import React, { useState } from 'react';

import type { AgentProviderKind, ProviderStatus } from '../shared/agent-chat';
import { IconCheck, IconCopy } from './EditorIcons';
import { AGENT_NAMES } from './useAgentChat';

const KINDS: AgentProviderKind[] = ['claude', 'codex'];

const ABOUT: Record<AgentProviderKind, string> = {
  claude: 'Uses your Claude plan',
  codex: 'Uses your ChatGPT plan',
};

const STATE: Record<ProviderStatus['state'], string> = {
  ready: 'Ready',
  missing: 'Not installed',
  'signed-out': 'Signed out',
  problem: 'Problem',
};

const HELP: Partial<Record<ProviderStatus['state'], string>> = {
  missing: 'To install it, paste this in Terminal:',
  'signed-out': 'To sign in, paste this in Terminal:',
};

function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="sam-command"
      aria-label={copied ? 'Copied' : `Copy command: ${command}`}
      onClick={() => {
        void navigator.clipboard.writeText(command).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      <code>{command}</code>
      {copied ? <IconCheck /> : <IconCopy />}
    </button>
  );
}

interface AgentSetupProps {
  statuses: ProviderStatus[] | null;
  current: AgentProviderKind;
  checking: boolean;
  /** Agents the person does not want to see here. The one in use always shows. */
  hidden?: AgentProviderKind[];
  disabled?: boolean;
  compact?: boolean;
  onChoose: (kind: AgentProviderKind) => void;
  onCheckAgain: () => void;
}

/** Choose which of your own agents works in SAM, and see what is missing. */
export function AgentSetup({ statuses, current, checking, hidden = [], disabled, compact, onChoose, onCheckAgain }: AgentSetupProps) {
  const status = statuses?.find((s) => s.kind === current);
  const state = status?.state;
  return (
    <div className={compact ? 'sam-provider-strip' : 'sam-agents'}>
      <div role="radiogroup" aria-label="Agent">
        {KINDS.filter((kind) => kind === current || !hidden.includes(kind)).map((kind) => {
          const status = statuses?.find((s) => s.kind === kind);
          const state = status?.state;
          const selected = kind === current;
          return (
            <div key={kind} className={`sam-agent${selected ? ' is-selected' : ''}`}>
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                className="sam-agent-row"
                title={compact ? [status?.account || ABOUT[kind], state && STATE[state]].filter(Boolean).join(' · ') : undefined}
                disabled={disabled}
                onClick={() => onChoose(kind)}
              >
                {compact ? (
                  <>
                    <AgentMark kind={kind} />
                    {kind === 'claude' ? 'Claude' : AGENT_NAMES[kind]}
                    {state && state !== 'ready' && <i aria-label={STATE[state]} />}
                  </>
                ) : (
                  <>
                    <AgentMark kind={kind} />
                    <span className="sam-agent-name">
                      {AGENT_NAMES[kind]}
                      <small>{(state === 'ready' && status?.account) || ABOUT[kind]}</small>
                    </span>
                    <span className={`sam-agent-state sam-agent-state--${state ?? 'checking'}`}>{state ? STATE[state] : 'Checking…'}</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
      {status && state !== 'ready' && (
        <div className="sam-agent-help">
          <p>{status.message ?? (state && HELP[state])}</p>
          {status.command && <CopyCommand command={status.command} />}
          {status.command && window.electronAPI?.openTerminal && (
            <button
              type="button"
              className="sam-link sam-open-terminal"
              onClick={() => void navigator.clipboard.writeText(status.command ?? '').then(() => window.electronAPI.openTerminal?.())}
            >
              Copy it and open Terminal
            </button>
          )}
          <button type="button" className="sam-link" onClick={onCheckAgain} disabled={checking}>
            {checking ? 'Checking…' : 'Check again'}
          </button>
        </div>
      )}
    </div>
  );
}

export function AgentMark({ kind }: { kind: AgentProviderKind }) {
  return (
    <svg
      className={`sam-provider-mark sam-provider-mark--${kind}`}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {kind === 'claude' && Array.from({ length: 6 }, (_, i) => <path key={i} d="M10 2v16" transform={`rotate(${i * 30 + 9} 10 10)`} />)}
      {kind === 'codex' && (
        <>
          <rect x="2" y="3" width="16" height="14" rx="4" />
          <path d="m6 7 3 3-3 3m5 0h3" />
        </>
      )}
    </svg>
  );
}
