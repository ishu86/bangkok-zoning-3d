# Research: Bangkok rules for the plot-to-envelope tool

Status as of 2026-12-02. Glossary: [TERMS.md](TERMS.md). Links to every source: [SOURCES.md](SOURCES.md).

Legend:
- ✅ law text read (Gazette text or a consolidated reprint of it)
- ☑️ official body applying the law (court ruling, Council of State opinion, BMA document)
- 🟡 secondary (peer-reviewed paper, news)
- ❌ not verified

## Short answer

The core rules for one zone are now grounded in primary text:
- Zone FAR and OSR
- Condo permission per zone
- Open space
- Setbacks
- Road-height rule
- High-rise road access

Still missing:
- Parking ratio
- What counts toward FAR floor area (parking, balconies)
- EIA threshold text
- Zone-boundary GIS data

## 0. Documents in force

| Document | Status | Where read |
|---|---|---|
| **Bangkok Comprehensive Plan 2013** (กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖), Royal Gazette vol. 130 part 41 ก, 16 May 2013. In force since 16 May 2013. | ✅ | Gazette pages reprinted by the Association of Siamese Architects (ASA): download.asa.or.th/03media/04law/cpa/mr56-bma.pdf. In-force status: Council of State opinion 1328/2557 ☑️ |
| 4th revision: still a draft. Its 90-day public notice ran 10 Aug – 9 Nov 2026; it will be enacted as a BMA ordinance, expected 2027. Not law. | ☑️ | BMA planning site plan4bangkok.com/process |
| The 2013 plan's own clause 1 says "in force for five years" (to 2018). Every later source (Council of State 2014, Thammasat 2025, BMA open-policy page, 2026 news) treats it as still in force. The legal instrument that extended it is **not yet confirmed**. | ❌ | Gazette 130/41ก ข้อ ๑; prachachat 2025 |
| A 2026 BMA ordinance amending the 2013 plan exists in ASA's law list (dated 13 Mar 2026). The Jan 2026 BMA Council debate on it was about concrete plants. Text not read: assume FAR/OSR unchanged, flag it. | ❌ | asa.or.th/laws-and-regulations/cpa; bmc.go.th news 23 Jan 2026 |
| **BMA Building Control Ordinance 2001** (ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. 2544). Applies in Bangkok together with the national Ministerial Regulations; they overlap and sometimes conflict. | ✅ | ASA reprint: download.asa.or.th/03media/04law/cba/bb/bb44-03.pdf. Overlap: Mannontaratana et al. 2025, Nakhara 24(3) Art. 519 🟡 |
| **MR 55 (2000)**, general buildings, amended by MR 61 | ✅ | yotathai.com/yotanews/rule55-buildinglaw (Royal Gazette 117/75ก, 7 Aug 2000) |
| **MR 33 (1992)**, high-rise / extra-large buildings, consolidated through MR 50 (1997) and MR 69 (2021) | ✅ | ASA reprint: download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf |

Working rule: where the BMA ordinance and an MR both set a limit, apply the stricter one, and show both on the checklist.

## 1. Zone values: 2013 plan (✅ Gazette text)

FAR = total floor area of all floors of all buildings ÷ plot area (ข้อ ๔).
OSR = unroofed open space on the plot ÷ total floor area (ข้อ ๔).
Every zone adds: OSR can't fall below the Building Control Act minimum, **≥ 50% of the open space must be permeable and planted**, and FAR/OSR stay fixed when a plot is later subdivided.

| Zone | Clause | FAR max | OSR min | Condo (อาคารอยู่อาศัยรวม) rule |
|---|---|---|---|---|
| ย.5 (orange) | ข้อ ๑๒ | 4 : 1 | — | > 10,000 m² restricted (exception wording not yet read) |
| ย.6 (orange) | ข้อ ๑๓ | 4.5 : 1 | 6.5% | > 10,000 m² restricted (exception wording not yet read) |
| ย.7 (orange) | ข้อ ๑๔ | 5 : 1 | 6% | > 10,000 m² only on a road ≥ 30 m, or within 500 m of a mass-transit station |
| **ย.8 (brown)** | **ข้อ ๑๕** | **6 : 1** | **5%** | **Not restricted by the plan** (not in the banned-uses list) |
| ย.9 (brown) | ข้อ ๑๖ | 7 : 1 | 4.5% | Not restricted by the plan |
| ย.10 (brown) | ข้อ ๑๗ | 8 : 1 | 4% | Not restricted by the plan |
| พ.1 (red) | ข้อ ๑๘ | 5 : 1 | 6% | > 5,000 m² banned |
| พ.2 (red) | ข้อ ๑๙ | 6 : 1 | 5% | 5,000–10,000 m²: road ≥ 16 m or ≤ 500 m from a station. > 10,000 m²: road ≥ 30 m or ≤ 500 m from a station |
| พ.3 (red) | ข้อ ๒๐ | 7 : 1 | 4.5% | > 5,000 m² restricted (exception wording not yet read) |
| พ.4 (red) | ข้อ ๒๑ | 8 : 1 | 4% | Not restricted |
| พ.5 (red) | ข้อ ๒๒ | 10 : 1 | 3% | Not restricted |

Other uses in ย.8 are gated by road width (12 / 16 / 30 m) or by being within 500 m of a station: hotels > 50 rooms, offices > 1,000 m², retail > 5,000 m² (ข้อ ๑๕).

FAR bonus: up to +20% of zone FAR, all measures combined. Measures: low-income housing, public open space, public parking, rainwater retention, green building. Source: BMA_LandUse_2556 summary sheet (download.asa.or.th/03media/04law/cpa/BMA_LandUse_2556.pdf) ✅; clause text not yet extracted.

## 2. Building rules that shape the envelope

| Rule | Value | Source | Status |
|---|---|---|---|
| **Open space, residential** | **≥ 30% of the plot area** | BMA 2544 ข้อ 52(1) | ✅ |
| Open space, high-rise / extra-large residential | ≥ 30% of the plot area | MR 33 ข้อ 6(1) | ✅ |
| Open space, MR 55 version (outside Bangkok / low-rise) | ≥ 30% of the largest floor area | MR 55 ข้อ 33(1) | ✅ |
| Height vs road | Height at any point ≤ 2 × horizontal distance to the far edge of the nearest public road. If within 100 m of a road ≥ 80 m wide with a ≥ 12 m access, use that road. | BMA ข้อ 49; MR 55 ข้อ 44 | ✅ |
| Road setback, building > 2 storeys or > 8 m | Road < 10 m: 6 m from road centreline. 10–20 m: 1/10 of road width from road edge. > 20 m: 2 m from road edge. (Road < 6 m, any building: 3 m from centreline.) | BMA ข้อ 50; MR 55 ข้อ 41 | ✅ |
| **High-rise setback** | Outermost part of building, above or below ground, ≥ **6 m** from neighbouring land and public road | MR 33 ข้อ 4 | ✅ |
| High-rise fire lane | ≥ 6 m clear driveway all round the building | MR 33 ข้อ 3 | ✅ |
| High-rise FAR cap | ≤ 10 : 1 regardless of zone | MR 33 ข้อ 5 | ✅ |
| **High-rise road access** | ≤ 30,000 m²: plot side ≥ 12 m on a public road ≥ 10 m wide, continuous to another ≥ 10 m road. > 30,000 m²: same with 18 m roads. Frontage strip ≥ 12 m wide, clear for fire trucks, all the way to the building. | MR 33 ข้อ 2 (as amended by MR 50) ✅; applied in Supreme Administrative Court อ.588/2557 (Soi Ruamrudee) ☑️ | ✅ |
| Windows / balcony to side boundary | ≤ 2 storeys or ≤ 9 m: 2 m. ≥ 3 storeys or > 9 m: 3 m | BMA ข้อ 54; MR 55 ข้อ 50 | ✅ |
| Clear space around building | ≤ 15 m tall: 1 m. > 15 m: 2 m | BMA ข้อ 55 | ✅ |
| Front open space, building > 2 storeys / 8 m **not on a public road** | ≥ 6 m wide (≥ 12 m if > 3 storeys), continuous for ≥ 1/6 of the building perimeter, linked by a ≥ 6 m internal road | BMA ข้อ 52(6) | ✅ |
| Building **on** a public road | Road-facing building line ≥ 1/8 of building perimeter and ≤ 20 m from the road | BMA ข้อ 53 | ✅ |
| Waterway setback | < 10 m wide: 3 m. ≥ 10 m: 6 m. Lake/sea: 12 m | MR 55 ข้อ 42 | ✅ |
| Definitions | High-rise ≥ 23 m; extra-large ≥ 10,000 m² | MR 33 ข้อ 1 | ✅ |
| Floor area (พื้นที่อาคาร) | All floors usable by people, measured to outer beams/walls, **including balconies** | BMA ข้อ 5(62) | ✅ |
| Area-specific height limits exist | Example: Narathiwat Rd (BMA ordinance 1997) bans buildings > 12 m within 15 m of the road; Bang Sue/Dusit (MR 2017) caps 8 m / 16 m near the new Parliament | infocenter.oic.go.th/.../00000367.PDF; Royal Gazette 134/25ก | ✅ |

## 3. Still open

| Need | Status | Note |
|---|---|---|
| Whether parking floors count toward FAR | ❌ | FAR definition counts "all floors"; check whether any notification excludes parking |
| Parking ratio for condos | ❌ | Conflicting secondary figures: 1 per unit ≥ 60 m² (MR 7, 1974, lecture slides) vs 1 per 120 m² (Bangkok Biznews). Need MR 7 / MR 41 text |
| EIA threshold for condos | 🟡 | ≥ 80 units or ≥ 4,000 m² (Chula thesis, 2009 notification). Flag only |
| FAR bonus clause wording | 🟡 | Summary sheet only |
| Zone-boundary GIS data | ❌, non-blocking | Brief accepts "location or zone" as input; pick the zone from a dropdown, or digitise one ย.8 area by hand |
| 4th revision values | out of scope | Draft, not law |

## 4. Corrections to the early mock-up

1. ย.8 FAR is **6 : 1**, not 7. OSR 5% is right, plus ≥ 50% of the open space permeable/planted.
2. 30% open space: **of the plot** in Bangkok (BMA ข้อ 52(1); MR 33 ข้อ 6). The mock was right. My earlier "largest floor" correction applies only under MR 55 outside Bangkok.
3. 6 m all-round setback for high-rise is confirmed (MR 33 ข้อ 4), plus a 6 m fire lane all round.
4. "Frontage ≥ ⅙ of perimeter" was misplaced. The real high-rise rule is MR 33 ข้อ 2 (12 m frontage on a ≥ 10 m road continuous to another ≥ 10 m road). The ⅙ figure is BMA ข้อ 52(6), front open space for buildings *not* on a public road.
5. Add the zone's road-width/station gates for condos: matters in ย.7, พ.1–พ.3; none in ย.8–ย.10.
6. Add the MR 33 FAR cap of 10 : 1 (only matters in พ.5 with bonus).

## 8. Pass 2 (3 Dec 2026): Grok research, checked by 3 Haiku readers + spot checks

Full Grok report: [pass-2/REPORT.md](pass-2/REPORT.md). Prompt: [pass-2/PROMPT.md](pass-2/PROMPT.md). New sources: [SOURCES.md](SOURCES.md).

### Now settled

| Item | Answer | Source | Status |
|---|---|---|---|
| Why the 2013 plan is still in force after its 5-year clause | Town Planning Act No. 4 B.E. 2558 s.14 keeps plans in force "until a new one is issued"; Town Planning Act B.E. 2562 s.111 keeps them in force until a new MoI notification or local ordinance covers the same area. The 4th revision isn't in force yet. | Gazette 132/86ก (8 Sep 2015); 136/71ก (29 May 2019) | ✅ (Haiku confirmed quotes) |
| 2026 BMA ordinance amending the 2013 plan | In force from 14 Mar 2026 (Gazette 143 ตอนพิเศษ 66 ง, 13 Mar 2026). Changes factory exceptions only and adds ข้อ ๓๓/๑ (state health uses exempt). **No change to FAR, OSR, condo rules, bonuses or validity.** | sources/pass2/bb69-bma.pdf | ✅ (Haiku: Grok's "adds ๗๖(๑)" is wrong, it *replaces* it; type ๙๐ is a general annex change) |
| FAR bonus | ข้อ ๕๒ affordable / original-resident housing (+≤20%, extra area ≤ 4× affordable area); ข้อ ๕๕ rainwater (1 m³ per 50 m² plot = +5%, pro rata to 20%); ข้อ ๕๖ green building TGBI levels 1–4 = +5/10/15/20%; ข้อ ๕๗ total cap +20%. ข้อ ๕๓ (public open space) and ข้อ ๕๔ (public parking) apply **only to public buildings**, not condos. **ย.8 condo max FAR = 7.2.** | 2013 plan ข้อ ๕๐–๕๗ | ✅ (I read the clauses) |
| Condo parking (Bangkok) | If any unit ≥ 60 m²: 1 space per unit (BMA ข้อ 83(3), 84(3)). Large building: 1 per 120 m² or the per-use sum, whichever is greater (ข้อ 84(16)); round up (ข้อ 85). Stalls 2.40×5.00 m (perpendicular), 2.40×6.00 m (parallel), 2.40×5.50 m (≥ 30°) (ข้อ 86). Driveway 6 m two-way / 3.50 m one-way; aisle 3.50 / 5.50 / 6.00 m by angle (ข้อ 88). ≥ 15 spaces need a ≥ 6 m public road (ข้อ 90). Ramps ≤ 15%, ≤ 5 m rise per run then ≥ 6 m landing, curved ≤ 12% with ≥ 6 m inner radius. | BMA 2544 Gazette scan pp. 81–89 | ✅ (Haiku checked page images) |
| Large building (อาคารขนาดใหญ่) | ≥ 15 m tall with total floor area > 1,000 m², **or** total or any single floor > 2,000 m² | MR 7 ข้อ 2(12) | ✅ (Haiku; Grok only had the 2,000 m² route) |
| Does parking count toward FAR? | Treat as **yes**. FAR counts all floors; the only carve-out is the bonus public parking in ข้อ ๕๔. No ruling found. | 2013 plan ข้อ ๔, ๕๔ | 🟡 inference |
| EIA for condos | ≥ 80 units **or** ≥ 4,000 m² usable area (annex item ๓๑). Also item ๒๗: high-rise / extra-large beside the Chao Phraya. 2025 amendment No. 2 changed items ๒๐ and ๒๗ only. | MNRE notification B.E. 2566 (Gazette 141 ตอนพิเศษ 4 ง, 5 Jan 2024) | ✅ |
| MR 55 amendments | Also amended by MR 58 (2003), MR 66 (2016: elevated walkways; walkway isn't floor area, the space under it counts as open space) and MR 68 (2020: rooftop structures that are separate "buildings" don't count toward building height; tower/tank setbacks). ข้อ 33, 41, 44 (2× rule), 50 unchanged. | sources/pass2/mr43-55-upd68bm.pdf, mr59-66.pdf, mr63-68.pdf | ✅ |
| BMA ordinance 2001 amendments | None found | ASA law list | ☑️ |
| Road width meaning | "เขตทาง" = road reserve (boundary to boundary) for access and frontage rules; the height rule measures to the far road *boundary line*. Only the MR 33 fire lane uses the paved surface. | MR 33 ข้อ 2–3; MR 55 ข้อ 44–46; Council of State 605/2541 | ✅ |
| Open space contents | Building-law open space (ที่ว่าง) may include outdoor parking, pools, ponds and roofless structures ≤ 1.20 m. Plan OSR: same, **but** ≥ 50% of it must be permeable and planted. | BMA ข้อ 5(36); plan ข้อ ๑๕ | ✅ definition; split 🟡 |
| ย.8 zone polygons | Official BMA ArcGIS layer (2013 plan land use), GeoJSON + CORS. 27 polygons, ย.๘-1 … ย.๘-26 (ย.๘-9 has 2 parts), ~33.2 km², properties include LUP_FAR=6, LUP_OSR=5. Height/setback fields are 0 = not used. | data/y8-zones-2556.geojson; cpudgiapp.bangkok.go.th …/BMAGI_Planing/MapServer/1 | ☑️ |
| Area height ordinances overlapping ย.8 | ย.๘-9, 10, 11, 13, 14: ~96–100% inside the Chitralada Palace ordinance. ย.๘-15, 16: ~97–99% inside the Wat Arun ordinance. ย.๘-8, 12: ~60% inside the Rama VIII bridge ordinance. ย.๘-2, 3, 7: none. Riverside 17–26: small strips (Chao Phraya ordinance). | data/bma-building-restriction-zones.geojson (BMA layer 2, 147 polygons); data/y8-restriction-overlap.txt | ☑️ |

### Corrections to earlier sections
1. Height rule (BMA ข้อ 49) has a second paragraph: within 100 m of a road ≥ 80 m wide with ≥ 12 m access, use that road.
2. Corner plots: BMA ข้อ 49 says "nearest road", MR 55 ข้อ 46 says "wider road". **Default: nearest road (stricter); offer MR 55 ข้อ 46 as a flagged option.**
3. Window setback threshold: MR 55 ข้อ 50 uses 9 m. BMA ข้อ 54 says "2 storeys or ≤ 8/9 m": the Gazette scan digit is ambiguous and the ASA reprint reads 9. **Use 8 m (stricter).** At ≥ 23 m, MR 33's 6 m governs.
4. Two different 30% bases: MR 55 ข้อ 33 = largest floor; BMA ข้อ 52(1) and MR 33 ข้อ 6 = plot. In Bangkok use **30% of plot**.

### Site data options
| Source | Heights? | Licence | Note |
|---|---|---|---|
| OSM | Sparse in ย.8 (≈ 3–32% of buildings tagged, sample-dependent) | ODbL | Grok's Khlong San figure didn't match its own file: treat as rough |
| Overture buildings PMTiles (2026-11-18.0) | Where known (OSM first, then ML sources) | ODbL | Browser-readable directly (CORS + range requests) |
| Microsoft Global ML Building Footprints | No (null in Bangkok) | CDLA-Permissive-2.0 | Bangkok tile 108 MB; preprocess offline |
| Google Open Buildings 2.5D Temporal | Height rasters 2016–2023, ~4 m | CC BY 4.0 / ODbL | Precompute per-footprint heights in Earth Engine; accuracy unmeasured |

### Still open
- Is the parking base per 120 m² measured with or without the parking floors? (Assume without; flag it.)
- A specific ย.8 street with a ≥ 10 m road and existing condos (pick from ย.๘-2/3/7 or 17–26).
- ย.5 / ย.6 / พ.3 table cells (out of scope).
