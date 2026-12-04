# Research brief: second pass (Bangkok condo zoning tool)

## Who you're helping
I'm building a browser tool in 48 hours. The tool works like this:
- **Input:** a plot drawn on a map in Bangkok, the road it faces, and a building type (condo).
- **Output:**
  - the rules that apply (FAR, open space, setbacks, height)
  - the 3D space the building may fill
  - at least two concept designs, each with a pass/fail checklist, shown in 3D among the real surrounding buildings

The brief asks for **one zone done properly**. The chosen zone is **ย.8** (brown, high-density residential, 2013 Bangkok Comprehensive Plan).

## What already exists (local files on my machine; ask me to paste any you need)
- `RESEARCH.md`: every rule found so far, with clause number, source URL and status (✅ law text / ☑️ official body / 🟡 secondary / ❌ unverified). **Read this first; don't redo what's ✅.**
- `TERMS.md`: glossary of terms (FAR, OSR, setbacks, zone codes, Thai legal terms).
- `sources/`: PDFs already collected:
  - `bkk-plan-2556-gazette-130-41a.pdf`: 2013 Bangkok plan, Royal Gazette vol. 130 part 41 ก (ASA reprint)
  - `bkk-landuse-2556-summary.pdf`: ASA one-page land-use summary table
  - `bma-building-control-2544.pdf`: BMA Building Control Ordinance 2001
  - `mr33-consolidated.pdf`: MR 33 consolidated to MR 69
  - `mr55-consolidated.pdf`: MR 55 + MR 61
  - `ocs_605_2541.pdf`, `ocs_101_2543.pdf`, `ocs_1328_2557.pdf`: Council of State opinions

## Already verified (don't re-research)
| Item | Value | Source |
|---|---|---|
| ย.8 FAR | 6 : 1 | 2013 plan ข้อ ๑๕ |
| ย.8 OSR | ≥ 5% of floor area, ≥ 50% of that open space permeable/planted | 2013 plan ข้อ ๑๕ |
| Condos in ย.8 | No size limit in the plan | 2013 plan ข้อ ๑๕ |
| Open space, residential, Bangkok | ≥ 30% of plot | BMA ข้อ 52(1); MR 33 ข้อ 6 |
| Height | ≤ 2 × distance to far edge of nearest public road | BMA ข้อ 49; MR 55 ข้อ 44 |
| Road setbacks | By road-width band | BMA ข้อ 50; MR 55 ข้อ 41 |
| Side setbacks (windows) | 2 m / 3 m | BMA ข้อ 54 |
| Clear space all round | 1 m / 2 m | BMA ข้อ 55 |
| High-rise (≥ 23 m) / extra-large (≥ 10,000 m²) | 6 m from boundaries and road; 6 m fire lane; FAR cap 10 | MR 33 ข้อ 3, 4, 5 |
| High-rise road access | ≥ 12 m frontage on a public road ≥ 10 m wide, continuous to another ≥ 10 m road (18 m if > 30,000 m²) | MR 33 ข้อ 2 |

## What I need (priority order)
1. **Is the 2013 plan legally in force on 2 Dec 2026, and under what instrument?** Its clause ๑ says "valid five years" (to May 2018). Find the extension: a Ministerial Regulation, a transitional clause of the Town Planning Act B.E. 2562, or a BMA ordinance. Give the Gazette citation.
2. **The 2026 BMA ordinance amending the 2013 plan** (ข้อบัญญัติกรุงเทพมหานคร เรื่อง ให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. 2569, listed on asa.or.th around 13 Mar 2026). Is it in force? What does it change? Does it touch ย.8 FAR, OSR or condo rules?
3. **Condo parking requirement in Bangkok:** spaces per unit or per m² (MR 7 B.E. 2517 as amended, e.g. MR 41 B.E. 2537), stall size, aisle width, ramp rules. I have two conflicting secondary figures: "1 space per unit ≥ 60 m²" and "1 per 120 m²". Settle it with clause text.
4. **Does parking floor area count toward FAR** under the 2013 plan? Look for DPT / BMA interpretations (หนังสือตอบข้อหารือ) or Council of State opinions on "พื้นที่อาคารรวม".
5. **FAR bonus clause text in the 2013 plan:** clause number, each of the 5 measures, and how each converts to extra floor area (formula or ratio).
6. **ย.8 zone boundaries as data:** GeoJSON / shapefile / ArcGIS service for the 2013 plan zones, or at least a list of which districts/streets each ย.8-1 … ย.8-26 covers. Bonus: a real ย.8 street with a road ≥ 10 m wide where condos exist.
7. **Building footprints with heights for Bangkok** (OSM, Overture, Google Open Buildings 2.5D, Microsoft, BMA 3D): coverage and accuracy of heights in inner Bangkok, licence.
8. **Current EIA threshold for condos:** MNRE notification B.E. 2566 or later. Exact unit / floor-area trigger.
9. **Amendments I may have missed:** BMA Building Control Ordinance 2001 amended after 2001 in clauses 49–55? MR 55 amended after MR 61 (2007)?
10. **Interpretation calls:**
    - Height rule on a corner plot: which road?
    - Is road width measured as road reserve (เขตทาง)?
    - Does outdoor parking or a pool count as open space for the 30% rule and for OSR?
    - Cite opinions or court cases where they exist.
11. Low priority: the table cells I couldn't read in the 2013 plan: OSR for ย.5, condo exceptions in ย.5, ย.6 and พ.3.

## Rules for the research
- **Primary sources first:** Royal Gazette (ratchakitcha.soc.go.th, may block bots), ASA reprints (download.asa.or.th), Krisdika / Council of State (ocs.go.th, comment.ocs.go.th), BMA (webportal.bangkok.go.th, plan4bangkok.com), BMA Council (bmc.go.th), DPT (dpt.go.th), ONEP (onep.go.th).
- Agent and blog posts are fine as pointers to a clause number, never as the citation.
- **Don't use or cite other people's GitHub repos for this same problem.**
- If something can't be verified, say so plainly. "Unverified" is a valid answer.

## Output format
For each numbered item, one row:

| # | Rule / question | Answer (value) | Document + clause | URL | Short Thai quote | Status (✅ law text / ☑️ official body / 🟡 secondary / ❌ unverified) | Date of source |

Then a short list of anything that **contradicts** RESEARCH.md, with the evidence.
