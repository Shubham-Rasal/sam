import type { AgentProvider, ProviderKind } from './agent-provider';
import { claudeProvider } from './claude-agent';
import { codexProvider } from './codex-agent';
import { openCodeProvider } from './opencode-agent';

const providers: Record<ProviderKind, AgentProvider> = {
  claude: claudeProvider,
  codex: codexProvider,
  opencode: openCodeProvider,
};

export const getProvider = (kind: ProviderKind): AgentProvider => providers[kind];
export const allProviders = (): AgentProvider[] => Object.values(providers);
