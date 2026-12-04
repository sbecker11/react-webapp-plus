import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Makes `npm run dev` open the app in the browser, but only once the API answers: opened
 * any sooner, the first page would report the API as unavailable. If the API has not
 * answered after ten seconds the page opens anyway, and says so itself.
 *
 * Vite does the opening, so its own setting applies: BROWSER=none switches it off.
 *
 * A page left open from the last run does not wait to be opened: it reloads the moment this
 * server is back, a second or so before the API is. Its /api requests are held until the
 * API answers (or the ten seconds are up) rather than failed, so that page does not report
 * an outage and the terminal shows no "http proxy error" for a start-up that went fine.
 */
function openWhenApiAnswers(apiUrl: string): Plugin {
  // Vite makes a new server when this file or .env changes. Open the browser once per run.
  const run = globalThis as { devBrowserOpened?: boolean };
  return {
    name: 'open-when-api-answers',
    apply: 'serve',
    configureServer(server) {
      const { httpServer } = server;
      if (server.config.mode === 'test' || run.devBrowserOpened || !httpServer) return;
      const apiAnswered = new Promise<void>((resolve) => {
        httpServer.once('listening', async () => {
          run.devBrowserOpened = true;
          const giveUpAt = Date.now() + 10_000;
          while (Date.now() < giveUpAt) {
            try {
              // Any answer will do, even "the database is down": the page can show that.
              await fetch(`${apiUrl}/api/health`, { signal: AbortSignal.timeout(1000) });
              break;
            } catch {
              await new Promise((wait) => setTimeout(wait, 250));
            }
          }
          resolve();
          server.openBrowser();
        });
      });
      // Added here, this runs before Vite's own proxy. After start-up it passes straight on,
      // so an API that stops later still shows up as a proxy error, as it should.
      server.middlewares.use('/api', (_req, _res, next) => void apiAnswered.then(() => next()));
    },
  };
}

/**
 * The shared root .env, with anything set in the shell taking priority. Read only to learn
 * ports.
 *
 * Not Vite's own loadEnv: that also takes NODE_ENV from the file. The file says
 * NODE_ENV=development, which is meant for the API, and with it `vite build` bundled
 * React's development build: nearly twice the size, and slower in the browser.
 */
function rootEnv(): Record<string, string | undefined> {
  let file: Record<string, string | undefined> = {};
  try {
    file = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'));
  } catch {
    // No .env yet: the defaults apply.
  }
  return { ...file, ...process.env };
}

export default defineConfig(() => {
  // Read the shared root .env only to learn which port the API listens on.
  const env = rootEnv();
  const apiPort = env.API_PORT || '3000';

  return {
    plugins: [react(), openWhenApiAnswers(`http://localhost:${apiPort}`)],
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
        provider: 'v8' as const,
        // Every source file counts, including ones no test touches (they show as 0%).
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/**/*.d.ts'],
        reporter: ['text', 'html'],
      },
    },
  };
});
