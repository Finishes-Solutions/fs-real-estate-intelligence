// api/projects.js POST when one project's whole copy can't be stored. Nov 16-30 the project-media bucket refused
// application/json (415 invalid_mime_type), every batch holding a big project failed with 502, and since a failed
// upload also stopped the download, no device synced at all. Now the big one is named in failedIds and the rest save.
import assert from 'node:assert/strict';
process.env.SUPABASE_URL = 'https://db.test'; process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'; delete process.env.FIELD_ACCESS_CODE;
const rows = new Map(); let refuseJson = true; const puts = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url), m = opts.method || 'GET';
  if (u.pathname.startsWith('/storage/v1/object/list/')) return new Response('[]');
  if (u.pathname.startsWith('/storage/v1/object/project-media/') && m === 'POST') {
    if (refuseJson && opts.headers['Content-Type'] === 'application/json') return new Response('{"statusCode":"415","error":"invalid_mime_type","message":"mime type application/json is not supported"}', { status: 400 });
    puts.push(u.pathname); return new Response('{}');
  }
  if (u.pathname === '/rest/v1/site_projects' && m === 'GET') return new Response(JSON.stringify([]));
  if (u.pathname === '/rest/v1/site_projects' && m === 'POST') { for (const r of JSON.parse(opts.body)) rows.set(r.id, r); return new Response(''); }
  throw new Error('unexpected ' + m + ' ' + url);
};
const { default: handler, INLINE } = await import('../api/projects.js');
const mock = () => { const r = { code: 200, headers: {}, status(c) { r.code = c; return r; }, json(o) { r.body = o; return r; }, setHeader(k, v) { r.headers[k] = v; } }; return r; };
const post = async body => { const res = mock(); await handler({ method: 'POST', body, query: {}, headers: { 'x-forwarded-for': '9.9.9.9', host: 'app.test' } }, res); return res; };
const at = '2026-11-30T17:00:00.000Z', small = id => ({ id, name: id, updated: at, parcels: [] });
const big = { id: 'mw5f80sdcbfdm', name: 'Big one', updated: at, notes: 'x'.repeat(INLINE + 1000), parcels: [] };

let res = await post({ projects: [small('smallaaa'), big, small('smallbbb')], name: 'Matthew' });
assert.equal(res.code, 200, 'one unstorable project no longer fails the batch');
assert.deepEqual(res.body.savedIds.sort(), ['smallaaa', 'smallbbb']); assert.deepEqual(res.body.failedIds, ['mw5f80sdcbfdm']);
assert.match(res.body.failed[0].why, /invalid_mime_type/); assert.ok(rows.has('smallaaa') && rows.has('smallbbb') && !rows.has('mw5f80sdcbfdm'), 'the row of a project whose copy failed is not written (no summary pointing at a missing file)');

refuseJson = false; // the bucket fixed: the next try stores it
res = await post({ projects: [big], name: 'Matthew' });
assert.deepEqual(res.body.savedIds, ['mw5f80sdcbfdm']); assert.deepEqual(res.body.failedIds, []);
assert.ok(rows.get('mw5f80sdcbfdm').doc.big, 'the row keeps the summary'); assert.ok(puts.some(p => p.includes('mw5f80sdcbfdm/doc/')), 'the whole copy is in the bucket');
console.log('projects api ok: a project the bucket refuses is named and retried, the rest of the batch saves');
