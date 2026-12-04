import { describe, expect, it } from 'vitest';
import { parseArea, raiNganWah } from './format';

describe('area units', () => {
  it('converts m² to rai-ngan-wah', () => {
    expect(raiNganWah(2560)).toBe('1-2-40');
    expect(raiNganWah(1600)).toBe('1-0-0');
    expect(raiNganWah(0)).toBe('0-0-0');
  });
  it('parses m² and rai-ngan-wah', () => {
    expect(parseArea('2,560')).toBe(2560);
    expect(parseArea('1-2-40')).toBe(2560);
    expect(parseArea('2400 m²')).toBe(2400);
    expect(parseArea('abc')).toBeNull();
    expect(parseArea('')).toBeNull();
    expect(parseArea('0-0-0')).toBeNull();
  });
});
