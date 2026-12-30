import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['tests/setup.ts'],
    // Le service de synchronisation est testé hors de Cloudflare.
    alias: { 'cloudflare:workers': new URL('./tests/workers-shim.ts', import.meta.url).pathname },
  },
});
