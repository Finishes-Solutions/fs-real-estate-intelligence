# Grocery anchors (H-E-B and other full-line grocers)

What the app knows about laying out and drawing a full-line grocery store, where each number comes from, and what is
still missing. Added Nov 30, 2026 for the H-E-B OFFER at 0 FM 362, Waller (`projects/heb-waller`).

## Reference stores

Five H-E-B stores near Hockley, from the team's aerial site comparison (Nov 30, 2026; HCAD 2026 parcel records, H-E-B
store pages, developer site plans, Esri imagery Nov 2025-Jan 2026):

| Store | Address | Grocery tract | Full mapped site | Notes |
|---|---|---|---|---|
| Fairfield Market (656) | 28550 US-290 | 14.25 ac (+0.92 ac pad) | 78.39 ac | store fronts the main field toward US-290; pickup along the NW wall; fuel by the frontage-road entrance |
| Bridgeland (806) | 20017 Bridgeland Creek Pkwy | 15.87 ac | 23.37 ac | 128,000 sf; parallel pickup bays under a long canopy on the NW side; fuel at the east corner |
| Market at Tuckerton (709) | 9722 Fry Rd | 15.77 ac | 25.09 ac | entrances face Fry Rd; fuel canopy on the Fry Rd edge |
| Cypress Market (020) | 24224 Northwest Fwy | 14.66 ac | 38.39 ac | pickup in a signed front row; fuel beside the Barker Cypress entrance |
| Grant & Spring Cypress (698) | 14100 Spring Cypress Rd | 14.92 ac | 20.26 ac | ~90,000 sf; diagonal parking rows; pickup bays along the SE side |

Also from H-E-B's newsroom: Jordan Ranch (Katy) 116,000 sf with a 37-stall curbside zone, fuel and car wash; Fry Road
(Cypress) 100,000 sf on a 15-acre site with fuel and car wash; El Dorado (Webster) 107,000 sf with fuel and a pharmacy
drive-thru.

## Real H-E-B site plans (approved sets, received Nov 30, 2026)

- **McKinney Falls** (7016 E William Cannon Dr, Austin; Kimley-Horn, SPC-2025-0179C, sheet 13 of 63): 106,000 GSF store on
  a 16.17 ac lot with outparcel lots of 0.65-1.78 ac along both streets and a 1.58 ac fuel lot (16 MPD) at the corner.
  60° stalls 9 x 19 ft in double rows run straight out from the storefront, 18 ft one-way aisles, rounded planted end
  islands (R10'), 30 ft two-way fire lanes along the storefront and across both ends of the rows, two 10 ft walks from the
  entrances out through the field with the accessible stalls (and 5 ft access aisles) at their store end, a ~25 ft walk and
  overhang along the storefront, 90° rows with wheel stops at the store's north end, the dock and two off-street loading
  spaces at the rear, employee 90° rows along the back line, the private detention pond behind, 40 ft driveway throats
  with R25'-R30' returns, a 300 ft store radius marked.
- **Congress Ave / Slaughter** (8700 S IH-35 SB, Austin; Stantec, SP-2019-0302C): the H-E-B on its own 17.21 ac permit, the
  H-E-B Fuel station and car wash on a separate 1.94 ac lot at the corner; angled rows in front of the store.
- **Life safety sheet, PR 25-159366**: a 115,242 sf H-E-B: mercantile 81,769 sf, storage 21,523, commercial kitchen 5,490,
  business 4,893, assembly 1,567.

The H-E-B OFFER options (`projects/heb-waller`) follow these: rows 364 ft long, modules of 57 ft (the engine's 60° row:
9 x 20 ft stalls, 17 ft aisle; the McKinney set uses 9 x 19 and 18), walks aligned to the two vestibules, the accessible
stalls pinned to the modules beside them.

## What the app does with it

- **Building type `grocery`** (`lib/btypes.mjs`): 105,000 sf, about 250 ft deep, 24 ft floor to roof, 5 spaces a 1,000 sf
  (an estimate: grocers ask 4.5-5.5). Read from words naming a grocer or "grocery store" / "supermarket".
- **Plan sets** (`lib/plandesign.mjs` `isGrocery`, `groceryDesign`, `GROCERY_PROGRAM`): a retail building marked
  `btype: 'grocery'`, or over 20,000 sf and named for a grocer, is one store: Claude gets the grocery program (not the
  multi-tenant shell), and the rule-based plan it improves is a full grocery layout on a 420 x 250 ft store, stretched to
  the footprint: vestibules and front end, curbside staging (front left, door to the pickup stalls), pharmacy and clinic
  with a drive-thru window (front right), produce / center store / general merchandise, meat, deli and dairy along the
  back, prep rooms, walk-in coolers and freezers, receiving with three dock doors (back left), offices, break room.
  Occupancy M, sprinklered. Before Nov 30 a 105,000 sf "retail" building was drawn as 12 tenant bays.
- **Plan set drawings** (`lib/sheets/grocery.mjs`, used by `lib/sheets/arch.mjs`): the floor plan is a fixture plan on its own sheet
  (A-1xx, 1/16" for a 420 ft store; the roof plan on A-11x), rooms read by name so an AI-arranged store still gets them:
  checkout lanes on a 7'-6" pitch and a self-checkout pod, gondolas 4'-6" deep on a 13 ft pitch with 12 ft power aisles (the
  last rows frozen door cases), produce tables 4' x 8' and a wet rack, 4 ft service cases, reach-in door cases, pharmacy
  counter and clinic, curbside racks, receiving racks, dock levelers and baler, cart corrals. The front elevation: entry
  towers at each vestibule 15 ft above the parapet (42 ft) with the store's sign, a raised front-end parapet (33 ft) with
  clerestory glass, a canopy at 15 ft, stone wainscot and pilasters, Pharmacy and Curbside signs; sides show the towers
  behind the wall; the rear, dock seals, bumpers and a dock canopy. The rule-based store's front band is 40 ft deep and the
  center store about half the sales floor.
- **The typed editor** (`lib/siteedit.mjs`, `plan_edit`): angled parking (`angle` 60 / 45, `flow`), drive-thru lanes
  (`lane: 'drive-thru'`), rows that hold the accessible stalls (`ada`: `lib/siteplan.mjs` accessible fills them first, at
  their end nearest a building); canopies over drives and stalls, and buildings sharing a wall, are not overlaps.

## Still missing

- The layout engine does not yet place the grocery program on its own (store + curbside canopy + pharmacy lane + truck
  court + fuel + wash) from a sentence: the H-E-B options were drawn with typed edits (`projects/heb-waller/scripts/heb_site.mjs`).
  That script is the pattern to turn into an engine recipe.
- No swept-path (WB-67) check on the truck route and court; dock doors are drawn, not counted against a rule.
- Curbside stall counts and canopy sizes are from the reference stores, not an H-E-B standard (none is public).
