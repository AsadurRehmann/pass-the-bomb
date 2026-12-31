import { defineConfig } from 'vitest/config';

// The tasks are tested too, and the web app's React is Preact (see web/vite.config.ts).
export default defineConfig({
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: { alias: { react: 'preact/compat' } },
});
