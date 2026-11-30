# H-E-B OFFER · 0 FM 362, Waller TX 77484

Four ways to put an H-E-B on the 86-acre FM 362 tract (the seven parcels of the INDICAN VILLAGES OF WALLER project,
FM 362 Development LLC; 84.8 acres measured), with pricing, a pro forma and the plan-set capability it needed. Asked for
by Chuck, Nov 30, 2026. Reference: the team's aerial study of five H-E-B stores near Hockley (`docs/grocery-anchor.md`)
and Finishes Development's 61 + 25 acre site plan (the proposed thoroughfare and a labeled 100 ft pipeline).

## The options (live in Real Estate Intelligence)

| Option | Plan id | What it is | Quality check |
|---|---|---|---|
| A | `Seuf71wQaCUE` | H-E-B alone: 105,000 sf store facing FM 362 across its parking field, 40 covered curbside stalls, pharmacy drive-thru, truck court with its own truck entrance and route, H-E-B Fuel (9 pumps, 3,000 sf store) and H-E-B Car Wash at the main entrance, 7.2 ac detention, two future pad areas | READY WITH NOTES |
| B | `mnIMgyb9busA` | A + four outparcels on FM 362 (two QSR drive-thru pads, a sit-down restaurant, a bank) on a looped pad drive | READY WITH NOTES |
| C | `r8ujr9pgAdAN` | B + 43,200 sf of inline shops north of the fuel center | READY WITH NOTES |
| D | `Mn-_i9yoxhwc` | The proposed 100 ft thoroughfare through the site (traced from the 61 + 25 acre plan) with the H-E-B at its corner with FM 362, trucks in off the new road, pads at the corner and in the wedge, detention and ~50 ac of future development north of the road | READY WITH NOTES |

The only note on each is detention: the app sizes it for all 85 acres; the ponds are sized for the ~30 developed
acres at the Waller guardrail (1 ac-ft a developed acre), the future tracts bringing their own.

The live plans use 90° parking and no curbside canopy, because the live app's editor can't take angled rows, canopies
over stalls or drive-thru lanes until the Nov 30 changes are deployed. `out/option_*_angled_preview.png` show the
same options with 60° parking, the canopy and the drive-thru lanes; once deployed, send `data/option_*.edits.json` to
`plan_edit` on base plan `533ra1DVy14y` to make them live.

## Files

| File | What it is |
|---|---|
| `out/HEB_Waller_Option_{A,B,C}_Site_Plan.pdf`, `out/HEB_Waller_Option_D_Thoroughfare_Site_Plan.pdf` | The live site plan sheets, 24 x 36 |
| `out/option_{A,B,C,D}_angled_preview.png` | The same with 60° parking, curbside canopy and drive-thru lanes (needs the deploy) |
| `out/HEB_Waller_Option_A_Store_Sheets_Preview.pdf` | 12 sheets of Option A drawn with the new grocery design (C-101, A-101/201/301/601, S-101, M-101, P-101, E-201, FP-201, LS-101, G-003): rule-based design, rendered locally |
| `out/HEB_Waller_Pricing_ProForma.xlsx` | Budget, deal structures, sensitivity, program; live formulas, every input with low / base / high and its source |
| `data/option_*.edits.json` | The typed edits for each option; `option_D.live.edits.json` and `option_A.live-v1.edits.json` are the 90° versions sent to the live app |
| `data/base_plan_533ra1DVy14y.json` | The engine's fuel-station plan for the tract that every option starts from (terrain left out) |
| `data/model.json` | The base-case numbers below |
| `scripts/heb_site.mjs` | Builds each option's edits and checks them with the app's own editor and quality check |
| `scripts/model.py` | Builds the workbook and `data/model.json` |

```bash
node projects/heb-waller/scripts/heb_site.mjs projects/heb-waller/data/base_plan_533ra1DVy14y.json /tmp/D.json D          # 60° version
node projects/heb-waller/scripts/heb_site.mjs projects/heb-waller/data/base_plan_533ra1DVy14y.json /tmp/D.json D legacy   # what the live app takes today
python3 -I projects/heb-waller/scripts/model.py
```

## Base-case numbers (planning estimates)

- H-E-B tract built (Option A; D is about the same): **$64.7M** (land $4.1M, hard $48.0M, soft $5.8M, contingency $3.4M,
  interest $1.5M, fee $2.0M), about $616 a store sf including fuel, wash and land.
- Selling the 17.8 ac H-E-B tract at $5.00/sf: **$3.9M**, a **$2.9M** premium over today's raw value ($1.25/sf).
- Build-to-suit at a 7.25% rent constant and a 5.75% cap: rent $4.7M, value $81.6M, **profit $15.7M** (24%). H-E-B
  usually buys and builds its own stores, so treat this as the upside case; the sensitivity sheet shows it at other
  spreads.
- Pads (B, C): **$2.4M** net; inline shops (C): **$2.7M** profit at an 8.9% yield on cost.
- Held land once H-E-B opens: about **$2.8-3.3M** of uplift (speculative, not appraised).

## Open items

- **The H-E-B OFFER project** in Real Estate Intelligence isn't visible to the agent's tools; the plans are saved as
  plan ids. Save them to it with `save_plan_to_project` (or Save as new option) and run the feasibility study there.
- **100 ft pipeline:** labeled on the 61 + 25 acre plan, line not confirmed. If it crosses the frontage, A-C's parking
  fields may sit on it. Needs a survey or the pipeline's easement drawing.
- **Water and sewer:** no MUD or CCN found on the site; the biggest cost unknown.
- **Trade area:** ~29,200 people and $45M a year of grocery spending within 5 miles today (+42% since 2020). A
  105,000 sf store is a bet on growth.
- **Plan sets in the live app** still draw the store as 12 tenant bays until the deploy; the three volumes made today
  (jobs `VcDm0_g3L0LE`, `_aDu73k3giej`, `09bjOO0oFSgQ`; site, civil, landscape and fuel sheets are usable) should be
  remade after it, as one set (it will come in volumes over 20 MB).
- The appraisal-comps tool failed on the server today (`cad_account_bundle` missing); land values here are from the
  parcels' own 2026 appraisal values.
