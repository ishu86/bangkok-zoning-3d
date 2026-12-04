export type Vec2 = [number, number];
export type Ring = Vec2[];
export type Polygon = Ring[];
export type MultiPoly = Polygon[];

export type BuildingType = 'condo' | 'office' | 'hotel';
export type Regime = 'standard' | 'highrise';
export type HeightRoadMode = 'nearest' | 'wider';
export type SourceStatus = 'law' | 'official' | 'inference' | 'assumption';

export interface Source {
  label: string;
  url?: string;
}

export interface RoadFrontage {
  edge: number;
  widthM: number;
}

export interface ZoneInfo {
  code: string;
  subzone: string;
  far: number;
  osrPct: number;
  ordinances: string[];
}

export interface SiteInput {
  plot: Ring;
  roads: RoadFrontage[];
  buildingType: BuildingType;
  zone: ZoneInfo;
  farBonusPct: number;
  heightRoadMode: HeightRoadMode;
  roadContinuous: boolean;
  nearStation: boolean;
  ordinances?: OrdinanceRule[];
}

export interface OrdinanceRule {
  id: string;
  name: string;
  site: string;
  year: string;
  area: MultiPoly;
  maxHeightM: number | null;
  bannedUses: BuildingType[];
  maxGfaM2: number | null;
  maxGfaByUse?: Partial<Record<BuildingType, number>>;
  clauses: { height?: string; ban?: string; gfa?: string };
  notes: string[];
  sources: Source[];
  status: SourceStatus;
}

export interface OrdinanceAreaHit {
  code: string;
  site: string;
  urls: string[];
  area: MultiPoly;
}

export interface RuleValue {
  id: string;
  title: string;
  value: string;
  detail?: string;
  sources: Source[];
  status: SourceStatus;
  appliesTo: Regime | 'both';
  plain?: string;
}

export interface Check {
  id: string;
  label: string;
  pass: boolean | null;
  actual: string;
  limit: string;
  sources: Source[];
  plain?: string;
}

export interface EdgeSetback {
  edge: number;
  distanceM: number;
  kind: 'road' | 'side';
  ruleId: string;
}

export type RuleStep = 'plot' | 'gaps' | 'height' | 'special';

export interface EnvelopeStage {
  base: MultiPoly;
  baseAreaM2: number;
  maxHeightM: number;
  heightAt(p: Vec2): number;
}

export interface RegimeEnvelope {
  regime: Regime;
  allowed: boolean;
  reason?: string;
  setbacks: EdgeSetback[];
  base: MultiPoly;
  baseAreaM2: number;
  maxHeightM: number;
  maxGfaM2: number;
  useCapM2: number;
  sectionAt(z: number): MultiPoly;
  heightAt(p: Vec2): number;
  stage(step: RuleStep): EnvelopeStage;
}

export interface Analysis {
  input: SiteInput;
  ok: boolean;
  errors: string[];
  warnings: string[];
  plotAreaM2: number;
  farLimit: number;
  maxGfaM2: number;
  rules: RuleValue[];
  gates: Check[];
  envelopes: RegimeEnvelope[];
  ordinanceKeepOut: MultiPoly;
  ordinanceGfaCapM2: number;
}

export type FloorUse = 'residential' | 'office' | 'hotel' | 'parking' | 'lobby';

export interface Floor {
  level: number;
  z0: number;
  heightM: number;
  use: FloorUse;
  footprint: MultiPoly;
  areaM2: number;
}

export interface Design {
  id: 'slab' | 'podium-tower';
  name: string;
  regime: Regime;
  feasible: boolean;
  note?: string;
  floors: Floor[];
  gfaM2: number;
  gfaByUse: Partial<Record<FloorUse, number>>;
  heightM: number;
  footprintM2: number;
  openSpaceM2: number;
  units?: number;
  rooms?: number;
  parkingRequired: number;
  parkingProvided: number;
  checks: Check[];
}
