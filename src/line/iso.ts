import type { Ring, Vec2 } from '../engine/types';

const COS_30 = Math.sqrt(3) / 2;
const CREASE_TURN_RAD = (30 * Math.PI) / 180;

export const project = (x: number, y: number, z: number): Vec2 => [(x - y) * COS_30, (x + y) * 0.5 - z];

export function signedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    sum += ax * by - bx * ay;
  }
  return sum / 2;
}

export function facesViewer(a: Vec2, b: Vec2, counterClockwise: boolean): boolean {
  const sign = counterClockwise ? 1 : -1;
  return ((b[1] - a[1]) - (b[0] - a[0])) * sign > 0;
}

const fmt = (point: Vec2) => point[0].toFixed(1) + ',' + point[1].toFixed(1);

export const ringPath = (ring: Ring, z: number) =>
  ring.length ? 'M' + ring.map(([x, y]) => fmt(project(x, y, z))).join('L') + 'Z' : '';

export function wallPaths(ring: Ring, z0: number, z1: number): { fill: string; crease: string } {
  const count = ring.length;
  const counterClockwise = signedArea(ring) > 0;
  const visible = ring.map((a, i) => facesViewer(a, ring[(i + 1) % count], counterClockwise));
  let fill = '';
  let crease = '';
  for (let i = 0; i < count; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % count];
    if (visible[i]) {
      const corners = [project(a[0], a[1], z0), project(b[0], b[1], z0), project(b[0], b[1], z1), project(a[0], a[1], z1)];
      fill += 'M' + corners.map(fmt).join('L') + 'Z';
      crease += 'M' + fmt(corners[0]) + 'L' + fmt(corners[1]);
    }
    const before = ring[(i - 1 + count) % count];
    const wasVisible = visible[(i - 1 + count) % count];
    if (!wasVisible && !visible[i]) continue;
    const incoming = Math.atan2(a[1] - before[1], a[0] - before[0]);
    const outgoing = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const turn = Math.abs(Math.atan2(Math.sin(outgoing - incoming), Math.cos(outgoing - incoming)));
    if (wasVisible !== visible[i] || turn > CREASE_TURN_RAD) {
      crease += 'M' + fmt(project(a[0], a[1], z0)) + 'L' + fmt(project(a[0], a[1], z1));
    }
  }
  return { fill, crease };
}
