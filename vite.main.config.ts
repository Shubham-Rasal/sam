import { defineConfig } from 'vite';
import { builtinModules } from 'node:module';

// https://vitejs.dev/config
export default defineConfig({
  build: {
    rollupOptions: {
      external: [
        // Node.js built-in modules
        ...builtinModules,
        ...builtinModules.map(m => `node:${m}`),
        // Electron
        'electron',
        // Native modules that cannot be bundled
        'better-sqlite3',
        // whisper.cpp Node addon (prebuilt .node binaries, Metal/GPU paths)
        '@kutalia/whisper-node-addon',
        // Transformers.js and its dependencies (uses ONNX native bindings)
        '@xenova/transformers',
        'onnxruntime-node',
        'onnxruntime-web',
        'sharp',
      ],
    },
    // Preserve module structure for native modules
    commonjsOptions: {
      ignoreDynamicRequires: true,
    },
  },
  resolve: {
    // Ensure Node.js resolution for main process
    conditions: ['node'],
  },
});
