import type { BuildingType, Check, Source, SourceStatus } from './types';

export const SOURCES = {
  plan2013: { label: 'Bangkok Comprehensive Plan 2013', url: 'https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf' },
  planBonus: { label: 'Bangkok Plan 2013 ข้อ ๕๐-๕๗ (FAR bonus)', url: 'https://download.asa.or.th/03media/04law/cpa/BMA_LandUse_2556.pdf' },
  bma: { label: 'BMA Building Control Ordinance 2544', url: 'https://download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf' },
  mr55: { label: 'Ministerial Regulation 55 (2000)', url: 'https://yotathai.com/yotanews/rule55-buildinglaw' },
  mr33: { label: 'Ministerial Regulation 33 (1992)', url: 'https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf' },
  mr7: { label: 'Ministerial Regulation 7 (1974) ข้อ 2(12)', url: 'https://download.asa.or.th/03media/04law/cba/mr/mr17-07-upd64.pdf' },
  eia: {
    label: 'MNRE EIA notification B.E. 2566, annex item ๓๑',
    url: 'https://asa-files.sgp1.cdn.digitaloceanspaces.com/03media/04law/eqa/ma66-06.pdf',
  },
} satisfies Record<string, Source>;

const src = (base: Source, clause: string): Source => ({ ...base, label: `${base.label} ${clause}` });

export const CLEAR_SPACE_M = 2;
export const STANDARD_SIDE_SETBACK_M = 3;
export const HIGHRISE_SETBACK_M = 6;
export const HIGHRISE_MIN_HEIGHT_M = 23;
export const EXTRA_LARGE_GFA_M2 = 10000;
export const STANDARD_MAX_GFA_M2 = EXTRA_LARGE_GFA_M2 - 1;
export const HIGHRISE_MIN_FRONTAGE_M = 12;
export const HIGHRISE_MIN_ROAD_M = 10;
export const HIGHRISE_LARGE_ROAD_M = 18;
export const HIGHRISE_SMALL_ROAD_GFA_CAP_M2 = 30000;
export const MAX_FAR_BONUS_PCT = 20;
export const MIN_PLOT_AREA_M2 = 100;
export const MAX_PLOT_AREA_M2 = 200000;
export const MAX_ROAD_WIDTH_M = 100;
export const NARROW_ROAD_WARNING_M = 6;
export const MIN_EDGE_WARNING_M = 1;
export const PERMEABLE_SHARE_OF_OPEN_SPACE = 0.5;
export const STALL_GROSS_AREA_M2 = 30;
export const PARKING_NEEDS_ROAD_STALLS = 15;
export const PARKING_MIN_ROAD_M = 6;
export const CONDO_AVG_UNIT_M2 = 35;
export const CONDO_SALEABLE_SHARE = 0.75;
export const CONDO_HAS_UNIT_AT_LEAST_60_M2 = false;
export const CONDO_PARKING_GFA_M2_PER_STALL = 120;

export function frontSetbackM(roadWidthM: number): number {
  if (roadWidthM < 10) return Math.max(0, 6 - roadWidthM / 2);
  if (roadWidthM <= 20) return roadWidthM / 10;
  return 2;
}

export interface RuleBits {
  value: string;
  detail?: string;
  sources: Source[];
  status: SourceStatus;
}

export interface BuildingRules {
  openSpacePlotPct: number;
  openSpace: RuleBits;
  parking: RuleBits & { perUnit?: number; perGfaM2?: number };
  eia: RuleBits;
  useGate: RuleBits & { pass: boolean | null };
}

export const BUILDING_RULES: Record<BuildingType, BuildingRules> = {
  condo: {
    openSpacePlotPct: 30,
    openSpace: {
      value: '30% of plot',
      sources: [src(SOURCES.bma, 'ข้อ 52(1)'), src(SOURCES.mr33, 'ข้อ 6(1)')],
      status: 'law',
    },
    parking: {
      value: '1 per 120 m² of floor area excl. parking (round up); 1 per unit applies only if any unit is ≥ 60 m²',
      sources: [src(SOURCES.bma, 'ข้อ 83(3), 84(3), 84(16), 85')],
      status: 'law',
      perUnit: 1,
      perGfaM2: 120,
    },
    eia: {
      value: '≥ 80 units or ≥ 4,000 m²',
      sources: [SOURCES.eia],
      status: 'law',
    },
    useGate: {
      value: 'Not restricted in ย.8',
      sources: [src(SOURCES.plan2013, 'ข้อ ๑๕')],
      status: 'law',
      pass: true,
    },
  },
  office: {
    openSpacePlotPct: 10,
    openSpace: {
      value: '10% of plot',
      detail: '30% if any part is residential. Above FAR 2, plan OSR governs.',
      sources: [src(SOURCES.bma, 'ข้อ 52(2)'), src(SOURCES.mr33, 'ข้อ 6(2)')],
      status: 'law',
    },
    parking: {
      value: '1 per 60 m² of building area (from 300 m²)',
      detail: 'Overrides the 1 per 120 m² large-building ratio.',
      sources: [src(SOURCES.bma, 'ข้อ 83(6), 84(6), 84(16)')],
      status: 'law',
      perGfaM2: 60,
    },
    eia: {
      value: '≥ 23 m tall or ≥ 10,000 m²',
      detail: 'Flag only. Confirm item 27.3 with ONEP.',
      sources: [{ ...SOURCES.eia, label: SOURCES.eia.label.replace('item ๓๑', 'item 27.3') }],
      status: 'inference',
    },
    useGate: {
      value: 'Size-tiered by road width or station',
      detail: 'Counts the operating area (พื้นที่ประกอบการ: office plus lobby, not parking). ≤ 1,000 m² free; ≤ 2,000 m² road ≥ 12 m; ≤ 5,000 m² road ≥ 16 m; ≤ 10,000 m² road ≥ 30 m; each or within 500 m of a station; > 10,000 m² banned (inference)',
      sources: [src(SOURCES.plan2013, 'ข้อ ๑๕ (๑๒)')],
      status: 'law',
      pass: null,
    },
  },
  hotel: {
    openSpacePlotPct: 10,
    openSpace: {
      value: '10% of plot',
      detail: '30% if any part is residential.',
      sources: [src(SOURCES.bma, 'ข้อ 52(2)'), src(SOURCES.mr33, 'ข้อ 6(2)')],
      status: 'inference',
    },
    parking: {
      value: '10 for the first 30 rooms, +1 per 5 rooms to 100, +1 per 10 rooms above 100',
      detail: 'Large building (over 2,000 m²): the higher of 1 per 120 m² and the room count. Hall: 1 per 10 m².',
      sources: [src(SOURCES.bma, 'ข้อ 84(2), 84(16), 84(17), 85')],
      status: 'law',
      perGfaM2: 120,
    },
    eia: {
      value: '≥ 80 rooms or ≥ 4,000 m²',
      sources: [{ ...SOURCES.eia, label: SOURCES.eia.label.replace('item ๓๑', 'item ๓๐') }],
      status: 'law',
    },
    useGate: {
      value: '≤ 50 rooms any road; more needs road ≥ 16 m or station',
      sources: [src(SOURCES.plan2013, 'ข้อ ๑๕ (๘)')],
      status: 'law',
      pass: null,
    },
  },
};

export const rulesSources = {
  frontSetback: [src(SOURCES.bma, 'ข้อ 50'), src(SOURCES.mr55, 'ข้อ 41')],
  clearSpace: [src(SOURCES.bma, 'ข้อ 55')],
  sideStandard: [src(SOURCES.bma, 'ข้อ 54'), src(SOURCES.mr55, 'ข้อ 50')],
  highriseSetback: [src(SOURCES.mr33, 'ข้อ 3-4')],
  heightVsRoad: [src(SOURCES.bma, 'ข้อ 49'), src(SOURCES.mr55, 'ข้อ 44, 46')],
  highriseAccess: [src(SOURCES.mr33, 'ข้อ 2')],
  highriseDefinition: [src(SOURCES.mr33, 'ข้อ 1')],
  far: [src(SOURCES.plan2013, 'ข้อ ๑๕')],
  bonus: [SOURCES.planBonus],
  osr: [src(SOURCES.plan2013, 'ข้อ ๔, ๑๕')],
  stall: [src(SOURCES.bma, 'ข้อ 86, 88')],
  parkingRoad: [src(SOURCES.bma, 'ข้อ 90')],
  largeBuilding: [SOURCES.mr7],
  farCap: [src(SOURCES.mr33, 'ข้อ 5')],
};

const HOTEL_FREE_ROOMS = 50;
const HOTEL_MIN_ROAD_M = 16;
export const HOTEL_ROOM_M2 = 32;
export const HOTEL_ROOM_SHARE = 0.65;
const HOTEL_FREE_ROOMS_OPERATING_CAP_M2 = ((HOTEL_FREE_ROOMS + 1) * HOTEL_ROOM_M2) / HOTEL_ROOM_SHARE - 1;
const OFFICE_MAX_GFA_M2 = 10000;
const OFFICE_TIERS: { maxGfaM2: number; minRoadM: number }[] = [
  { maxGfaM2: 1000, minRoadM: 0 },
  { maxGfaM2: 2000, minRoadM: 12 },
  { maxGfaM2: 5000, minRoadM: 16 },
  { maxGfaM2: OFFICE_MAX_GFA_M2, minRoadM: 30 },
];

export function hotelParkingCars(rooms: number): number {
  if (rooms <= 30) return 10;
  if (rooms <= 100) return 10 + Math.ceil((rooms - 30) / 5);
  return 24 + Math.ceil((rooms - 100) / 10);
}

export const asciiDigits = (s: string) => s.replace(/[๐-๙]/g, (d) => String(d.charCodeAt(0) - 0x0e50));

const numberFormats = new Map<number, Intl.NumberFormat>();

const numberFormatFor = (digits: number) => {
  const cached = numberFormats.get(digits);
  if (cached) return cached;
  const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: digits });
  numberFormats.set(digits, format);
  return format;
};

export const fmtN = (n: number, digits = 0) => numberFormatFor(digits).format(Number(n.toFixed(digits)));

const hotelNeedsNoRoomCap = (maxRoadWidthM: number, nearStation: boolean) => maxRoadWidthM >= HOTEL_MIN_ROAD_M || nearStation;

export function maxGfaForUse(type: BuildingType, maxRoadWidthM: number, nearStation: boolean): number {
  if (type === 'hotel') return hotelNeedsNoRoomCap(maxRoadWidthM, nearStation) ? Infinity : HOTEL_FREE_ROOMS_OPERATING_CAP_M2;
  if (type !== 'office') return Infinity;
  if (nearStation) return OFFICE_MAX_GFA_M2;
  const tier = [...OFFICE_TIERS].reverse().find((t) => maxRoadWidthM >= t.minRoadM);
  return tier ? tier.maxGfaM2 : OFFICE_TIERS[0].maxGfaM2;
}

export function useGate(
  type: BuildingType,
  gfaM2: number | null,
  rooms: number | null,
  maxRoadWidthM: number,
  nearStation: boolean,
): Check {
  const rule = BUILDING_RULES[type].useGate;
  const base = { id: 'use-allowed', label: `${type} allowed in ย.8`, limit: rule.detail ?? rule.value, sources: rule.sources };
  const road = fmtN(maxRoadWidthM, 1);
  const station = nearStation ? 'yes' : 'no';
  if (type === 'condo') return { ...base, pass: true, actual: rule.value, plain: 'Condos: no size limit in ย.8.' };
  if (type === 'hotel') {
    const roadOk = hotelNeedsNoRoomCap(maxRoadWidthM, nearStation);
    const moreThanFree = `Over ${HOTEL_FREE_ROOMS} rooms needs a road ${HOTEL_MIN_ROAD_M} m or wider, or a station within 500 m`;
    if (rooms === null) {
      if (roadOk) {
        const why = maxRoadWidthM >= HOTEL_MIN_ROAD_M ? `road is ${road} m wide` : 'station within 500 m';
        return { ...base, pass: true, actual: 'Road or station allows any room count', plain: `Hotel of any size: ${why}.` };
      }
      return {
        ...base,
        pass: true,
        actual: `Capped at ${HOTEL_FREE_ROOMS} rooms on a ${road} m road`,
        plain: `Hotel capped at ${HOTEL_FREE_ROOMS} rooms. ${moreThanFree}. Here: ${road} m road, no station.`,
      };
    }
    const pass = rooms <= HOTEL_FREE_ROOMS || roadOk;
    return {
      ...base,
      pass,
      actual: `${rooms} rooms, road ${road} m, station ${station}`,
      plain: pass ? `${fmtN(rooms)} rooms: allowed here.` : `${fmtN(rooms)} rooms. ${moreThanFree}. Here: ${road} m road.`,
    };
  }
  const cap = maxGfaForUse(type, maxRoadWidthM, nearStation);
  const capText = `${fmtN(cap)} m²`;
  const reason = nearStation ? 'station within 500 m' : `road is ${road} m wide`;
  if (gfaM2 === null) {
    return { ...base, pass: true, actual: `Up to ${cap} m² on a ${road} m road, station ${station}`, plain: `Office up to ${capText} here: ${reason}.` };
  }
  const pass = gfaM2 <= cap;
  return {
    ...base,
    pass,
    actual: `${Math.round(gfaM2)} m² operating area (max ${cap} m²)`,
    plain: `Office up to ${capText} here. This design: ${fmtN(gfaM2)} m².`,
  };
}
