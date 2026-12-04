import { describe, expect, it } from 'vitest';
import type { Ring } from '../engine/types';
import { facesViewer, project, signedArea, wallPaths } from './iso';

const square: Ring = [[0, 0], [10, 0], [10, 10], [0, 10]];

describe('iso', () => {
  it('raises a point by its height', () => {
    expect(project(3, 4, 5)[1]).toBe(project(3, 4, 0)[1] - 5);
  });

  it('shows the two walls that face the viewer, whatever the winding', () => {
    const clockwise = [...square].reverse();
    for (const ring of [square, clockwise]) {
      const ccw = signedArea(ring) > 0;
      const visibleEdges = ring.filter((a, i) => facesViewer(a, ring[(i + 1) % ring.length], ccw));
      expect(visibleEdges).toHaveLength(2);
      expect(wallPaths(ring, 0, 3).fill.split('Z').filter(Boolean)).toHaveLength(2);
    }
  });
});
