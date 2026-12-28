import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@logic': path.resolve(repoRoot, 'logic'),
      '@logic/caps': path.resolve(repoRoot, 'logic/caps.ts'),
      '@logic/errors': path.resolve(repoRoot, 'logic/errors.ts'),
      '@logic/types': path.resolve(repoRoot, 'logic/types.ts'),
      '@logic/plan': path.resolve(repoRoot, 'logic/plan.ts'),
      '@logic/sweep': path.resolve(repoRoot, 'logic/sweep.ts'),
    },
  },
  test: {
    include: ['tests/property/**/*.spec.ts'],
    environment: 'node',
    watch: false,
  },
});
