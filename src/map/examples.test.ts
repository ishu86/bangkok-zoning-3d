import { describe, expect, it } from 'vitest';
import { EXAMPLES } from './examples';

describe('EXAMPLES', () => {
  it('has unique ids and a road edge that exists on each ring', () => {
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length);
    for (const e of EXAMPLES) expect(e.roadEdge).toBeLessThan(e.ring.length);
  });
});
