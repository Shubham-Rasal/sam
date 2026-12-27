#!/usr/bin/env node
/** Starts the newest Sam on this computer: a downloaded update if there is one (update.ts), else this copy. */
import { pathToFileURL } from 'node:url';
import { ready, serverIn } from './update.js';

const update = ready();
let started = false;
if (update) {
  try {
    await import(pathToFileURL(serverIn(update)).href);
    started = true;
  } catch (e) {
    process.stderr.write(`sam: version ${update} did not start, using this one instead: ${(e as Error).message}\n`);
  }
}
if (!started) await import('./server.js');
