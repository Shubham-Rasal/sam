import React, { useState } from 'react';

import type { AgentProviderKind, ProviderStatus } from '../shared/agent-chat';
import { IconCheck, IconCopy } from './EditorIcons';
import { AGENT_NAMES } from './useAgentChat';

const KINDS: AgentProviderKind[] = ['claude', 'codex', 'opencode'];

const ABOUT: Record<AgentProviderKind, string> = {
  claude: 'Uses your Claude plan',
  codex: 'Uses your ChatGPT plan',
  opencode: 'Any model, some free',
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
  disabled?: boolean;
  onChoose: (kind: AgentProviderKind) => void;
  onCheckAgain: () => void;
}

/** Choose which of your own agents works in SAM, and see what is missing. */
export function AgentSetup({ statuses, current, checking, disabled, onChoose, onCheckAgain }: AgentSetupProps) {
  return (
    <div className="sam-agents">
      <div role="radiogroup" aria-label="Agent">
        {KINDS.map((kind) => {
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
                disabled={disabled}
                onClick={() => onChoose(kind)}
              >
                <span className="sam-agent-name">
                  {AGENT_NAMES[kind]}
                  <small>{(state === 'ready' && status?.account) || ABOUT[kind]}</small>
                </span>
                <span className={`sam-agent-state sam-agent-state--${state ?? 'checking'}`}>
                  {state ? STATE[state] : 'Checking…'}
                </span>
              </button>
              {selected && status && state !== 'ready' && (
                <div className="sam-agent-help">
                  <p>{status.message ?? (state && HELP[state])}</p>
                  {status.command && <CopyCommand command={status.command} />}
                  <button type="button" className="sam-link" onClick={onCheckAgain} disabled={checking}>
                    {checking ? 'Checking…' : 'Check again'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
