# H-E-B OFFER · 0 FM 362, Waller TX 77484

Four ways to put an H-E-B on the 86-acre FM 362 tract (the seven parcels of the INDICAN VILLAGES OF WALLER project,
FM 362 Development LLC; 84.8 acres measured), with pricing, a pro forma and the plan-set capability it needed. Asked for
by Chuck, Nov 30, 2026. Reference: the team's aerial study of five H-E-B stores near Hockley (`docs/grocery-anchor.md`)
and Finishes Development's 61 + 25 acre site plan (the proposed thoroughfare and a labeled 100 ft pipeline).

## The options (in the H-E-B OFFER project, `mx3jvl808anfd`)

Laid out after the approved H-E-B site plans for McKinney Falls and Congress Ave (Austin): 60° parking in double rows
run straight out from the storefront on one-way aisles, a 10 ft walk from each of the two entrances with the accessible
stalls at its store end on both sides, planted islands at every row end, 30 ft fire lanes along the storefront and across
the front of the field, the dock and truck court behind the store with its own truck route, H-E-B Fuel (9 pumps) and the
car wash on the corner of FM 362 with their own FM 362 driveway. Redrawn Nov 30 after review: no pad buildings, no parking
in the strip along FM 362, the field sized to what each option needs (rows of 364 / 290 / 250 ft) with the store pulled up
to it, Option D's pickup moved out of the field to the store's west side behind the shops, Option E redrawn.

| Project option | Is | What it is |
|---|---|---|
| A · HEB Standalone Option | yours | the outline you drew (85.7 ac), nothing laid out |
| B | Option A here | H-E-B alone (105,000 sf), 32 covered curbside stalls on its west wall, pharmacy drive-thru on its east wall, 569 stalls for 454 required, truck entrance at the west end, 7.2 ac detention |
| C | Option B here | B with 19,980 sf of inline shops attached to the store's east end (pharmacy lane behind them), 664 stalls for 538 |
| D | Option C here | C with shops on both ends (19,950 sf west, 19,980 sf east); curbside canopy (32 stalls) behind the west shops on the store's west side, in off the west drive; 699 stalls for 622 |
| E | Option D here | the proposed 100 ft thoroughfare through the site (traced from the 61 + 25 acre plan); the H-E-B faces it across a field cut off along the road by a perimeter drive, 8,010 sf of shops on its north end, curbside canopy and pharmacy lane along its south wall, dock and truck court behind it with trucks in off the new road, 503 stalls for 488 |

All four pass the app's quality check with no failures; the one note is detention (the ponds are sized for the ~30
developed acres at the Waller guardrail). Live plans: B `mfXPKAFjB5K7`, C `UTSqZzDM0jg7`, D `H0oDhQ417IjP`, E `74yeNHTrF6Ii` (opened from the project, so their headers read "0 FM 362, Waller, TX 77484 · Harris and Waller Counties"; driveways named Main entry, West entrance, Truck entrance, H-E-B Fuel entrance).
`out/option_*_angled_preview.png` are earlier versions.

## Files

| File | What it is |
|---|---|
| `out/HEB_Waller_Option_{A,B,C}_Site_Plan.pdf`, `out/HEB_Waller_Option_D_Thoroughfare_Site_Plan.pdf` | The live site plan sheets, 24 x 36 |
| `out/option_{A,B,C,D}_angled_preview.png` | The layouts drawn locally |
| `out/HEB_Waller_Store_Sheets_Preview.pdf` | The store's architecture sheets as the plan set now draws them (A-101 floor & fixture plan at 1/16", A-111 roof plan, A-201 elevations with the entry towers, A-301 sections, A-601 schedules): rule-based design, rendered locally, Dec 1 |
| `out/HEB_Waller_Pricing_ProForma.xlsx` | H-E-B budget, returns for options B-E (no pads), sensitivity, program; live formulas, every input with low / base / high and its source |
| `data/option_*.edits.json` | The typed edits that make each option from the base plan (sent to `plan_edit`) |
| `data/base_plan_533ra1DVy14y.json` | The engine's fuel-station plan for the tract that every option starts from (terrain left out) |
| `data/model.json` | The base-case numbers below |
| `scripts/heb_site.mjs` | Builds each option's edits and checks them with the app's own editor and quality check |
| `scripts/model.py` | Builds the workbook and `data/model.json` |

```bash
node projects/heb-waller/scripts/heb_site.mjs projects/heb-waller/data/base_plan_533ra1DVy14y.json /tmp/D.json D
python3 -I projects/heb-waller/scripts/model.py
```

## Base-case numbers (planning estimates)

No pad sites in any option (taken out of the layouts and the pro forma on review, Nov 30). The H-E-B itself prices the
same in every option; the options differ by the shops attached to it.

- H-E-B tract built (every option): **$64.7M** (land $4.1M, hard $48.0M, soft $5.8M, contingency $3.4M, interest $1.5M,
  fee $2.0M), about $616 a store sf including fuel, wash and land.
- Selling the 17.8 ac H-E-B tract at $5.00/sf: **$3.9M**, a **$2.9M** premium over today's raw value ($1.25/sf).
- Build-to-suit at a 7.25% rent constant and a 5.75% cap: rent $4.7M, value $81.6M, **profit $15.7M** (24%). H-E-B
  usually buys and builds its own stores, so treat this as the upside case; the sensitivity sheet shows it at other
  spreads.
- Inline shops attached to the store, at $30/sf NNN, 7.25% cap, 8.9% yield on cost: C (19,980 sf) **$1.3M** profit,
  D (39,930 sf) **$2.6M**, E (8,010 sf) **$0.5M**.

| | B · H-E-B alone | C · shops one end | D · shops both ends | E · thoroughfare |
|---|---|---|---|---|
| Land-sale structure (tract premium + shops) | $2.9M | $4.2M | $5.5M | $3.4M |
| Build-to-suit structure (BTS profit + shops) | $15.7M | $16.9M | $18.2M | $16.2M |
| Held-land uplift once H-E-B opens (speculative) | $3.3M | $3.2M | $3.1M | $3.0M |

## Open items

- **100 ft pipeline:** labeled on the 61 + 25 acre plan, line not confirmed. If it crosses the frontage, A-C's parking
  fields may sit on it. Needs a survey or the pipeline's easement drawing.
- **Water and sewer:** no MUD or CCN found on the site; the biggest cost unknown.
- **Trade area:** ~29,200 people and $45M a year of grocery spending within 5 miles today (+42% since 2020). A
  105,000 sf store is a bet on growth.
- **Plan sets:** the store is now drawn as one grocery store and a big set comes in volumes (deployed Nov 30). The three
  volumes made earlier that day (tenant bays) are superseded: make the set again from the project's options.
- The appraisal-comps tool failed on the server today (`cad_account_bundle` missing); land values here are from the
  parcels' own 2026 appraisal values.
