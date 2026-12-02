// MCP location resolver: "Town, TX ZIP" with no street (AMP agents sent "Hockley, TX 77447" and "Cypress, TX 77429" to
// demographics and got "no match"). The Census street geocoder never matches those, and postal towns like Hockley and
// Cypress are not Census places, so the ZIP area's internal point is used, flagged approximate. Offline: fetch is mocked.
import assert from 'node:assert/strict';
import { resolve, zipOf, TIGER_ZCTA, UserError } from '../lib/mcp/resolve.mjs';

const json = o => new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } });
const ZCTA = { 77447: ['+30.0552811', '-095.8247778'], 77429: ['+29.9952774', '-095.6650404'] }; // shapes of the live layer's string fields
let seen = [], zctaDown = false;
const fetchImpl = async url => {
  const u = new URL(String(url)); seen.push(u.host + u.pathname);
  if (u.pathname.endsWith('/onelineaddress')) return json({ result: { addressMatches: [] } }); // no street: no match, as live
  if (String(url).startsWith(TIGER_ZCTA)) {
    if (zctaDown) return new Response('down', { status: 503 });
    const z = (u.searchParams.get('where').match(/'(\d{5})'/) || [])[1], p = ZCTA[z];
    return json({ features: p ? [{ attributes: { ZCTA5: z, INTPTLAT: p[0], INTPTLON: p[1] } }] : [] });
  }
  return json({});
};
assert.equal(zipOf('Hockley, TX 77447'), '77447'); assert.equal(zipOf('77429'), '77429'); assert.equal(zipOf('Hockley, TX'), null);
assert.equal(zipOf('12 Main St, Springfield, IL 62701'), null, 'only Texas ZIPs');

for (const [addr, zip, lon] of [['Hockley, TX 77447', '77447', -95.82478], ['Cypress, TX 77429', '77429', -95.66504], ['77447', '77447', -95.82478]]) {
  seen = [];
  const r = await resolve({ address: addr }, { fetchImpl });
  assert.equal(r.geocode.quality, 'ZIP area center', addr); assert.equal(r.center[0], lon);
  assert.ok(r.notes.some(n => n.includes('center of ZIP ' + zip) && /approximate/.test(n)), 'the agent is told it is approximate');
  assert.ok(seen.some(s => s.endsWith('/onelineaddress')), 'a street match is still tried first');
}
// a town on the app's list wins over the ZIP; an unknown ZIP is still a clear "no match"; a ZIP layer outage is an error, not "no match"
seen = []; const katy = await resolve({ address: 'Katy, TX 77494' }, { fetchImpl });
assert.equal(katy.geocode.quality, 'town center');
await assert.rejects(resolve({ address: 'Nowhere, TX 79999' }, { fetchImpl }), e => e instanceof UserError && /5-digit Texas ZIP/.test(e.message));
zctaDown = true;
await assert.rejects(resolve({ address: 'Hockley, TX 77447' }, { fetchImpl }), e => !(e instanceof UserError) && /ZIP layer didn’t answer/.test(e.message));
console.log('mcp resolve: town + ZIP ok');
