import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ProviderStatus } from '../../shared/agent-chat';
import { Home, shouldWelcome, welcomeAgain } from '../Home';
import type { ProjectsApi } from '../projects';

const projects = { list: [], currentId: null } as unknown as ProjectsApi;
const openTerminal = vi.fn(async () => undefined);
const writeText = vi.fn(async () => undefined);
let statuses: ProviderStatus[];

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  statuses = [
    { kind: 'claude', state: 'ready', version: '2', account: 'Claude Max' },
    { kind: 'codex', state: 'missing', version: null, command: 'npm install -g @openai/codex' },
  ];
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined);
  Object.assign(window, { electronAPI: { openTerminal, agent: { getStatuses: vi.fn(async () => statuses) } } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
async function openAgentScene() {
  render(<Home projects={projects} />);
  fireEvent.click(screen.getByRole('heading'));
  click('Try me');
  click('Next');
  await wait(0);
}

it('welcomes people who have no videos yet, once, and again when asked', () => {
  expect(shouldWelcome(0)).toBe(true);
  expect(shouldWelcome(3)).toBe(false);
  localStorage.setItem('sam-welcomed', 'done');
  expect(shouldWelcome(0)).toBe(false);
  welcomeAgain();
  expect(shouldWelcome(3)).toBe(true);
});

it('says hello, takes out its own filler words, then offers to go on', async () => {
  const { container } = render(<Home projects={projects} />);
  expect(screen.getByRole('heading', { name: 'Hi. I’m Sam.' })).toBeInTheDocument();
  expect(container.querySelector('[data-waiting]')).not.toBeNull();
  for (let i = 0; i < 12; i++) await wait(1300);
  expect(container.querySelector('h1[data-closed]')).not.toBeNull();
  expect(container.querySelector('[data-waiting]')).toBeNull();
  expect(screen.getByRole('button', { name: 'Try me' })).toHaveFocus();
});

it('makes the edit that was asked for on the practice clip', async () => {
  render(<Home projects={projects} />);
  fireEvent.click(screen.getByRole('heading'));
  click('Try me');
  expect(screen.getByText('0:16')).toBeInTheDocument();
  click('“Cut the dead air”');
  expect(screen.getByText('On it…')).toBeInTheDocument();
  await wait(1200);
  expect(screen.getByText('0:08')).toBeInTheDocument();
});

it('goes to the start page when the agent is ready, and does not come back', async () => {
  await openAgentScene();
  expect(screen.getByRole('heading', { name: 'Found my brain.' })).toBeInTheDocument();
  click('Make something');
  expect(screen.getByRole('heading', { name: 'What are we making?' })).toBeInTheDocument();
  expect(shouldWelcome(0)).toBe(false);
});

it('uses the agent that works when the usual one is missing', async () => {
  statuses = [
    { kind: 'claude', state: 'missing', version: null, command: 'install claude' },
    { kind: 'codex', state: 'ready', version: '1' },
  ];
  await openAgentScene();
  expect(screen.getByRole('radio', { name: /Codex/ })).toBeChecked();
  expect(screen.getByText(/I think with Codex/)).toBeInTheDocument();
});

it('helps to install a missing agent and notices by itself when it is there', async () => {
  statuses = statuses.map((s) => ({ ...s, state: 'missing', command: `install ${s.kind}` }));
  await openAgentScene();
  expect(screen.getByRole('heading', { name: 'I need a brain.' })).toBeInTheDocument();
  click('Copy it and open Terminal');
  await wait(0);
  expect(writeText).toHaveBeenCalledWith('install claude');
  expect(openTerminal).toHaveBeenCalled();
  statuses = [{ kind: 'claude', state: 'ready', version: '2' }];
  await wait(11_000);
  expect(screen.getByRole('heading', { name: 'Found my brain.' })).toBeInTheDocument();
});
