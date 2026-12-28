import { defineConfig } from 'vite';

export default defineConfig({ base: './', build: { rollupOptions: { input: ['index.html', 'gallery.html'] } },
  // Making a world takes about a second, and several on a busy machine. Loaded as they are, without Vite's module runner, the files run a third faster.
  test: { testTimeout: 30000, experimental: { viteModuleRunner: false } } });
