import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // Read the shared root .env only to learn which port the API listens on.
  const env = loadEnv(mode, fileURLToPath(new URL('..', import.meta.url)), '');
  const apiPort = env.API_PORT || '3000';

  return {
    plugins: [react()],
    server: {
      port: 5173,
      strictPort: true,
      // The browser only ever talks to this origin; /api is forwarded to Express.
      // Same origin means the session cookie works with no CORS setup.
      proxy: { '/api': `http://localhost:${apiPort}` },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      // `npm test` runs with --coverage: a table in the terminal, and pages in coverage/.
      coverage: {
        provider: 'v8',
        // Every source file counts, including ones no test touches (they show as 0%).
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/*.d.ts'],
        reporter: ['text', 'html'],
      },
    },
  };
});
