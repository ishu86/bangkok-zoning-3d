import type { BuildingType, HeightRoadMode, Regime, Vec2 } from '../engine/types';
import { DEMO_PLOT_LONLAT, DEMO_ROAD_EDGE, DEMO_ROAD_WIDTH_M } from '../map/demo';

export type Tab = 'design' | 'checks' | 'rules';

export const DEFAULT_ROAD_WIDTH_M = 12;

export interface AppState {
  plot: Vec2[] | null;
  roadWidths: Record<number, number>;
  autoPickedEdge: number | null;
  buildingType: BuildingType;
  farBonusPct: number;
  heightRoadMode: HeightRoadMode;
  roadContinuous: boolean;
  nearStation: boolean;
  tab: Tab;
  selectedRegime: Regime | null;
  selectedDesign: string | null;
  showZones: boolean;
  showOrdinances: boolean;
  deedAreaM2: number | null;
  viewMode: 'map' | 'line';
}

export function createState(): AppState {
  return {
    plot: DEMO_PLOT_LONLAT.map((p) => [...p] as Vec2),
    roadWidths: { [DEMO_ROAD_EDGE]: DEMO_ROAD_WIDTH_M },
    autoPickedEdge: null,
    buildingType: 'condo',
    farBonusPct: 0,
    heightRoadMode: 'nearest',
    roadContinuous: true,
    nearStation: false,
    tab: 'design',
    selectedRegime: null,
    selectedDesign: null,
    showZones: true,
    showOrdinances: true,
    deedAreaM2: null,
    viewMode: 'map',
  };
}
