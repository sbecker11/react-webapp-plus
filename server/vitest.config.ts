import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Test files share one PostgreSQL test database, so they must not run in parallel.
    fileParallelism: false,
  },
});
