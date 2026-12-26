/** Is each agent installed and signed in, and if not, which command fixes it. */
import type { AgentProviderKind, ProviderStatus } from '../shared/agent-chat';
import { agentEnvironment, cleanCliText, resolveCommand, runCommand } from './agent-env';
import type { AgentMainContext } from './agent-provider';

const INSTALL: Record<AgentProviderKind, string> = {
  claude: 'curl -fsSL https://claude.ai/install.sh | bash',
  codex: 'npm install -g @openai/codex',
  opencode: 'curl -fsSL https://opencode.ai/install | bash',
};
const SIGN_IN: Record<AgentProviderKind, string> = {
  claude: 'claude auth login',
  codex: 'codex login',
  opencode: 'opencode auth login',
};

const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

export function readClaudeAuth(stdout: string): { signedIn: boolean | null; account?: string } {
  try {
    const status = JSON.parse(stdout) as { loggedIn?: boolean; subscriptionType?: string; authMethod?: string };
    if (typeof status.loggedIn !== 'boolean') return { signedIn: null };
    if (!status.loggedIn) return { signedIn: false };
    return {
      signedIn: true,
      account: status.subscriptionType ? `Claude ${title(status.subscriptionType)}` : 'API key',
    };
  } catch {
    if (/not logged in/i.test(stdout)) return { signedIn: false };
    return { signedIn: null };
  }
}

/** Remembered for a minute, because every message needs it. */
let claudeSignIn: { file: string; at: number; signedIn: boolean } | null = null;
export async function claudeIsSignedIn(file: string): Promise<boolean> {
  if (claudeSignIn?.file === file && Date.now() - claudeSignIn.at < 60_000) return claudeSignIn.signedIn;
  let signedIn = false;
  try {
    // Asked without SAM's own API key, which would otherwise count as being signed in.
    const auth = await runCommand(file, ['auth', 'status'], { env: agentEnvironment({ withoutSamKeys: true }) });
    signedIn = readClaudeAuth(auth.stdout).signedIn === true;
  } catch {
    /* treat as signed out: a key from Settings may still work */
  }
  claudeSignIn = { file, at: Date.now(), signedIn };
  return signedIn;
}

async function signIn(kind: AgentProviderKind, file: string): Promise<{ signedIn: boolean | null; account?: string }> {
  if (kind === 'claude') {
    claudeSignIn = null;
    return readClaudeAuth((await runCommand(file, ['auth', 'status'])).stdout);
  }
  if (kind === 'codex') {
    const { code, stdout, stderr } = await runCommand(file, ['login', 'status']);
    const text = `${stdout}\n${stderr}`;
    if (/not logged in/i.test(text)) return { signedIn: false };
    if (code !== 0) return { signedIn: null };
    return { signedIn: true, account: /logged in using (.+)/i.exec(text)?.[1]?.replace(/ - .*/, '').trim() };
  }
  // OpenCode also works without an account, on its free models.
  const text = cleanCliText((await runCommand(file, ['auth', 'list'])).stdout);
  const count = Number(/(\d+) credential/.exec(text)?.[1] ?? 0);
  return { signedIn: true, account: count > 0 ? `${count} account${count === 1 ? '' : 's'}` : 'Free models' };
}

export async function checkProviderStatus(kind: AgentProviderKind, ctx: AgentMainContext): Promise<ProviderStatus> {
  const command = kind === 'claude' ? ctx.claudeBinaryPath : kind === 'codex' ? ctx.codexBinaryPath : 'opencode';
  const file = resolveCommand(command);
  if (!file) return { kind, state: 'missing', version: null, command: INSTALL[kind] };
  try {
    const [version, auth] = await Promise.all([
      runCommand(file, ['--version']),
      // Not knowing is no reason to stop anyone: a real sign-in problem shows up with the first message.
      signIn(kind, file).catch(() => ({ signedIn: null, account: undefined })),
    ]);
    if (version.code !== 0) {
      const message = cleanCliText(version.stderr || version.stdout) || `It stopped with code ${version.code}.`;
      return { kind, state: 'problem', version: null, message };
    }
    return {
      kind,
      state: auth.signedIn === false ? 'signed-out' : 'ready',
      version: /\d+\.\d+[\w.-]*/.exec(version.stdout)?.[0] ?? null,
      account: auth.account,
      ...(auth.signedIn === false ? { command: SIGN_IN[kind] } : {}),
    };
  } catch (err) {
    return { kind, state: 'problem', version: null, message: err instanceof Error ? err.message : String(err) };
  }
}
