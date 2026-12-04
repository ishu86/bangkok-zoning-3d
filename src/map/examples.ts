import type { BuildingType, Vec2 } from '../engine/types';
import { DEMO_PLOT_LONLAT, DEMO_ROAD_EDGE, DEMO_ROAD_WIDTH_M } from './demo';

export interface Example {
  id: string;
  label: string;
  ring: Vec2[];
  roadEdge: number;
  roadWidthM: number;
  buildingType: BuildingType;
}

export const EXAMPLES: Example[] = [
  {
    id: 'thoet-damri',
    label: 'Thoet Damri · plain ย.8',
    ring: DEMO_PLOT_LONLAT,
    roadEdge: DEMO_ROAD_EDGE,
    roadWidthM: DEMO_ROAD_WIDTH_M,
    buildingType: 'condo',
  },
  {
    id: 'wat-arun',
    label: 'Wat Arun · 16 m height cap',
    ring: [
      [100.491135, 13.738065],
      [100.4914, 13.737869],
      [100.49159, 13.738112],
      [100.491325, 13.738308],
    ],
    roadEdge: 0,
    roadWidthM: 16,
    buildingType: 'condo',
  },
  {
    id: 'riverside',
    label: 'Riverside · Chao Phraya bands',
    ring: [
      [100.495709, 13.690675],
      [100.495553, 13.690497],
      [100.495906, 13.690207],
      [100.496062, 13.690385],
    ],
    roadEdge: 0,
    roadWidthM: 8,
    buildingType: 'condo',
  },
  {
    id: 'chitralada',
    label: 'Chitralada · no condo allowed',
    ring: [
      [100.505288, 13.768547],
      [100.505503, 13.7683],
      [100.505743, 13.768498],
      [100.505528, 13.768744],
    ],
    roadEdge: 0,
    roadWidthM: 12,
    buildingType: 'condo',
  },
];

let applyExample: ((example: Example) => void) | null = null;

export function bindExamples(apply: (example: Example) => void) {
  applyExample = apply;
}

export function goToExample(id: string) {
  const example = EXAMPLES.find((candidate) => candidate.id === id);
  if (example) applyExample?.(example);
}
