# Office and hotel rules, zone ย.8 (Bangkok)

Marks: [LAW] read in law text, [INF] inferred, [NF] not found. Page = PDF page of the local file. Thai text read via pdftotext, spot-checked as images for the 2568 EIA gazette only.

## 1. ย.8 use restrictions, plan 2556 ข้อ ๑๕ (sources/bkk-plan-2556-gazette-130-41a.pdf, p.30-31; same page numbers as Gazette หน้า)

Hotel, ข้อ ๑๕ วรรคสอง (๘), p.30 [LAW]:
"โรงแรมตามกฎหมายว่าด้วยโรงแรมที่มีจำนวนห้องพักเกิน ๕๐ ห้อง เว้นแต่ที่ตั้งอยู่ริมถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า ๑๖ เมตร หรือตั้งอยู่ภายในระยะ ๕๐๐ เมตร จากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน"
- 50 rooms or fewer: allowed on any road. More than 50: needs a 16 m right-of-way road OR the station exception. No upper room cap. [LAW]

Office, ข้อ ๑๕ (๑๒), p.30-31 [LAW]: "สำนักงานที่มีพื้นที่ประกอบการเกิน ๑,๐๐๐ ตารางเมตร เว้นแต่ ..." Tiers, each "หรือตั้งอยู่ภายในระยะ ๕๐๐ เมตร ..." (station exception):
- up to 1,000 m2: not restricted [LAW]
- 1,000-2,000 m2: road >= 12 m [LAW]
- 2,000-5,000 m2: road >= 16 m [LAW]
- 5,000-10,000 m2: road >= 30 m [LAW]
- over 10,000 m2: no exception listed, so banned outright, even near a station [INF from structure of (12)]

Station exception wording [LAW]: "ตั้งอยู่ภายในระยะ ๕๐๐ เมตร จากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน". Same text for hotel and office.
- Not defined: "บริเวณโดยรอบสถานี" (station surroundings), what counts as a mass-transit station, and how to measure (plot edge or building, straight line or walking). [NF in ข้อ ๔ and ข้อ ๑๕]
- Road wording: "ริมถนนสาธารณะที่มีขนาดเขตทาง" = fronts a public road, width is the right-of-way (BMA 2544 ข้อ 1(4) "เขตทาง" = width between the land lines on both sides, p.5 [LAW]).

Per building or per plot? [NF]. The clause says only "โรงแรม ... ที่มีจำนวนห้องพัก" and "สำนักงานที่มีพื้นที่ประกอบการ". No "per building", "per plot" or "รวมกัน".
- ข้อ ๔ (p.1) defines "พื้นที่ประกอบการ" = "พื้นที่ที่ใช้ประกอบกิจการบนพื้นดิน เหนือพื้นดิน หรือใต้พื้นดิน และ ... พื้นที่ที่มีการใช้ประโยชน์ต่อเนื่องของกิจการ" [LAW]. It includes basements and continuous-use areas, so it is wider than net lettable area.
- Plan: test the threshold per operation (one hotel licence, one office business) and count it over everything on the plot used by that operation. Flag as an assumption in the UI. [INF]
- ข้อ ๔ has no definition of "ห้องพัก"; the hotel law's definition applies [NF here].
- Hotel and office are carved out of "การประกอบพาณิชยกรรม" (ข้อ ๔, p.1), so the commercial 5,000/10,000 m2 tiers do not apply to them [LAW].

ย.8 zone values (already in RESEARCH.md): FAR 6:1; OSR 5% of total floor area; 50% of that open space permeable (ข้อ ๑๕ วรรคสาม (๑)-(๒), p.32-33) [LAW]. At FAR 6 that is 30% of the plot as open space; at lower FAR the OSR term shrinks and the building-control minimum below governs.

## 2. Open space, BMA 2544 ข้อ 52 and MR 33 ข้อ 6

Source: sources/bma-building-control-2544.pdf (ASA reprint), ข้อ 52 on p.15. The Gazette 118/75ง file is scanned and was NOT read against this text. [LAW via reprint]
- ข้อ 52(1): "อาคารอยู่อาศัย ต้องมีที่ว่างไม่น้อยกว่า 30 ใน 100 ส่วนของพื้นที่ที่ดิน"
- ข้อ 52(2): "ห้องแถว ตึกแถว อาคารพาณิชย์ โรงงาน อาคารสาธารณะและอาคารอื่น ซึ่งไม่ได้ใช้เป็นที่อยู่อาศัย ต้องมีที่ว่างไม่น้อยกว่า 10 ใน 100 ส่วนของพื้นที่ที่ดิน แต่ถ้าอาคารนั้นใช้เป็นที่อยู่อาศัยด้วยต้องมีที่ว่างตาม (1)"
- Hotel is NOT grouped with residential. ข้อ 1(79) (p.5) defines hotel as a building used as a hotel under the hotel law; ข้อ 1(109) (p.6) lists "โรงแรม" as an "อาคารสาธารณะ"; so it falls in (2): 10% of plot. [LAW; the hotel-in-(2) step is INF from those two definitions]
- Office is "อาคารอื่น" or อาคารพาณิชย์ (ข้อ 1(106)): 10% of plot. [LAW/INF]
- Trap: if any part of the building is residential (serviced apartments, condo-hotel units sold as dwellings), (2) says use (1): 30%. Engine should switch to 30% for mixed residential. [LAW]
- Base is plot area under BMA and MR 33. MR 55 ข้อ 33(2) (sources/mr55-consolidated.pdf, p.6) uses 10% of the largest floor instead. [LAW]
- MR 33 ข้อ 6(2) (sources/mr33-consolidated.pdf, p.2), high-rise (>= 23 m) or extra-large (>= 10,000 m2): "อาคารพาณิชย์ โรงงาน อาคารสาธารณะ และอาคารอื่นที่ไม่ได้ใช้เป็นที่อยู่อาศัย ต้องมีที่ว่างไม่น้อยกว่าร้อยละ 10 ของพื้นที่ที่ดินที่ใช้เป็นที่ตั้งอาคาร" with the same residential switch to 30% [LAW]
- Binding value: max(10% of plot, ย.8 OSR 5% x total floor area). Above FAR 2 the plan term wins (5% x 6 = 30% of plot at FAR 6). Permeable and planted: >= 50% of open space (plan ข้อ ๑๕). [LAW + arithmetic]

## 3. Parking, BMA 2544 ข้อ 83-85 (sources/bma-building-control-2544.pdf, p.27-28) [LAW via reprint]

- ข้อ 83(2) hotel: always needs parking. ข้อ 83(6) office: needs parking when "พื้นที่ห้องทำงานรวมตั้งแต่ 300 ตารางเมตรขึ้นไป". Area counts same-use rooms, excluding toilets, lifts, vaults, unoccupied file rooms (ข้อ 83 last paragraph).
- ข้อ 84(2) hotel, p.27: up to 100 rooms: "ไม่น้อยกว่า 10 คัน สำหรับห้องพัก 30 ห้องแรก ส่วนที่เกิน 30 ห้อง 1 คันต่อ 5 ห้อง". Over 100 rooms: the same for the first 100 rooms, then 1 per 10 rooms above 100.
  Cars: N <= 30: 10. 30 < N <= 100: 10 + ceil((N-30)/5). N > 100: 24 + ceil((N-100)/10). (ข้อ 85: fractions round up to 1 car per use type.)
- ข้อ 84(17) hotel hall (ห้องโถง, ข้อ 83(17)): 1 car per 10 m2 of hall area, p.28 [LAW]. Restaurant in the hotel (ข้อ 84(4)): 10 cars for the first 150 m2 of tables, then 1 per 20 m2 [LAW].
- ข้อ 84(6) office, p.28: "1 คันต่อพื้นที่อาคาร 60 ตารางเมตร" [LAW]. Area base is "พื้นที่อาคาร" (ข้อ 1(62)) and the ข้อ 83 exclusions only decide whether the rule applies. How to net out the exclusions in the count is not stated; use the same exclusions. [INF]
- Large building (ข้อ 84(16), p.28): "อาคารขนาดใหญ่ ให้มีที่จอดรถ 1 คันต่อพื้นที่อาคาร 120 ตารางเมตร หรือให้มีที่จอดรถตามจำนวนที่กำหนดของแต่ละประเภทของอาคารที่ใช้เป็นที่ประกอบกิจการในอาคารขนาดใหญ่นั้นรวมกัน ทั้งนี้ ให้ถือที่จอดรถจำนวนที่มากกว่าเป็นเกณฑ์บังคับ ยกเว้น โรงงาน คลังสินค้า" [LAW]
  - Large building, ข้อ 1(101) (p.6): total floor area of all floors in one building > 2,000 m2, OR height >= 15 m with total floor area > 1,000 m2. Extra-large ข้อ 1(102): >= 10,000 m2 [LAW].
  - Effect: take the larger of (a) 1 per 120 m2 of whole building area, (b) the sum of the per-use ratios. For office, 1/60 always beats 1/120, so the office ratio governs. For hotel, 1/120 usually beats the room formula (about 5,000 m2 for 100 rooms gives 42 cars against 24), so the large-building rule governs hotels over 2,000 m2. [LAW + arithmetic]
- ข้อ 85: for mixed use, sum by use type and take the larger of the sums; round each use type up. [LAW]
- Caveat: the reprint's text is the 2544 ordinance as printed by ASA; later BMA amendments to ข้อ 84 were not checked. [NF]

## 4. EIA (sources/pass2/eia-mnre-2566-upd68-asa.pdf p.2 and eia-mnre-2568-no2-gazette.pdf p.5-7; the 2566 Gazette PDF has a broken font and was not read)

- Hotel, ลำดับ 30 (2566 notification, Gazette 141/4ง, 5 Jan 2567): "โรงแรมหรือสถานที่พักตากอากาศตามกฎหมายว่าด้วยโรงแรม ที่มีจำนวนห้องพักตั้งแต่ 80 ห้องขึ้นไป หรือมีพื้นที่ใช้สอยตั้งแต่ 4,000 ตารางเมตรขึ้นไป" [LAW via ASA consolidation]. Either test triggers. Filed at construction-permit stage, or at notification stage if using the notify route. The 2568 amendment (Gazette 142/260ง, 31 Jul 2568) touches only items 20 and 27, so item 30 is unchanged [LAW].
- Office, ลำดับ 27.3: "อาคารสูงหรืออาคารขนาดใหญ่พิเศษตามกฎหมายว่าด้วยการควบคุมอาคาร ... ที่มีความสูงตั้งแต่ ๒๓ เมตรขึ้นไป หรือมีพื้นที่รวมกันทุกชั้นหรือชั้นหนึ่งชั้นใดในหลังเดียวกัน ตั้งแต่ ๑๐,๐๐๐ ตารางเมตรขึ้นไป", use "อาคารที่ใช้เป็นสำนักงานหรือที่ทำการของเอกชน" [LAW, image read, p.7 of the 2568 gazette]. Reading: an office that is high-rise (>= 23 m) or >= 10,000 m2. 27.4 covers mixed use of office and commercial in one building.
- Open question: the sentence also says "ซึ่งมีลักษณะที่ตั้งหรือการใช้ประโยชน์ในอาคารอย่างหนึ่งอย่างใดทั้งอาคารหรือที่มีพื้นที่รวมกันตั้งแต่ ๑๐,๐๐๐ ตารางเมตรขึ้นไป". It is unclear whether the office use must itself total >= 10,000 m2 or whether any 23 m office triggers. Engine: flag EIA at height >= 23 m or area >= 10,000 m2 and mark "confirm with ONEP". [INF]
- Hotel over 23 m does not hit item 27 (hotel is not listed in 27.1-27.4) except 27.1 (riverside, beach, national park location) [LAW]; it still hits item 30 at 80 rooms / 4,000 m2.

## Final values for the engine

| Item | Value | Source | Mark |
|---|---|---|---|
| Hotel, ย.8 allowed freely | <= 50 rooms, any road | plan ข้อ ๑๕ (๘), p.30 | LAW |
| Hotel > 50 rooms | road ROW >= 16 m or plot within 500 m of a mass-transit station; no upper cap | same | LAW |
| Office, ย.8 | <= 1,000 m2 free; 1,000-2,000 m2 ROW >= 12 m; 2,000-5,000 m2 >= 16 m; 5,000-10,000 m2 >= 30 m; each OR within 500 m of a station; > 10,000 m2 banned | plan ข้อ ๑๕ (๑๒), p.30-31 | LAW (ban: INF) |
| Threshold basis | พื้นที่ประกอบการ for office; room count for hotel; per-building vs per-plot not stated, use the whole plot's operation | ข้อ ๔ p.1 | NF/INF |
| Station radius | 500 m from "บริเวณโดยรอบสถานี", measure rule undefined | ข้อ ๑๕ | NF |
| Open space, hotel | 10% of plot (30% if any residential use) | BMA ข้อ 52(2) p.15; MR 33 ข้อ 6(2) p.2 | LAW (hotel in (2): INF) |
| Open space, office | 10% of plot (30% if any residential use) | same | LAW |
| Open space, ย.8 plan | >= 5% of total floor area, 50% permeable | ข้อ ๑๕ | LAW |
| Open space used | max(10% x plot, 5% x GFA) | derived | INF |
| Parking, hotel | 10 + 1/5 rooms (31-100), then 1/10 rooms above 100; hall 1/10 m2 | BMA ข้อ 84(2),(17) | LAW |
| Parking, office | 1 per 60 m2 of building area (applies from 300 m2) | BMA ข้อ 84(6), 83(6) | LAW |
| Parking, large building | > 2,000 m2: max(1 per 120 m2, sum of per-use) | BMA ข้อ 84(16), 1(101) | LAW |
| EIA, hotel | >= 80 rooms or >= 4,000 m2 usable | ลำดับ 30 | LAW |
| EIA, office | height >= 23 m or >= 10,000 m2 (ลำดับ 27.3); confirm reading | ลำดับ 27, 2568 | LAW/INF |
