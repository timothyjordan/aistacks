import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The source uses NodeNext `.js` import specifiers that resolve to `.ts`
  // sources; map them so Vitest can load the modules directly.
  resolve: {
    extensionAlias: {
      '.js': ['.ts', '.js'],
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
