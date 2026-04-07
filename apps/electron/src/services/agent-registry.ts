import type { AgentProvider, ProviderKind } from './agent-provider';
import { claudeProvider } from './claude-agent';
import { codexProvider } from './codex-agent';
import { openCodeProvider } from './opencode-agent';

const registry = new Map<ProviderKind, AgentProvider>([
  ['opencode', openCodeProvider],
  ['codex', codexProvider],
  ['claude', claudeProvider],
]);

export function getProvider(kind: ProviderKind): AgentProvider {
  const p = registry.get(kind);
  if (!p) {
    throw new Error(`Unknown agent provider: ${String(kind)}`);
  }
  return p;
}

export function listProviderKinds(): ProviderKind[] {
  return [...registry.keys()];
}
