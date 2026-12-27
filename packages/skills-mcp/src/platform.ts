/** What differs between macOS, Windows and Linux: where programs are, how they are started and stopped, how to install them. */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, win32 } from 'node:path';

/** The computer Sam runs on. Passed in, so a test can describe another one. */
export interface System {
  platform: NodeJS.Platform;
  arch: string;
  env: NodeJS.ProcessEnv;
  home: string;
  samHome: string;
  exists: (path: string) => boolean;
  read: (path: string) => string;
}

const home = homedir();
export const HOST: System = {
  platform: process.platform,
  arch: process.arch,
  env: process.env,
  home,
  samHome: process.env.SAM_HOME ?? (process.platform === 'win32' ? win32 : posix).join(home, '.sam'),
  exists: existsSync,
  read: (p) => readFileSync(p, 'utf8'),
};

const paths = (sys: System) => (sys.platform === 'win32' ? win32 : posix);
/** Windows calls it Path, and a copied environment is case sensitive. */
const pathKey = (sys: System) => Object.keys(sys.env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';

/** Where installers put programs that an already running agent does not have on its PATH yet. */
function extraDirs(sys: System): string[] {
  const { join } = paths(sys);
  const own = join(sys.samHome, 'bin');
  if (sys.platform === 'win32') {
    const { LOCALAPPDATA, APPDATA } = sys.env;
    return [
      own,
      ...(LOCALAPPDATA ? [join(LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')] : []),
      ...(APPDATA ? [join(APPDATA, 'npm')] : []),
      join(sys.home, 'scoop', 'shims'),
    ];
  }
  if (sys.platform === 'darwin') return [own, '/opt/homebrew/bin', '/usr/local/bin'];
  return [own, '/usr/local/bin', join(sys.home, '.local', 'bin'), '/home/linuxbrew/.linuxbrew/bin'];
}

const searchDirs = (sys: System) => [
  ...(sys.env[pathKey(sys)] ?? '').split(paths(sys).delimiter).map((d) => (sys.platform === 'win32' ? d.replace(/^"|"$/g, '') : d)).filter(Boolean),
  ...extraDirs(sys),
];

/** Full path of a program, or undefined. On Windows npm also leaves a shell script with no extension, which cannot be started there. */
export function findProgram(name: string, sys: System = HOST): string | undefined {
  const names = sys.platform === 'win32' ? ['.exe', '.cmd', '.bat'].map((x) => name + x) : [name];
  for (const dir of searchDirs(sys)) {
    for (const n of names) {
      const f = paths(sys).join(dir, n);
      if (sys.exists(f)) return f;
    }
  }
  return undefined;
}

/**
 * How to start a program without a shell. Windows cannot start npm's .cmd files that way, and a shell would
 * reinterpret file names, so the script that the .cmd points at is given to Node instead.
 */
export function launch(file: string, sys: System = HOST): { cmd: string; args: string[] } {
  if (/\.[cm]?js$/i.test(file)) return { cmd: process.execPath, args: [file] };
  if (sys.platform !== 'win32' || !/\.(cmd|bat)$/i.test(file)) return { cmd: file, args: [] };
  const script = sys.read(file).match(/"%(?:~dp0|dp0%)\\?([^"%]+\.[cm]?js)"/i)?.[1];
  if (!script) throw new Error(`Sam cannot start ${file}. Set the matching SAM_ variable (such as SAM_HYPERFRAMES) to its .exe or .js file.`);
  return { cmd: process.execPath, args: [win32.join(win32.dirname(file), script)] };
}

/** The environment for programs Sam starts: they look for ffmpeg on the PATH themselves. */
export function childEnv(sys: System = HOST): NodeJS.ProcessEnv {
  return { ...sys.env, [pathKey(sys)]: searchDirs(sys).join(paths(sys).delimiter) };
}

/** Stop a program. On Windows a signal ends only the program itself and leaves the ffmpeg or Chrome it started. */
export function stop(p: ChildProcess, signal: NodeJS.Signals = 'SIGTERM'): void {
  if (process.platform !== 'win32' || p.pid === undefined) {
    p.kill(signal);
    return;
  }
  spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => p.kill());
}

export function chromePaths(sys: System = HOST): string[] {
  if (sys.platform === 'darwin') return ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  if (sys.platform === 'win32') {
    const roots = [sys.env.ProgramFiles, sys.env['ProgramFiles(x86)'], sys.env.LOCALAPPDATA].filter((d): d is string => !!d);
    return [['Google', 'Chrome', 'Application', 'chrome.exe'], ['Microsoft', 'Edge', 'Application', 'msedge.exe']].flatMap((app) => roots.map((r) => win32.join(r, ...app)));
  }
  return ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map((n) => findProgram(n, sys)).filter((f): f is string => !!f);
}

/** The folder a person's own videos go in. */
export const videosDir = (sys: System = HOST) => paths(sys).join(sys.home, sys.platform === 'darwin' ? 'Movies' : 'Videos');

const WHISPER = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/';
/** Ready-made whisper.cpp (1.9.6), for systems without a package. install.sh has the Linux ones too. */
export const WHISPER_BUILDS: Record<string, { file: string; sha256: string }> = {
  'linux-x64': { file: 'whisper-bin-ubuntu-x64.tar.gz', sha256: 'a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd' },
  'linux-arm64': { file: 'whisper-bin-ubuntu-arm64.tar.gz', sha256: 'da2e86ac058e1db0281167355428665b82c0d92e4506d186a3894bec55ceefef' },
  'win32-x64': { file: 'whisper-bin-x64.zip', sha256: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b' },
  'win32-arm64': { file: 'whisper-bin-win-cpu-arm64.zip', sha256: '4e522946827dcbc517d3cd7ee8d6cfe760e8143076924ac8513622694aa3ccfd' },
};
const MODEL = 'ggml-large-v3-turbo-q5_0.bin';
const MODEL_URL = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/${MODEL}`;

/** The command that installs each thing on this computer. Windows commands are for PowerShell. */
export function installCommands(sys: System = HOST): Record<'ffmpeg' | 'whisper' | 'model' | 'hyperframes' | 'python', string> {
  const { join } = paths(sys);
  const bin = join(sys.samHome, 'bin'), models = join(sys.samHome, 'models');
  const build = WHISPER_BUILDS[`${sys.platform}-${sys.arch}`];
  const noBuild = 'build whisper.cpp from https://github.com/ggml-org/whisper.cpp and put whisper-cli on the PATH';
  const hyperframes = 'npm install -g hyperframes';
  const model = `mkdir -p "${models}" && curl -L -o "${join(models, MODEL)}" ${MODEL_URL}`;
  if (sys.platform === 'win32') {
    const folder = (d: string) => `New-Item -ItemType Directory -Force "${d}" | Out-Null`;
    return {
      ffmpeg: 'winget install --id Gyan.FFmpeg -e',
      whisper: build
        ? `${folder(bin)}; curl.exe -L -o "$env:TEMP\\sam-whisper.zip" ${WHISPER}${build.file}; if ((Get-FileHash "$env:TEMP\\sam-whisper.zip").Hash -ne "${build.sha256}") { throw "The download is damaged" }; Expand-Archive "$env:TEMP\\sam-whisper.zip" "$env:TEMP\\sam-whisper" -Force; Copy-Item "$env:TEMP\\sam-whisper\\*\\*" "${bin}" -Recurse -Force`
        : noBuild,
      model: `${folder(models)}; curl.exe -L -o "${join(models, MODEL)}" ${MODEL_URL}`,
      hyperframes,
      python: 'winget install --id Python.Python.3.13 -e',
    };
  }
  // Homebrew is the normal way on a Mac, and some people have it on Linux.
  if (sys.platform === 'darwin' || findProgram('brew', sys)) return { ffmpeg: 'brew install ffmpeg', whisper: 'brew install whisper-cpp', model, hyperframes, python: 'brew install python' };
  const manager = (['apt-get', 'dnf', 'pacman'] as const).find((m) => findProgram(m, sys));
  const get = { 'apt-get': 'sudo apt-get install -y', dnf: 'sudo dnf install -y', pacman: 'sudo pacman -S --needed' };
  const pkg = (name: string) => (manager ? `${get[manager]} ${name}` : `install ${name} with your package manager`);
  return {
    // Fedora's own ffmpeg-free cannot write H.264.
    ffmpeg: manager === 'dnf' ? `${pkg('ffmpeg --allowerasing')}   (from RPM Fusion: https://rpmfusion.org/Configuration)` : pkg('ffmpeg'),
    whisper: build
      ? `mkdir -p "${bin}" && curl -fL -o /tmp/sam-whisper.tar.gz ${WHISPER}${build.file} && echo "${build.sha256}  /tmp/sam-whisper.tar.gz" | sha256sum -c && tar -xzf /tmp/sam-whisper.tar.gz -C "${bin}" --strip-components=1`
      : noBuild,
    model,
    hyperframes,
    python: pkg(manager === 'pacman' ? 'python' : 'python3'),
  };
}
