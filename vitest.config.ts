import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Only the committed suite. The testbotpro scratch dir (.testbotpro/work)
    // holds generated tests that resolve via an internal @subject alias and are
    // run by `testbotpro judge`, not by `npm test`.
    include: ['tests/**/*.test.ts'],
  },
});
