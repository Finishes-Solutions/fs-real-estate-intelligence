"""H-E-B OFFER, 0 FM 362, Waller TX: pricing and pro forma workbook for the project's site options B-E
(B the H-E-B alone, C shops on one end, D shops on both ends, E the proposed thoroughfare). No pad sites: the
restaurant and bank pads were taken out of the layouts on review (Nov 30, 2026).

Writes out/HEB_Waller_Pricing_ProForma.xlsx with live formulas (change an Inputs base value and every sheet follows)
and data/model.json (the base-case numbers the README quotes).

Quantities come from the site plans (scripts/heb_site.mjs, measured with the app's lib/siteplan.mjs). Costs, rents and
cap rates are planning assumptions for the Houston fringe in late 2026, each with a low / base / high and a source
note: they are not bids, appraisals or comps. Run: python3 -I projects/heb-waller/scripts/model.py
"""
import json
import os

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'out', 'HEB_Waller_Pricing_ProForma.xlsx')
DATA = os.path.join(HERE, '..', 'data', 'model.json')

# (key, label, low, base, high, unit, source)
INPUTS = [
    ('sec', 'LAND', None, None, None, '', ''),
    ('heb_ac', 'H-E-B tract (store, parking, curbside, truck court, fuel, car wash)', 16.0, 17.8, 20.0, 'ac', 'Measured on Option B, the H-E-B alone (scripts/heb_site.mjs); the five Hockley-area H-E-B grocery tracts run 14.25-15.87 ac (reference study, Nov 30 2026)'),
    ('pond_ac', 'Detention pond (shared)', 6.0, 7.24, 9.0, 'ac', 'Option B plan; Waller guardrail 1 ac-ft a developed acre, ~30 developed ac, ~5 ft working depth'),
    ('pond_share', 'H-E-B share of the detention pond', 0.5, 0.6, 0.75, '%', 'Assumption: pro rata to impervious area; the shops and the held land carry the rest'),
    ('site_ac', 'Whole site', 84.8, 84.8, 84.8, 'ac', 'Measured outline of the 7 parcels (appraisal rolls say 86 ac)'),
    ('land_heb_psf', 'Sale price of the H-E-B tract', 3.50, 5.00, 7.00, '$/sf', 'Assumption. Appraisal 2026: FM 362 frontage APN 12672 $3.08/sf; 19730 FM 362 (in city) $4.05/sf. Grocery-anchor tracts trade above raw frontage'),
    ('land_raw_psf', 'Raw land value, rest of the site (today)', 0.90, 1.25, 1.75, '$/sf', 'Appraisal 2026: FM 362 54.9 ac APN 10763 $1.27/sf; APN 9152 $1.56/sf'),
    ('land_anchor_psf', 'Rest of the site once H-E-B is open (held land)', 1.75, 2.50, 3.50, '$/sf', 'Assumption: an open H-E-B commonly lifts adjoining pad and residential land; speculative, not appraised'),
    ('sec', 'H-E-B STORE (105,000 SF, ONE STORY)', None, None, None, '', ''),
    ('store_sf', 'Store floor area', 90000, 105000, 128000, 'sf', 'All options; the reference H-E-Bs run 90,000-128,000 sf (Grant & Spring Cypress 90k, Jordan Ranch 116k, Bridgeland 128k)'),
    ('shell_psf', 'Shell: tilt-wall, steel joists, TPO roof, slab, storefront', 120, 140, 165, '$/sf', 'Planning estimate, Houston large-format retail shell 2026'),
    ('fitout_psf', 'Interior build-out and MEP (lighting, HVAC, plumbing, sprinklers, finishes)', 70, 90, 115, '$/sf', 'Planning estimate'),
    ('equip_psf', 'Refrigeration, cases, food-service equipment, fixtures', 55, 75, 100, '$/sf', 'Planning estimate; often furnished and installed by the grocer'),
    ('sec', 'SITE WORK (H-E-B TRACT)', None, None, None, '', ''),
    ('pave_sf', 'Paving: drives, parking, truck court, fuel lot', 330000, 354000, 380000, 'sf', 'Option B (measured on the earlier layout: drives 193,194 sf + parking 160,884 sf; the redrawn B is within this range)'),
    ('pave_psf', 'Concrete paving (6-7 in, reinforced) with curb', 8.00, 9.50, 11.50, '$/sf', 'Planning estimate, Houston'),
    ('grade_psf', 'Clearing, earthwork and fine grading, developed area', 0.50, 0.85, 1.25, '$/sf', 'Planning estimate'),
    ('pond_cy', 'Detention excavation', 55000, 70000, 85000, 'cy', '7.24 ac x ~6 ft avg cut'),
    ('pond_pcy', 'Excavation and haul / spread on site', 6, 9, 13, '$/cy', 'Planning estimate'),
    ('storm', 'Storm sewer, inlets, outfall structure', 900000, 1300000, 1800000, '$', 'Allowance'),
    ('util', 'Water, sewer, fire line extensions and fees', 1000000, 1750000, 3000000, '$', 'Allowance. No MUD or water / sewer CCN found on the site (TCEQ, PUC): service must be confirmed; the biggest site-cost unknown'),
    ('landsc', 'Landscape, irrigation, screening wall at the truck court', 450000, 650000, 900000, '$', 'Allowance'),
    ('light', 'Site lighting, signage, pylon', 350000, 500000, 750000, '$', 'Allowance'),
    ('txdot', 'FM 362 driveways and turn lanes (2-4 driveways incl. H-E-B Fuel\'s)', 450000, 750000, 1200000, '$', 'Allowance; TxDOT driveway permits, deceleration lanes likely at 7,800 vpd'),
    ('sec', 'H-E-B FUEL AND CAR WASH', None, None, None, '', ''),
    ('canopy_sf', 'Fuel canopy', 14000, 16740, 18000, 'sf', 'Every option (186 x 90 ft)'),
    ('canopy_psf', 'Canopy with lighting', 75, 90, 110, '$/sf', 'Planning estimate'),
    ('mpd', 'Pumps (MPDs)', 8, 9, 12, 'ea', 'Every option: 3 islands; H-E-B Fuel commonly 8-12 MPDs'),
    ('mpd_cost', 'Dispenser installed', 35000, 45000, 60000, '$/ea', 'Planning estimate'),
    ('ust', 'Underground tanks, piping, monitoring', 500000, 650000, 850000, '$', 'Planning estimate, 3 tanks'),
    ('cstore_sf', 'Fuel store', 2000, 3000, 4500, 'sf', 'Every option'),
    ('cstore_psf', 'Fuel store, built and fitted', 300, 375, 450, '$/sf', 'Planning estimate'),
    ('wash', 'Express car wash: tunnel, equipment, vacuums, pay stations', 2200000, 2900000, 3800000, '$', 'Planning estimate, 110-130 ft express tunnel'),
    ('sec', 'SOFT COSTS AND FINANCING', None, None, None, '', ''),
    ('soft', 'Soft costs (design, engineering, permits, testing, legal)', 0.10, 0.12, 0.15, '% hard', 'Planning estimate'),
    ('cont', 'Contingency', 0.05, 0.07, 0.10, '% hard', 'Concept stage'),
    ('fee', 'Developer fee (build-to-suit)', 0.03, 0.035, 0.05, '% cost', 'Market range'),
    ('rate', 'Construction loan rate', 0.065, 0.075, 0.085, '%', 'Late 2026 assumption'),
    ('ltc', 'Loan to cost', 0.55, 0.60, 0.65, '%', 'Assumption'),
    ('months', 'Construction months', 12, 14, 18, 'mo', 'Assumption; ~50% average draw'),
    ('sec', 'BUILD-TO-SUIT LEASE TO H-E-B', None, None, None, '', ''),
    ('rent_const', 'Rent as a share of total project cost', 0.0675, 0.0725, 0.080, '%', 'Assumption: grocery build-to-suit rents are set as a return on cost'),
    ('cap_heb', 'Cap rate, H-E-B NNN lease', 0.0525, 0.0575, 0.065, '%', 'Assumption: H-E-B is private and rarely leases; strong credit, long term'),
    ('sale_cost', 'Sale costs', 0.01, 0.015, 0.02, '%', 'Assumption'),
    ('sec', 'INLINE SHOPS ATTACHED TO THE H-E-B (OPTIONS C, D, E); NO PADS', None, None, None, '', ''),
    ('inline_sf_C', 'Inline shops, Option C (east end)', 19980, 19980, 19980, 'sf', 'Option C plan (222 x 90 ft)'),
    ('inline_sf_D', 'Inline shops, Option D (both ends)', 39930, 39930, 39930, 'sf', 'Option D plan: 19,950 sf west + 19,980 sf east'),
    ('inline_sf_E', 'Inline shops, Option E (north end)', 8010, 8010, 8010, 'sf', 'Option E plan (90 x 89 ft): all the pocket south of the road can park'),
    ('inline_cost_psf', 'Inline shops, shell + TI + their parking', 260, 300, 345, '$/sf', 'Planning estimate'),
    ('inline_rent', 'Inline rent, NNN', 26, 30, 34, '$/sf/yr', 'Assumption: new grocery-anchored shop space, NW Houston fringe'),
    ('inline_vac', 'Vacancy and credit loss', 0.05, 0.07, 0.10, '%', 'Assumption'),
    ('inline_opex', 'Unrecovered expenses', 0.02, 0.03, 0.05, '% EGI', 'Assumption'),
    ('cap_inline', 'Cap rate, inline shops', 0.065, 0.0725, 0.08, '%', 'Assumption'),
    ('inline_ac_ksf', 'Inline shops land (building and its parking) per 1,000 sf of shops', 0.06, 0.07, 0.09, 'ac', 'Footprint plus parking at the Waller ratio (about 4.2 a 1,000 sf, ~350 sf a stall with its aisle): ~0.07 ac a 1,000 sf'),
]

INK, HEAD, SUB, PCT_KEYS = '1B1E1F', 'C8673D', 'F3EFEA', {'pond_share', 'soft', 'cont', 'fee', 'rate', 'ltc', 'rent_const', 'cap_heb', 'sale_cost', 'inline_vac', 'inline_opex', 'cap_inline'}
OPTS = [('B', 'B · H-E-B alone', None), ('C', 'C · shops one end', 'inline_sf_C'), ('D', 'D · shops both ends', 'inline_sf_D'), ('E', 'E · thoroughfare', 'inline_sf_E')]
thin = Side(style='thin', color='D0CCC4')
B = Border(bottom=thin)


def build():
    wb = Workbook()
    ws = wb.active
    ws.title = 'Inputs'
    ws.append(['H-E-B OFFER · 0 FM 362, Waller TX 77484 · Inputs (change column D; low and high are for the sensitivity)'])
    ws.append(['Key', 'Input', 'Low', 'Base', 'High', 'Unit', 'Source / basis'])
    ref = {}
    for k, label, lo, base, hi, unit, src in INPUTS:
        if k == 'sec':
            ws.append(['', label]); r = ws.max_row
            for c in range(1, 8): ws.cell(r, c).fill = PatternFill('solid', fgColor=SUB); ws.cell(r, c).font = Font(bold=True, color=INK)
            continue
        ws.append([k, label, lo, base, hi, unit, src]); r = ws.max_row
        ref[k] = "Inputs!$D$%d" % r
        fmt = '0.0%' if k in PCT_KEYS else ('$#,##0.00' if 'psf' in k or k in ('land_heb_psf',) else ('$#,##0' if unit.startswith('$') else '#,##0.##'))
        for c in (3, 4, 5): ws.cell(r, c).number_format = fmt
        ws.cell(r, 4).font = Font(bold=True, color='1F4E79')
        ws.cell(r, 7).alignment = Alignment(wrap_text=True, vertical='top')
    style_head(ws, 2)
    widths(ws, [14, 58, 12, 12, 12, 9, 90])
    ws.freeze_panes = 'C3'
    R = lambda k: ref[k]

    # ---------- the build-to-suit budget for the H-E-B tract (the same in every option) ----------
    b = wb.create_sheet('H-E-B Budget')
    b.append(['H-E-B tract budget, every option (store, parking, curbside, truck court, fuel, car wash; planning estimates)'])
    b.append(['Line', 'Quantity', 'Unit', 'Rate', 'Cost', 'Note'])
    lines = [
        ('Land: H-E-B tract', f'={R("heb_ac")}', 'ac', f'={R("land_heb_psf")}*43560', 'Tract at the sale price (its value whoever builds)'),
        ('Land: H-E-B share of the detention pond', f'={R("pond_ac")}*{R("pond_share")}', 'ac', f'={R("land_raw_psf")}*43560', 'At raw land value'),
        ('Store shell', f'={R("store_sf")}', 'sf', f'={R("shell_psf")}', ''),
        ('Store build-out and MEP', f'={R("store_sf")}', 'sf', f'={R("fitout_psf")}', ''),
        ('Refrigeration, cases, equipment, fixtures', f'={R("store_sf")}', 'sf', f'={R("equip_psf")}', 'Often the grocer\'s own'),
        ('Paving and curb', f'={R("pave_sf")}', 'sf', f'={R("pave_psf")}', ''),
        ('Earthwork and grading', f'={R("heb_ac")}*43560', 'sf', f'={R("grade_psf")}', ''),
        ('Detention excavation (H-E-B share)', f'={R("pond_cy")}*{R("pond_share")}', 'cy', f'={R("pond_pcy")}', ''),
        ('Storm sewer and outfall', 1, 'ls', f'={R("storm")}', ''),
        ('Water, sewer, fire line', 1, 'ls', f'={R("util")}', 'Service provider unconfirmed'),
        ('Landscape, irrigation, screen wall', 1, 'ls', f'={R("landsc")}', ''),
        ('Site lighting and signage', 1, 'ls', f'={R("light")}', ''),
        ('FM 362 driveways and turn lanes', 1, 'ls', f'={R("txdot")}', ''),
        ('Fuel canopy', f'={R("canopy_sf")}', 'sf', f'={R("canopy_psf")}', ''),
        ('Fuel dispensers', f'={R("mpd")}', 'ea', f'={R("mpd_cost")}', ''),
        ('Tanks, piping, monitoring', 1, 'ls', f'={R("ust")}', ''),
        ('Fuel store', f'={R("cstore_sf")}', 'sf', f'={R("cstore_psf")}', ''),
        ('Express car wash', 1, 'ls', f'={R("wash")}', ''),
    ]
    first = b.max_row + 1
    for name, q, u, rate, note in lines:
        b.append([name, q, u, rate, None, note]); r = b.max_row
        b.cell(r, 5).value = f'=B{r}*D{r}'
        b.cell(r, 2).number_format = '#,##0.##'; b.cell(r, 4).number_format = '$#,##0.00'; b.cell(r, 5).number_format = '$#,##0'
    last = b.max_row
    land_rows = f'E{first}:E{first + 1}'
    hard_rows = f'E{first + 2}:E{last}'
    tot = {}
    for label, f, key in [('Land', f'=SUM({land_rows})', 'land'), ('Hard costs', f'=SUM({hard_rows})', 'hard'),
                          ('Soft costs', f'=E{{hard}}*{R("soft")}', 'soft'), ('Contingency', f'=E{{hard}}*{R("cont")}', 'cont'),
                          ('Construction interest', f'=(E{{hard}}+E{{soft}}+E{{cont}})*{R("ltc")}*{R("rate")}*{R("months")}/12*0.5', 'int'),
                          ('Developer fee', f'=(E{{hard}}+E{{soft}}+E{{cont}})*{R("fee")}', 'fee')]:
        b.append([label, None, None, None, f.format(**{k: v for k, v in tot.items()})]); tot[key] = b.max_row
        b.cell(b.max_row, 1).font = Font(bold=True); b.cell(b.max_row, 5).number_format = '$#,##0'
    b.append(['TOTAL PROJECT COST (H-E-B tract, built)', None, None, None, '=' + '+'.join(f'E{tot[k]}' for k in ['land', 'hard', 'soft', 'cont', 'int', 'fee'])])
    tot['total'] = b.max_row
    b.append(['  per sf of store', None, None, None, f'=E{tot["total"]}/{R("store_sf")}'])
    b.cell(b.max_row, 5).number_format = '$#,##0'
    for r in (tot['total'],):
        b.cell(r, 1).font = Font(bold=True, color='FFFFFF'); b.cell(r, 5).font = Font(bold=True, color='FFFFFF')
        for c in range(1, 7): b.cell(r, c).fill = PatternFill('solid', fgColor=INK)
        b.cell(r, 5).number_format = '$#,##0'
    style_head(b, 2); widths(b, [46, 14, 7, 14, 16, 40])
    BA = lambda k: f"'H-E-B Budget'!$E${tot[k]}"

    # ---------- returns ----------
    s = wb.create_sheet('Returns')
    s.append(['Returns by option and deal structure (base case; planning estimates, not an appraisal). No pad sites in any option.'])
    s.append([''] + [o[1] for o in OPTS] + ['How it is worked out'])
    cols = 'BCDE'

    def row(label, fs, how, fmt='$#,##0', bold=False):
        s.append([label] + list(fs) + [how]); r = s.max_row
        for col in range(2, 6): s.cell(r, col).number_format = fmt
        if bold:
            for col in range(1, 6): s.cell(r, col).font = Font(bold=True)
        return r
    same = lambda f: [f] * 4

    sec(s, '1 · SELL THE H-E-B TRACT TO H-E-B (H-E-B builds its own store, fuel and car wash; the common structure)')
    r_land = row('Land sale: H-E-B tract', same(f'={R("heb_ac")}*43560*{R("land_heb_psf")}'), 'acres x $/sf', bold=True)
    r_basis = row('Less: raw value of that land today', same(f'=-{R("heb_ac")}*43560*{R("land_raw_psf")}'), 'what the tract is worth without H-E-B')
    r_gain = row('Premium the H-E-B sale earns on the tract', [f'={c}{r_land}+{c}{r_basis}' for c in cols], '', bold=True)

    sec(s, '2 · BUILD-TO-SUIT, LEASE TO H-E-B, SELL THE LEASED STORE')
    r_cost = row('Total project cost (H-E-B Budget)', same(f'={BA("total")}'), 'land at sale value + hard + soft + contingency + interest + fee')
    r_rent = row('Annual rent (NNN)', [f'={c}{r_cost}*{R("rent_const")}' for c in cols], 'cost x rent constant')
    r_val = row('Value at the H-E-B cap rate', [f'={c}{r_rent}/{R("cap_heb")}' for c in cols], 'rent / cap')
    r_prof = row('Developer profit after sale costs', [f'={c}{r_val}*(1-{R("sale_cost")})-{c}{r_cost}' for c in cols], '', bold=True)
    row('Margin on cost', [f'={c}{r_prof}/{c}{r_cost}' for c in cols], '', fmt='0.0%')
    row('Yield on cost', [f'={c}{r_rent}/{c}{r_cost}' for c in cols], 'equals the rent constant', fmt='0.00%')

    sec(s, '3 · INLINE SHOPS ATTACHED TO THE STORE (C, D, E), on top of either H-E-B structure')
    sfs = [f'{R(o[2])}' if o[2] else '0' for o in OPTS]
    r_isf = row('Inline shops, sf', [f'={x}' for x in sfs], 'from the plans', fmt='#,##0')
    r_iac = row('Inline shops land, ac', [f'={c}{r_isf}/1000*{R("inline_ac_ksf")}' for c in cols], 'sf / 1,000 x ac per 1,000 sf', fmt='#,##0.00')
    r_ic = row('Inline shops: cost', [f'={c}{r_isf}*{R("inline_cost_psf")}+{c}{r_iac}*43560*{R("land_raw_psf")}' for c in cols], 'shell + TI + parking + land at raw value')
    r_noi = row('Inline shops: NOI', [f'={c}{r_isf}*{R("inline_rent")}*(1-{R("inline_vac")})*(1-{R("inline_opex")})' for c in cols], 'rent x occupancy, less unrecovered expenses')
    r_iv = row('Inline shops: value', [f'={c}{r_noi}/{R("cap_inline")}' for c in cols], 'NOI / cap')
    r_ip = row('Inline shops: profit', [f'={c}{r_iv}*(1-{R("sale_cost")})-{c}{r_ic}' for c in cols], '', bold=True)
    row('Inline shops: yield on cost', [f'=IF({c}{r_ic}>0,{c}{r_noi}/{c}{r_ic},"-")' for c in cols], '', fmt='0.00%')

    sec(s, '4 · THE HELD LAND (what H-E-B does for the rest of the 85 acres; speculative)')
    held = f'({R("site_ac")}-{R("heb_ac")}-{R("pond_ac")})'
    r_held = row('Held acres (not the H-E-B tract, the shops or the pond)', [f'={held}-{c}{r_iac}' for c in cols[:3]] + [f'={held}-{cols[3]}{r_iac}-3.8'], 'E also less ~3.8 ac of road right of way', fmt='#,##0.0')
    r_up = row('Uplift on held land once H-E-B is open', [f'={c}{r_held}*43560*({R("land_anchor_psf")}-{R("land_raw_psf")})' for c in cols], 'acres x ($/sf after - $/sf today); not appraised')

    sec(s, 'SUMMARY')
    row('Land-sale structure: tract premium + inline profit', [f'={c}{r_gain}+{c}{r_ip}' for c in cols], '', bold=True)
    row('Build-to-suit structure: BTS profit + inline profit', [f'={c}{r_prof}+{c}{r_ip}' for c in cols], '', bold=True)
    row('Either, plus the held-land uplift (speculative)', [f'={c}{r_up}' for c in cols], 'add to either line above')
    style_head(s, 2); widths(s, [58, 18, 18, 18, 18, 60])

    # ---------- sensitivity: build-to-suit profit by rent constant and cap rate ----------
    t = wb.create_sheet('Sensitivity')
    t.append(['Build-to-suit profit on the H-E-B (every option) by rent constant (down) and H-E-B cap rate (across)'])
    caps = [0.0525, 0.055, 0.0575, 0.06, 0.0625, 0.065]
    rents = [0.0675, 0.07, 0.0725, 0.075, 0.0775, 0.08]
    t.append(['Rent constant \\ cap'] + caps)
    for rc in rents:
        t.append([rc] + [None] * len(caps)); r = t.max_row
        t.cell(r, 1).number_format = '0.00%'
        for j, cp in enumerate(caps):
            c = t.cell(r, j + 2)
            c.value = f"='H-E-B Budget'!$E${tot['total']}*$A{r}/{get_column_letter(j + 2)}$2*(1-{R('sale_cost')})-'H-E-B Budget'!$E${tot['total']}"
            c.number_format = '$#,##0,,"M";[Red]-$#,##0,,"M"'
    for j in range(len(caps)): t.cell(2, j + 2).number_format = '0.00%'
    t.append([])
    t.append(['Land-sale premium (H-E-B tract) by sale price ($/sf)'])
    t.append(['$/sf'] + [3.5, 4.0, 4.5, 5.0, 5.5, 6.0, 7.0]); hr = t.max_row
    t.append(['Premium'] + [None] * 7); r = t.max_row
    for j in range(7):
        t.cell(r, j + 2).value = f"={R('heb_ac')}*43560*({get_column_letter(j + 2)}{hr}-{R('land_raw_psf')})"
        t.cell(r, j + 2).number_format = '$#,##0,,.0"M"'; t.cell(hr, j + 2).number_format = '$0.00'
    style_head(t, 2); widths(t, [22] + [13] * 7)

    # ---------- the program, from the plans ----------
    p = wb.create_sheet('Program')
    p.append(['What each option draws (measured from the site plans)'])
    p.append([''] + [o[1] for o in OPTS])
    for row_ in [
        ('Project option id (REI)', 'mx3r0cfnpiivp', 'mx3r0dcxqts5z', 'mx3r0e6ef48uy', 'mx3r0f5px8kae'),
        ('Live plan id (REI)', 'mfXPKAFjB5K7', 'UTSqZzDM0jg7', 'H0oDhQ417IjP', '74yeNHTrF6Ii'),
        ('H-E-B store, sf', 105000, 105000, 105000, 105000),
        ('Inline shops attached to the store, sf', 0, 19980, 39930, 8010),
        ('Pad sites', 'none', 'none', 'none', 'none'),
        ('H-E-B Fuel: pumps / store sf', '9 MPDs · 3,000 sf', '9 MPDs · 3,000 sf', '9 MPDs · 3,000 sf', '9 MPDs · 3,000 sf'),
        ('H-E-B Car Wash (express tunnel)', '110 ft', '110 ft', '110 ft', '110 ft'),
        ('Curbside pickup stalls (covered)', 32, 32, 32, 32),
        ('FM 362 driveways (incl. H-E-B Fuel)', 4, 3, 3, 2),
        ('Floor area, sf', 110420, 130400, 150350, 118430),
        ('Parking drawn / required (Waller guardrails)', '569 / 454', '664 / 538', '699 / 622', '503 / 488'),
        ('Detention pond, ac', 7.24, 7.24, 7.24, 8.23),
        ('Quality check (live)', 'READY WITH NOTES', 'READY WITH NOTES', 'READY WITH NOTES', 'READY WITH NOTES'),
        ('Proposed thoroughfare ROW on the site', '-', '-', '-', 'about 3.8 ac (100 ft x ~1,650 ft), proposed, by others'),
    ]:
        p.append(list(row_))
    style_head(p, 2); widths(p, [44, 22, 22, 22, 44])

    n = wb.create_sheet('Notes')
    for line in [
        'H-E-B OFFER · 0 FM 362, Waller TX 77484 · pricing and pro forma, November 30, 2026 (Real Estate Intelligence with Claude).',
        'Planning estimates for feasibility and the offer discussion: not bids, not an appraisal, not a promise of any return.',
        'Quantities: the site plans in this folder, measured with the app (lib/siteplan.mjs). Prices: assumptions with their basis on the Inputs sheet.',
        'Biggest unknowns: water / sewer service (no MUD or CCN found on the site), FM 362 access and turn lanes (TxDOT), detention outfall, the H-E-B tract price.',
        'Trade area: about 29,200 people and $45M a year of grocery spending within 5 miles, 52,800 people and $89M within 10 (ACS 2020-2024, BLS CE model), growing 29-52% since 2020.',
        'A 105,000 sf H-E-B usually needs a larger trade area than that today: the store is a bet on the growth, which H-E-B itself would underwrite.',
        'No pad sites: the restaurant and bank pads were taken out of the layouts on review (Nov 30, 2026); their land is held with the rest of the site. Option E: the H-E-B tract budget applies to it as well: the same store, fuel, car wash and about the same paving. The proposed thoroughfare takes about 3.8 ac of right of way (assumed dedicated and built by others) and gives the land north of it a second frontage; not priced here.',
        'A 100 ft major pipeline is labeled on the 61 + 25 acre plan: its exact line is not confirmed for these layouts; a survey or the pipeline company\'s easement drawing is needed before any option is relied on.',
        'Reference stores: Fairfield (28550 US-290), Bridgeland (20017 Bridgeland Creek Pkwy, 128,000 sf), Market at Tuckerton (9722 Fry Rd), Cypress Market (24224 Northwest Fwy), Grant and Spring Cypress (14100 Spring Cypress Rd, ~90,000 sf): grocery tracts 14.25-15.87 ac.',
    ]:
        n.append([line])
    widths(n, [160])
    wb.save(OUT)
    return tot


def sec(s, title):
    s.append([title]); r = s.max_row
    for c in range(1, 6): s.cell(r, c).fill = PatternFill('solid', fgColor=SUB); s.cell(r, c).font = Font(bold=True, color=INK)


def style_head(ws, r):
    ws.cell(1, 1).font = Font(bold=True, size=13, color=INK)
    for c in range(1, ws.max_column + 1):
        x = ws.cell(r, c); x.font = Font(bold=True, color='FFFFFF'); x.fill = PatternFill('solid', fgColor=HEAD); x.border = B


def widths(ws, ws_):
    for i, w in enumerate(ws_): ws.column_dimensions[get_column_letter(i + 1)].width = w


def base_numbers():
    """The base case worked in Python (the same arithmetic as the workbook's formulas) for data/model.json and the README."""
    v = {k: base for k, _, _, base, _, _, _ in INPUTS if k != 'sec'}
    sf_ac = 43560
    land = v['heb_ac'] * sf_ac * v['land_heb_psf'] + v['pond_ac'] * v['pond_share'] * sf_ac * v['land_raw_psf']
    hard = (v['store_sf'] * (v['shell_psf'] + v['fitout_psf'] + v['equip_psf']) + v['pave_sf'] * v['pave_psf'] + v['heb_ac'] * sf_ac * v['grade_psf']
            + v['pond_cy'] * v['pond_share'] * v['pond_pcy'] + v['storm'] + v['util'] + v['landsc'] + v['light'] + v['txdot']
            + v['canopy_sf'] * v['canopy_psf'] + v['mpd'] * v['mpd_cost'] + v['ust'] + v['cstore_sf'] * v['cstore_psf'] + v['wash'])
    soft, cont = hard * v['soft'], hard * v['cont']
    intr = (hard + soft + cont) * v['ltc'] * v['rate'] * v['months'] / 12 * 0.5
    fee = (hard + soft + cont) * v['fee']
    total = land + hard + soft + cont + intr + fee
    rent = total * v['rent_const']; value = rent / v['cap_heb']; bts = value * (1 - v['sale_cost']) - total
    premium = v['heb_ac'] * sf_ac * (v['land_heb_psf'] - v['land_raw_psf'])
    held = v['site_ac'] - v['heb_ac'] - v['pond_ac']
    up = lambda ac: ac * sf_ac * (v['land_anchor_psf'] - v['land_raw_psf'])
    r = lambda x: round(x)
    inline, summary, uplift = {}, {'land_sale': {}, 'build_to_suit': {}}, {}
    for o, _, key in OPTS:
        isf = v[key] if key else 0; iac = isf / 1000 * v['inline_ac_ksf']
        icost = isf * v['inline_cost_psf'] + iac * sf_ac * v['land_raw_psf']
        inoi = isf * v['inline_rent'] * (1 - v['inline_vac']) * (1 - v['inline_opex']); iprof = inoi / v['cap_inline'] * (1 - v['sale_cost']) - icost
        if isf: inline[o] = {'sf': isf, 'acres': round(iac, 2), 'cost': r(icost), 'noi': r(inoi), 'profit': r(iprof), 'yield': round(inoi / icost, 4)}
        uplift[o] = r(up(held - iac - (3.8 if o == 'E' else 0)))
        summary['land_sale'][o] = r(premium + iprof); summary['build_to_suit'][o] = r(bts + iprof)
    return {'heb_budget': {'land': r(land), 'hard': r(hard), 'soft': r(soft), 'contingency': r(cont), 'interest': r(intr), 'fee': r(fee), 'total': r(total), 'per_store_sf': r(total / v['store_sf'])},
            'land_sale': {'price': r(v['heb_ac'] * sf_ac * v['land_heb_psf']), 'premium_over_raw': r(premium)},
            'build_to_suit': {'rent': r(rent), 'value': r(value), 'profit': r(bts), 'margin': round(bts / total, 4)},
            'pads': 'none', 'inline': inline, 'held_land_uplift': uplift, 'summary': summary}

if __name__ == '__main__':
    build()
    m = base_numbers()
    with open(DATA, 'w') as f: json.dump(m, f, indent=1)
    print(json.dumps(m, indent=1))
