#!/usr/bin/env node
/**
 * A few heavy jobs at a time on this computer, across every agent session.
 *
 * Each agent starts its own Sam server, so a limit inside one server is not enough: ten agents that each
 * render "one video" have frozen a Mac. Every job writes a ticket to ~/.sam/heavy; the oldest tickets run
 * and the rest wait in order. A ticket counts while its process lives and keeps touching it, so a crash
 * never blocks the queue.
 *
 * As a command, for work that does not go through Sam's tools:  sam-heavy ffmpeg -i in.mp4 out.mp4
 *
 * SAM_HEAVY_SLOTS sets how many run at once (default: one per 6 cores).
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { availableParallelism, constants } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { giveWay, SAM_HOME } from './media.js';
import { childEnv, findProgram, launch, stop as stopProgram } from './platform.js';

const DIR = join(SAM_HOME, 'heavy');
const BEAT_MS = 5_000;
/** A ticket not touched for this long has lost its owner, even if another process now has the same id. */
const STALE_MS = 60_000;

export const SLOTS = Math.max(1, Math.floor(Number(process.env.SAM_HEAVY_SLOTS)) || Math.floor(availableParallelism() / 6));

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

/** Tickets in the order they were taken. Names are <time>-<pid>-<id>, so only a dead owner's file is ever removed. */
function queue(): string[] {
  const out: string[] = [];
  for (const name of readdirSync(DIR).sort()) {
    const pid = Number(name.split('-')[1]);
    if (!pid) continue;
    if (!alive(pid)) {
      rmSync(join(DIR, name), { force: true });
      continue;
    }
    const st = statSync(join(DIR, name), { throwIfNoEntry: false });
    if (st && Date.now() - st.mtimeMs < STALE_MS) out.push(name);
  }
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Run `work` when it is this job's turn. `onWait` hears how many jobs are ahead. */
export async function heavy<T>(work: () => Promise<T>, opts: { signal?: AbortSignal; onWait?: (ahead: number) => void } = {}): Promise<T> {
  if (process.env.SAM_HEAVY_HELD) return work(); // inside a sam-heavy command, which already has a turn
  const name = `${String(Date.now()).padStart(15, '0')}-${process.pid}-${randomUUID().slice(0, 8)}`;
  const ticket = join(DIR, name);
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(ticket, '');
  } catch {
    return work(); // no place to keep the queue: do the work rather than refuse it
  }
  const beat = setInterval(() => {
    try {
      const now = new Date();
      utimesSync(ticket, now, now);
    } catch {
      /* removed by hand: finish the job anyway */
    }
  }, BEAT_MS);
  try {
    let told = -1;
    await sleep(50); // an earlier ticket may still be on its way to the disk
    for (;;) {
      if (opts.signal?.aborted) throw new Error('cancelled while waiting for its turn');
      const at = queue().indexOf(name);
      if (at < 0 && existsSync(ticket)) {
        await sleep(500); // the computer just woke up: the next beat makes the ticket current again
        continue;
      }
      if (at < SLOTS) break;
      const ahead = at - SLOTS + 1;
      if (ahead !== told) opts.onWait?.((told = ahead));
      await sleep(500);
    }
    return await work();
  } finally {
    clearInterval(beat);
    rmSync(ticket, { force: true });
  }
}

/** sam-heavy <command> [args...] */
async function main([cmd, ...args]: string[]) {
  if (!cmd) {
    process.stderr.write('Usage: sam-heavy <command> [args...]\nRuns the command when this computer has room for another heavy job.\n');
    return 2;
  }
  const abort = new AbortController();
  let stop: (s: NodeJS.Signals) => void = () => abort.abort();
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => stop(s));
  return heavy(
    () =>
      new Promise<number>((res) => {
        const how = launch(/[\\/]/.test(cmd) ? cmd : (findProgram(cmd) ?? cmd));
        const p = spawn(how.cmd, [...how.args, ...args], { stdio: 'inherit', env: { ...childEnv(), SAM_HEAVY_HELD: '1' } });
        giveWay(p.pid);
        stop = (s) => stopProgram(p, s);
        p.on('error', (e) => {
          process.stderr.write(`sam-heavy: ${e.message}\n`);
          res(127);
        });
        p.on('close', (code, sig) => res(code ?? 128 + (sig ? constants.signals[sig] : 0)));
      }),
    { signal: abort.signal, onWait: (n) => process.stderr.write(`sam-heavy: waiting, ${n} job(s) ahead\n`) },
  ).catch(() => 130);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
