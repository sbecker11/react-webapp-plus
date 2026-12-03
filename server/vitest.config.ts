import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Test files share one PostgreSQL test database, so they must not run in parallel.
    fileParallelism: false,
    // `npm test` runs with --coverage: a table in the terminal, and pages in coverage/.
    coverage: {
      provider: 'v8',
      // Every source file counts, including ones no test touches (they show as 0%).
      include: ['src/**/*.ts'],
      reporter: ['text', 'html'],
    },
  },
});
