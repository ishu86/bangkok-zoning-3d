import { describe, expect, it } from 'vitest';
import { ordinancesTouching, shapesOf } from './ordinance-hits';
import type { Vec2 } from '../engine/types';

const square = (x: number, y: number, size: number): Vec2[] => [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
const feature = (ring: Vec2[]): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } });
const shapes = shapesOf({ type: 'FeatureCollection', features: [feature(square(0, 0, 10)), feature(square(20, 0, 10))] });

describe('ordinancesTouching', () => {
  it('finds a plot inside, crossing and containing an area, and none far away', () => {
    expect(ordinancesTouching(shapes, square(2, 2, 2))).toEqual([0]);
    expect(ordinancesTouching(shapes, square(8, 8, 5))).toEqual([0]);
    expect(ordinancesTouching(shapes, square(-5, -5, 40))).toEqual([0, 1]);
    expect(ordinancesTouching(shapes, square(12, 2, 4))).toEqual([]);
    expect(ordinancesTouching(shapes, null)).toEqual([]);
  });
});
