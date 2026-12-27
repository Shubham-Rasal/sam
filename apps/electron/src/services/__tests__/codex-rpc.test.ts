// @vitest-environment node
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: { isPackaged: false, getAppPath: () => '/' } }));

import { connectCodex } from '../codex-rpc';

let dir = '';
beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sam-codex-'));
});
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

it('refuses a request once a signal has ended Codex, instead of waiting for ever', async () => {
  const file = path.join(dir, 'codex');
  // Answers the first request, then is killed.
  await fs.writeFile(file, '#!/bin/sh\nread line\necho \'{"id":1,"result":{}}\'\nread line\nkill -9 $$\n', { mode: 0o755 });
  const codex = await connectCodex(file, [], { cwd: dir, env: process.env });
  await codex.ended;
  await expect(codex.request('thread/start', {})).rejects.toThrow('Codex stopped');
});
