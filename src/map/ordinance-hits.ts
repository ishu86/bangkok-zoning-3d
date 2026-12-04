import type { Vec2 } from '../engine/types';

type Box = [west: number, south: number, east: number, north: number];
type Polygon = Vec2[][];

export interface OrdinanceShape {
  index: number;
  box: Box;
  polygons: Polygon[];
}

const boxOf = (points: Vec2[]): Box => {
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
};

const boxesOverlap = (a: Box, b: Box) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

function insideRings(point: Vec2, rings: Vec2[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

const side = (a: Vec2, b: Vec2, c: Vec2) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));

const segmentsCross = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

function polygonTouches(polygon: Polygon, plot: Vec2[], plotBox: Box): boolean {
  if (plot.some((corner) => insideRings(corner, polygon))) return true;
  const inPlot = (point: Vec2) => insideRings(point, [plot]);
  for (const ring of polygon) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      if (!boxesOverlap([Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], plotBox)) continue;
      if (inPlot(a)) return true;
      for (let k = 0; k < plot.length; k++) if (segmentsCross(a, b, plot[k], plot[(k + 1) % plot.length])) return true;
    }
  }
  return false;
}

export function shapesOf(collection: GeoJSON.FeatureCollection): OrdinanceShape[] {
  return collection.features.flatMap((feature, index) => {
    const { geometry } = feature;
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
    const rings = polygons.map((polygon) => polygon.map((ring) => ring.map((p) => [p[0], p[1]] as Vec2)));
    return rings.length ? [{ index, box: boxOf(rings.flatMap((polygon) => polygon[0])), polygons: rings }] : [];
  });
}

export function ordinancesTouching(shapes: OrdinanceShape[], plot: Vec2[] | null): number[] {
  if (!plot || plot.length < 3) return [];
  const plotBox = boxOf(plot);
  return shapes.filter((shape) => boxesOverlap(shape.box, plotBox) && shape.polygons.some((polygon) => polygonTouches(polygon, plot, plotBox))).map((shape) => shape.index);
}
