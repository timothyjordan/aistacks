/**
 * Cross-package contract test: ensures the CLI's 12-primitive taxonomy
 * (`cli/src/stack/primitives.ts`) stays in exact parity with the site's
 * canonical source of truth (`src/lib/taxonomy.ts`).
 */
import { describe, it, expect } from 'vitest';
import {
  PRIMITIVES as SITE_PRIMITIVES,
  PRIMITIVE_KEYS as SITE_PRIMITIVE_KEYS,
} from '../src/lib/taxonomy.ts';
import {
  PRIMITIVES as CLI_PRIMITIVES,
  PRIMITIVE_KEYS as CLI_PRIMITIVE_KEYS,
} from '../cli/src/stack/primitives.ts';

describe('site <-> cli primitive taxonomy parity', () => {
  it('defines the exact same 12 primitive keys in canonical order', () => {
    expect(SITE_PRIMITIVE_KEYS).toHaveLength(12);
    expect(CLI_PRIMITIVE_KEYS).toEqual(SITE_PRIMITIVE_KEYS);
  });

  it('keeps key, num, and label identical across every primitive', () => {
    expect(CLI_PRIMITIVES).toHaveLength(SITE_PRIMITIVES.length);
    const expected = SITE_PRIMITIVES.map(({ key, num, label }) => ({ key, num, label }));
    expect(CLI_PRIMITIVES).toEqual(expected);
  });
});
