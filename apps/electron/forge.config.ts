import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';
import { scrubApp, stageApp } from './scripts/stage-app';

/** Vite's output is the app; stageApp adds the runtime dependencies. */
function packagerIgnore(file: string): boolean {
  if (!file || file === '/package.json' || file === '/.vite') return false;
  return !/^\/\.vite\/(build|renderer)(\/|$)/.test(file);
}

const config: ForgeConfig = {
  packagerConfig: {
    // Native modules, Remotion's renderer and the bundled binaries all need real files on disk.
    asar: false,
    prune: false,
    appBundleId: 'com.shubhamrasal.sam',
    appCategoryType: 'public.app-category.video',
    // The whisper.cpp libraries are built for macOS 14.
    extendInfo: { LSMinimumSystemVersion: '14.0' },
    icon: path.resolve(__dirname, 'assets/icon'),
    extraResource: [
      path.resolve(__dirname, 'assets'),
      path.resolve(__dirname, '../../packages/mcp-server/dist/mcp-server.cjs'),
    ],
    ignore: packagerIgnore,
  },
  hooks: {
    packageAfterCopy: async (_config, buildPath, _electronVersion, platform, arch) => {
      await stageApp(buildPath, platform, arch);
    },
    postPackage: async (_config, { platform, outputPaths }) => {
      if (platform !== 'darwin') return;
      for (const dir of outputPaths) {
        const app = path.join(dir, 'SAM.app');
        scrubApp(path.join(app, 'Contents/Resources'));
        // Sign last: Apple silicon refuses to run a bundle whose signature doesn't match its contents.
        execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
      }
    },
  },
  makers: [
    new MakerSquirrel({
      setupIcon: path.resolve(__dirname, 'assets/icon.ico'),
    }),
    new MakerZIP({}, ['darwin']),
    new MakerRpm({}),
    new MakerDeb({}),
  ],
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.ts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.ts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.ts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: false, // would ask for the Keychain; Sam stores no cookies
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: false,
      [FuseV1Options.OnlyLoadAppFromAsar]: false,
    }),
  ],
};

export default config;
