// Data-quality report for the nightly refresh (data/quality.json + data/quality.md).
// The workflow can finish green while a source quietly kept old data or skipped rows; this report says so for every source:
//   ok        refreshed (or confirmed current) this run
//   degraded  refreshed, but incomplete: some lookups failed or a provider was switched off mid-run
//   stale     this run could not refresh it; the last good data is still published (lastSuccess says from when)
//   failed    could not refresh it and there is no earlier good data
// Each source carries its data vintage, retries, the error if any, and the last run it succeeded. The overall status is the
// worst of them. The markdown goes to the run log, the GitHub job summary and the data pull request; non-ok sources also
// become workflow warnings, and QUALITY_STRICT=1 makes the run fail on anything worse than ok.
export const ORDER = ['ok', 'degraded', 'stale', 'failed'];
export const worst = statuses => statuses.reduce((a, s) => ORDER.indexOf(s) > ORDER.indexOf(a) ? s : a, 'ok');

// geocoding: ok when every lookup reached an answer; degraded when rows errored or a provider was switched off
export function geocodeStatus(g) {
  if (!g || g.lookups == null) return { status: 'ok', detail: 'no lookups this run' };
  const off = g.providersDown || [];
  if (g.errored || off.length) return { status: 'degraded', detail: `${g.errored} of ${g.lookups} lookups hit a provider failure (retried next run)` + (off.length ? `; switched off: ${off.join(', ')}` : '') };
  return { status: 'ok', detail: `${g.lookups} lookups, ${g.missed} genuine misses` };
}

// sources: { name: { status, vintage?, detail?, retries?, error? } }. prev: the previous quality.json (for lastSuccess).
export function buildQuality({ built, period, prev, sources, geocode, removals, cache }) {
  const out = {};
  for (const [name, s] of Object.entries(sources)) {
    const last = prev?.sources?.[name]?.lastSuccess || null;
    out[name] = { status: s.status, ...(s.vintage ? { vintage: s.vintage } : {}), ...(s.detail ? { detail: s.detail } : {}), ...(s.retries ? { retries: s.retries } : {}),
      ...(s.error ? { error: String(s.error).slice(0, 240) } : {}), lastSuccess: s.status === 'ok' || s.status === 'degraded' ? built : (s.lastGood || last) };
  }
  const unexpected = removals ? removals.vanished.length + removals.lostLocation.length + removals.unknownDate.length : 0;
  return {
    built, ...(period ? { period } : {}), overall: worst(Object.values(out).map(s => s.status).concat(unexpected ? ['degraded'] : [])),
    sources: out,
    ...(geocode ? { locations: { ...geocode.precision, approximate: (geocode.precision?.street || 0) + (geocode.precision?.intersection || 0) + (geocode.precision?.city || 0) },
      geocode: { lookups: geocode.lookups, missed: geocode.missed, errored: geocode.errored, erroredBy: geocode.erroredBy, skipped: geocode.skipped, retained: geocode.retained, retries: geocode.retries, providers: geocode.providers } } : {}),
    ...(removals ? { removals: { agedOut: removals.agedOut.length, vanished: removals.vanished, lostLocation: removals.lostLocation, unknownDate: removals.unknownDate, ...(removals.window ? { window: removals.window } : {}) } } : {}),
    ...(cache ? { cache } : {}),
  };
}

const ICON = { ok: 'ok', degraded: 'DEGRADED', stale: 'STALE', failed: 'FAILED' };
const esc = s => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
export function renderMarkdown(q) {
  const L = [`### Data quality: ${ICON[q.overall]}`, '', `Built ${q.built}${q.period ? ` · window ${q.period.start} → ${q.period.end}` : ''}`, '',
    '| Source | Status | Vintage | Retries | Last success | Notes |', '|---|---|---|---|---|---|'];
  for (const [n, s] of Object.entries(q.sources)) L.push(`| ${n} | ${ICON[s.status]} | ${esc(s.vintage || '')} | ${s.retries || 0} | ${esc((s.lastSuccess || 'never').slice(0, 10))} | ${esc(s.error ? s.error : s.detail || '')} |`);
  if (q.locations) {
    const l = q.locations;
    L.push('', `**Locations:** ${l.exact} exact, ${l.address} at a house number, ${l.street} on the street, ${l.intersection} at a junction, ${l.city} at the town center (approximate total ${l.approximate}), ${l.unmapped} unmapped`);
    const g = q.geocode; L.push(`**Geocoding:** ${g.lookups} lookups, ${g.missed} genuine misses cached, ${g.errored} provider failures (not cached), ${g.skipped} left for a later run, ${g.retained} kept an earlier point, ${g.retries} retries`);
    const pv = Object.entries(g.providers || {}).map(([n, p]) => `${n} ${p.requests} req / ${p.retries} retries / ${p.failures} failed${p.down ? ' (switched off: ' + p.downReason + ')' : ''}`);
    if (pv.length) L.push('', ...pv.map(x => '- ' + esc(x)));
  }
  if (q.removals) {
    const r = q.removals, un = r.vanished.length + r.lostLocation.length + r.unknownDate.length;
    L.push('', `**Removed filings:** ${r.agedOut} left the window${r.window ? ` (${r.window.from} → ${r.window.to})` : ''}; ${un} unexpected` + (un ? ` (vanished ${r.vanished.length}, lost location ${r.lostLocation.length}, no date ${r.unknownDate.length})` : ''));
    for (const x of [...r.vanished, ...r.lostLocation, ...r.unknownDate].slice(0, 20)) L.push(`- ${x.id} ${x.reg || 'no date'} ${x.county || ''}`);
  }
  if (q.cache) for (const [n, c] of Object.entries(q.cache)) L.push(`**${n} cache:** ${c.deleted} deleted (${c.agedOut} left the window)` + (c.keptInWindow ? `, ${c.keptInWindow} kept (inside the window)` : '') + (c.unknownDate ? `, ${c.unknownDate} without a date` : '') + (c.held ? ` — ${c.held}` : ''));
  return L.join('\n') + '\n';
}
// GitHub Actions workflow commands for every source that is not ok
export const annotations = q => Object.entries(q.sources).filter(([, s]) => s.status !== 'ok')
  .map(([n, s]) => `::warning title=Data quality: ${n} ${s.status}::${String(s.error || s.detail || '').replace(/[\r\n]+/g, ' ').slice(0, 300)}`);
