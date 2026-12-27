/**
 * How Sam finds, starts and installs programs on each system, checked from any of them.
 *
 *   npx tsx test/platform.ts
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, win32 } from 'node:path';
import { childEnv, chromePaths, findProgram, installCommands, launch, videosDir, WHISPER_BUILDS, type System } from '../src/platform.js';

let failures = 0;
const ok = (cond: unknown, msg: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!cond) failures++;
};
const same = (a: unknown, b: unknown, msg: string) => ok(JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a) === JSON.stringify(b) ? msg : `${msg}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);

const NPM_CMD = '@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\hyperframes\\bin\\hyperframes.mjs" %*\r\n';
const PNPM_CMD = '@SETLOCAL\r\n@IF EXIST "%~dp0\\node.exe" (\r\n  "%~dp0\\node.exe"  "%~dp0\\global\\5\\node_modules\\hyperframes\\bin\\hyperframes.mjs" %*\r\n) ELSE (\r\n  node  "%~dp0\\global\\5\\node_modules\\hyperframes\\bin\\hyperframes.mjs" %*\r\n)\r\n';

const system = (platform: NodeJS.Platform, env: NodeJS.ProcessEnv, files: Record<string, string>, arch = 'x64'): System => {
  const home = platform === 'win32' ? 'C:\\Users\\Ana Li' : platform === 'darwin' ? '/Users/ana' : '/home/ana';
  return { platform, arch, env, home, samHome: platform === 'win32' ? `${home}\\.sam` : `${home}/.sam`, exists: (p) => p in files, read: (p) => files[p] };
};

// ---------------------------------------------------------------- Windows
const npm = 'C:\\Users\\Ana Li\\AppData\\Roaming\\npm';
const win = system('win32', { Path: `"C:\\ffmpeg\\bin";C:\\Windows\\System32;${npm}`, LOCALAPPDATA: 'C:\\Users\\Ana Li\\AppData\\Local', ProgramFiles: 'C:\\Program Files' }, {
  'C:\\ffmpeg\\bin\\ffmpeg.exe': '',
  [`${npm}\\hyperframes`]: '#!/bin/sh',
  [`${npm}\\hyperframes.cmd`]: NPM_CMD,
  'C:\\Users\\Ana Li\\.sam\\bin\\whisper-cli.exe': '',
  'C:\\Users\\Ana Li\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffprobe.exe': '',
});
same(findProgram('ffmpeg', win), 'C:\\ffmpeg\\bin\\ffmpeg.exe', 'Windows: finds an .exe in a quoted PATH folder with a drive letter');
same(findProgram('ffprobe', win), 'C:\\Users\\Ana Li\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffprobe.exe', 'Windows: finds what winget just installed');
same(findProgram('whisper-cli', win), 'C:\\Users\\Ana Li\\.sam\\bin\\whisper-cli.exe', "Windows: finds Sam's own whisper");
same(findProgram('hyperframes', win), `${npm}\\hyperframes.cmd`, "Windows: takes npm's .cmd, not the shell script beside it");
same(findProgram('nothing', win), undefined, 'Windows: a missing program is missing');
same(launch(`${npm}\\hyperframes.cmd`, win), { cmd: process.execPath, args: [`${npm}\\node_modules\\hyperframes\\bin\\hyperframes.mjs`] }, "Windows: starts npm's .cmd through Node");
const pnpm = system('win32', {}, { 'C:\\pnpm\\hyperframes.cmd': PNPM_CMD });
same(launch('C:\\pnpm\\hyperframes.cmd', pnpm).args, ['C:\\pnpm\\global\\5\\node_modules\\hyperframes\\bin\\hyperframes.mjs'], "Windows: starts pnpm's .cmd through Node");
same(launch('C:\\ffmpeg\\bin\\ffmpeg.exe', win), { cmd: 'C:\\ffmpeg\\bin\\ffmpeg.exe', args: [] }, 'Windows: starts an .exe directly');
let refused = '';
try { launch('C:\\x\\odd.cmd', system('win32', {}, { 'C:\\x\\odd.cmd': '@echo off\r\necho hi' })); } catch (e: any) { refused = e.message; }
ok(refused.includes('odd.cmd'), 'Windows: names a .cmd it cannot start');
const env = childEnv(win);
ok(Object.keys(env).filter((k) => k.toLowerCase() === 'path').length === 1 && env.Path!.split(win32.delimiter).includes('C:\\Users\\Ana Li\\.sam\\bin'), 'Windows: programs Sam starts get one PATH, with the extra folders');
ok(chromePaths(win).includes('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'), 'Windows: looks for Chrome in Program Files');
same(videosDir(win), 'C:\\Users\\Ana Li\\Videos', 'Windows: projects go in Videos');
const wi = installCommands(win);
ok(wi.ffmpeg.startsWith('winget ') && wi.python.startsWith('winget ') && wi.whisper.includes(WHISPER_BUILDS['win32-x64'].sha256), 'Windows: install commands use winget and a checked download');
ok(!/brew|mkdir -p|apt/.test(Object.values(wi).join()), 'Windows: no Mac or Linux commands');

// ---------------------------------------------------------------- Linux and macOS
const linux = system('linux', { PATH: '/usr/bin:/bin' }, { '/usr/bin/ffmpeg': '', '/usr/bin/apt-get': '', '/usr/bin/chromium-browser': '', '/home/ana/.sam/bin/whisper-cli': '' }, 'arm64');
same(findProgram('ffmpeg', linux), '/usr/bin/ffmpeg', 'Linux: finds a program on the PATH');
same(findProgram('whisper-cli', linux), '/home/ana/.sam/bin/whisper-cli', "Linux: finds Sam's own whisper");
same(chromePaths(linux), ['/usr/bin/chromium-browser'], 'Linux: finds Chromium');
const li = installCommands(linux);
ok(li.ffmpeg === 'sudo apt-get install -y ffmpeg' && li.whisper.includes('ubuntu-arm64') && !/brew/.test(Object.values(li).join()), 'Linux: install commands use apt and the right whisper build');
ok(installCommands(system('linux', { PATH: '/usr/bin' }, { '/usr/bin/dnf': '' })).ffmpeg.includes('RPM Fusion'), "Fedora: says where the full ffmpeg comes from");
ok(installCommands(system('linux', { PATH: '/usr/bin' }, {}, 'riscv64')).whisper.startsWith('build whisper.cpp'), 'Linux: says to build whisper where there is no ready build');
const mac = system('darwin', { PATH: '/usr/bin' }, { '/opt/homebrew/bin/ffmpeg': '' });
same(findProgram('ffmpeg', mac), '/opt/homebrew/bin/ffmpeg', 'Mac: finds Homebrew programs that are not on the PATH');
same(installCommands(mac).whisper, 'brew install whisper-cpp', 'Mac: install commands use Homebrew');
same(videosDir(mac), '/Users/ana/Movies', 'Mac: projects go in Movies');

// ---------------------------------------------------------------- the real machine, and what is written down twice
const tmp = mkdtempSync(join(tmpdir(), 'sam platform '));
writeFileSync(join(tmp, 'say.mjs'), 'console.log(process.argv.slice(2).join("|"))');
const how = launch(join(tmp, 'say.mjs'));
same(execFileSync(how.cmd, [...how.args, 'a b', '50% & "c"'], { encoding: 'utf8' }).trim(), 'a b|50% & "c"', 'this computer: arguments arrive as they were written');
rmSync(tmp, { recursive: true, force: true });
const sh = readFileSync(join(import.meta.dirname, '../../../apps/site/public/install.sh'), 'utf8');
ok(['linux-x64', 'linux-arm64'].every((k) => sh.includes(WHISPER_BUILDS[k].sha256) && sh.includes(WHISPER_BUILDS[k].file)), 'install.sh has the same whisper builds');

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
