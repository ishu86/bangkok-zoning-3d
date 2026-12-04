import type { BuildingType, Source } from './types';

export type Confidence = 'high' | 'medium' | 'low';

const MIRROR_6_2_2545 = 'http://download.asa.or.th/03media/04law/cba/bb/bb45.pdf';
const MIRROR_6_2_CONSOLIDATED = 'http://download.asa.or.th/03media/04law/cba/bb/bb24r.pdf';
const MIRROR_2_2_2565 = 'https://download.asa.or.th/03media/04law/cba/bb/bb26-upd(03).pdf';
const MIRROR_2_2_2535 = 'https://bmc.go.th/wp-content/uploads/2020/05/108.pdf';
const MIRROR_2_6 = 'http://download.asa.or.th/03media/04law/cba/bb/bb42-03.pdf';

export interface UseNote {
  text: string;
  uses?: BuildingType[];
}

export interface SiteReading {
  maxHeightM?: number;
  bannedUses?: BuildingType[];
  maxGfaM2?: number;
  maxGfaByUse?: Partial<Record<BuildingType, number>>;
  clauses: { height?: string; ban?: string; gfa?: string };
  clauseUrls?: Record<string, string>;
  confidence: Confidence;
  notes?: UseNote[];
}

export type OrdinanceKind = 'area' | 'road-strip' | 'river';

export interface OrdinanceReading {
  name: string;
  year: string;
  kind: OrdinanceKind;
  amendmentLabels?: string[];
  extraSources?: Source[];
  sites: Record<string, SiteReading>;
}

export const ALL_USES: BuildingType[] = ['condo', 'office', 'hotel'];

const MIRROR_NOTE: UseNote = { text: 'Read from a retyped Gazette copy, not the original scan. Check with the district office.' };
const LARGE_BUILDING_NOTE: UseNote = {
  text: 'Large means 2,000 m² or more, or 1,000 m² at 15 m or taller (separate regulation). Check with the district office.',
  uses: ['condo', 'office'],
};
const OFFICE_AS_COMMERCIAL_NOTE: UseNote = {
  text: 'Commercial buildings are banned but not defined, so an office may be refused at any size. Check with the district office.',
  uses: ['office'],
};
const LARGE_BUILDING_GFA_M2 = 2000;

const roadStripSite = (reading: Omit<SiteReading, 'clauses'> & { clauses?: SiteReading['clauses'] }): Record<string, SiteReading> => ({
  '': { clauses: { ban: 'ข้อ ๓', gfa: 'ข้อ ๓' }, ...reading },
});

export const READINGS: Record<string, OrdinanceReading> = {
  '1.3': {
    name: 'Thonburi riverside opposite Rattanakosin area ordinance',
    year: 'B.E. 2535, amended B.E. 2563',
    kind: 'area',
    amendmentLabels: ['B.E. 2563 amendment'],
    sites: {
      'บริเวณที่ 1': {
        maxHeightM: 16,
        bannedUses: ALL_USES,
        clauses: { height: 'ข้อ ๔', ban: 'ข้อ ๔' },
        confidence: 'high',
        notes: [{ text: 'Only religious, government and ordinary housing buildings. A rental block not registered as a condominium may be allowed up to 16 m. Check with the district office.', uses: ['condo'] }],
      },
      'บริเวณที่ 2': {
        maxHeightM: 16,
        bannedUses: ALL_USES,
        clauses: { height: 'ข้อ ๔/๑', ban: 'ข้อ ๔/๑' },
        confidence: 'high',
        notes: [{ text: 'Only religious, government, state utility and ordinary housing buildings. A rental block not registered as a condominium may be allowed up to 16 m. Check with the district office.', uses: ['condo'] }],
      },
      'บริเวณที่ 3': {
        maxHeightM: 16,
        bannedUses: ['hotel'],
        maxGfaByUse: { office: 300 },
        clauses: { height: 'ข้อ ๕(๑๗)', ban: 'ข้อ ๕(๔)', gfa: 'ข้อ ๕(๑๒)' },
        confidence: 'medium',
        notes: [{ text: 'Private offices over 300 m² are banned; one reading bans them at any size. Check with the district office.', uses: ['office'] }],
      },
      'บริเวณที่ 4': { maxHeightM: 16, bannedUses: ['hotel'], clauses: { height: 'ข้อ ๖(๑๗)', ban: 'ข้อ ๖(๔)' }, confidence: 'high' },
      'บริเวณที่ 5': { maxHeightM: 16, bannedUses: ['hotel'], clauses: { height: 'ข้อ ๖(๑๗)', ban: 'ข้อ ๖(๔)' }, confidence: 'high' },
    },
  },
  '1.4': {
    name: 'Wat Arun area ordinance',
    year: 'B.E. 2539',
    kind: 'area',
    sites: {
      'บริเวณที่ 1': { maxHeightM: 16, clauses: { height: 'ข้อ ๔(๑)' }, confidence: 'high' },
      'บริเวณที่ 2': { maxHeightM: 24, clauses: { height: 'ข้อ ๔(๒)' }, confidence: 'high' },
      'บริเวณที่ 3': { maxHeightM: 40, clauses: { height: 'ข้อ ๔(๓)' }, confidence: 'high' },
      'บริเวณที่ 4': {
        maxHeightM: 70,
        clauses: { height: 'ข้อ ๔(๔)' },
        confidence: 'medium',
        notes: [{ text: 'The 70 m limit comes from a scan where 7 and 3 look alike. Check with the district office.' }],
      },
    },
  },
  '1.6': {
    name: 'Rama VIII Bridge area ordinance',
    year: 'B.E. 2547',
    kind: 'area',
    sites: {
      'บริเวณที่ 1': { maxHeightM: 16, bannedUses: ['hotel'], clauses: { height: 'ข้อ ๔(๑๐)', ban: 'ข้อ ๔(๕)' }, confidence: 'high' },
      'บริเวณที่ 2': { maxHeightM: 40, clauses: { height: 'ข้อ ๕(๑)' }, confidence: 'high' },
      'บริเวณที่ 3': { maxHeightM: 70, clauses: { height: 'ข้อ ๖' }, confidence: 'high' },
    },
  },
  '2.2': {
    name: 'Suan Chitralada Palace area ordinance',
    year: 'B.E. 2526, amended B.E. 2535 and 2565',
    kind: 'area',
    amendmentLabels: ['B.E. 2535 amendment'],
    extraSources: [{ label: 'Suan Chitralada Palace area ordinance, B.E. 2535 amendment, readable copy', url: MIRROR_2_2_2535 }],
    sites: {
      'บริเวณที่ 1': {
        maxHeightM: 12,
        bannedUses: ALL_USES,
        clauses: { height: 'ข้อ ๔', ban: 'ข้อ ๔' },
        clauseUrls: { 'ข้อ ๔': MIRROR_2_2_2565 },
        confidence: 'high',
      },
      'บริเวณที่ 2': {
        maxHeightM: 20,
        clauses: { height: 'ข้อ ๕' },
        clauseUrls: { 'ข้อ ๕': MIRROR_2_2_2565 },
        confidence: 'medium',
        notes: [
          {
            text: 'Offices and hotels are not listed. Our reading: likely allowed up to 20 m as a commercial or public building (อาคารพาณิชย์ซึ่งมิใช่ห้องแถวหรือตึกแถว / อาคารสาธารณะ). Confirm with the district office.',
            uses: ['office', 'hotel'],
          },
          {
            text: 'Only a registered condominium (อาคารชุด) is allowed, not a rental block (อาคารอยู่อาศัยรวม).',
            uses: ['condo'],
          },
        ],
      },
    },
  },
  '2.5': {
    name: 'Princess Mother Memorial Park area ordinance',
    year: 'B.E. 2538',
    kind: 'area',
    sites: {
      '': { maxHeightM: 16, clauses: { height: 'ข้อ ๔' }, confidence: 'high' },
      'อุทยานเฉลิมพระเกียรติ': { maxHeightM: 16, clauses: { height: 'ข้อ ๔' }, confidence: 'high' },
    },
  },
  '2.6': {
    name: 'Chao Phraya riverbank ordinance',
    year: 'B.E. 2542',
    kind: 'river',
    sites: {
      '': {
        maxHeightM: 16,
        clauses: { height: 'ข้อ ๔(๓)' },
        clauseUrls: { 'ข้อ ๔(๑)': MIRROR_2_6, 'ข้อ ๔(๒)': MIRROR_2_6, 'ข้อ ๔(๓)': MIRROR_2_6 },
        confidence: 'high',
      },
    },
  },
  '6.2': {
    name: 'Rama III road-side ordinance',
    year: 'B.E. 2524, amended B.E. 2545',
    kind: 'road-strip',
    amendmentLabels: ['B.E. 2545 amendment'],
    extraSources: [{ label: 'Rama III road-side ordinance, B.E. 2545 amendment, consolidated text', url: MIRROR_6_2_CONSOLIDATED }],
    sites: roadStripSite({
      maxHeightM: 15,
      bannedUses: ['hotel'],
      maxGfaM2: LARGE_BUILDING_GFA_M2,
      clauses: { height: 'ข้อ ๓(๑๐)', ban: 'ข้อ ๓(๔)', gfa: 'ข้อ ๓(๑๑)' },
      clauseUrls: { 'ข้อ ๓(๑๐)': MIRROR_6_2_2545, 'ข้อ ๓(๔)': MIRROR_6_2_2545, 'ข้อ ๓(๑๑)': MIRROR_6_2_2545 },
      confidence: 'high',
      notes: [MIRROR_NOTE, OFFICE_AS_COMMERCIAL_NOTE],
    }),
  },
  '6.4': {
    name: 'Ratchadaphisek road-side ordinance (Taksin to Phet Kasem)',
    year: 'B.E. 2529',
    kind: 'road-strip',
    sites: roadStripSite({
      bannedUses: ['hotel'],
      maxGfaM2: LARGE_BUILDING_GFA_M2,
      confidence: 'medium',
      notes: [MIRROR_NOTE, LARGE_BUILDING_NOTE, OFFICE_AS_COMMERCIAL_NOTE],
    }),
  },
  '6.5': {
    name: 'Ratchadaphisek road-side ordinance (Wong Sawang)',
    year: 'B.E. 2530',
    kind: 'road-strip',
    sites: roadStripSite({
      bannedUses: ['hotel'],
      maxGfaM2: LARGE_BUILDING_GFA_M2,
      confidence: 'high',
      notes: [MIRROR_NOTE, LARGE_BUILDING_NOTE, OFFICE_AS_COMMERCIAL_NOTE],
    }),
  },
  '6.9': {
    name: 'Ratchadaphisek road-side ordinance (Prachachuen to Khlong Prem)',
    year: 'B.E. 2530',
    kind: 'road-strip',
    sites: roadStripSite({
      bannedUses: ['hotel'],
      maxGfaM2: LARGE_BUILDING_GFA_M2,
      confidence: 'high',
      notes: [MIRROR_NOTE, LARGE_BUILDING_NOTE, OFFICE_AS_COMMERCIAL_NOTE],
    }),
  },
  '6.23': {
    name: 'Krung Thon Buri road-side ordinance',
    year: 'B.E. 2535',
    kind: 'road-strip',
    sites: roadStripSite({
      bannedUses: ['hotel', 'office'],
      maxGfaM2: LARGE_BUILDING_GFA_M2,
      confidence: 'medium',
      notes: [
        MIRROR_NOTE,
        { text: 'A condo this close to the road may count as commercial, which is banned here. Check with the district office.', uses: ['condo'] },
      ],
    }),
  },
  '6.37': {
    name: 'Industrial Ring Road road-side ordinance',
    year: 'B.E. 2548',
    kind: 'road-strip',
    sites: roadStripSite({
      maxHeightM: 15,
      bannedUses: ['hotel'],
      maxGfaM2: LARGE_BUILDING_GFA_M2,
      clauses: { height: 'ข้อ ๔(๑๑)', ban: 'ข้อ ๔(๔)', gfa: 'ข้อ ๔(๑๒)' },
      confidence: 'medium',
      notes: [MIRROR_NOTE, OFFICE_AS_COMMERCIAL_NOTE],
    }),
  },
};

export const RIVER_BANDS = [
  { fromM: 0, toM: 3, label: '0 to 3 m from the river bank', maxHeightM: null as number | null, bansAll: true, clause: 'ข้อ ๔(๑)' },
  { fromM: 3, toM: 15, label: '3 to 15 m from the river bank', maxHeightM: 8 as number | null, bansAll: false, clause: 'ข้อ ๔(๒)' },
  { fromM: 15, toM: 45, label: '15 to 45 m from the river bank', maxHeightM: 16 as number | null, bansAll: false, clause: 'ข้อ ๔(๓)' },
];
