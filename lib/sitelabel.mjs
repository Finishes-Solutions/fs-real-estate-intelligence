// Names for the site reports (src/sitereports.js, api/sitereport.js): the street out of a record's address line, and what a
// report on several parcels is called. Appraisal rolls often carry no street for raw land, only ", TX 77484".
// the street part of a record's address ('FM 362, TX 77484' -> 'FM 362'); '' when the roll has none (', TX 77484')
export const streetOf = s => { const x = String(s || '').split(',').map(v => v.trim()).find(Boolean) || ''; return /^(TX|TEXAS)?\s*\d{5}(-\d{4})?$/i.test(x) ? '' : x; };
// what a report on several parcels is called: "4 parcels at FM 362" from the first one with a street, else by their one
// owner or their city, else just the count
export function siteLabel(parcels) {
  const n = parcels.length, st = parcels.map(p => streetOf(p.situsStreet) || streetOf(p.situs)).find(Boolean), owners = [...new Set(parcels.map(p => p.owner).filter(Boolean))], city = parcels.map(p => p.situsCity).find(Boolean);
  if (n === 1) return st || parcels[0].propId || 'Parcel';
  return n + ' parcels' + (st ? ' at ' + st : owners.length === 1 ? ' · ' + owners[0] : city ? ' near ' + city : '');
}
