// Safeguards before new filings replace the last good data: the build refuses to publish an empty or collapsed list.
// (The whole run stops; data/ is left as it was, and the next run tries again.) ALLOW_SHRINK=1 forces a publish.
export const SHRINK_MIN = 200, SHRINK_RATIO = 0.5;

// counts of the previous filings and the new TABS rows by county; a county with a solid history that comes back
// empty or under half its previous size is a sign of a failed or truncated source, not of a quiet month
export function shrinkProblems(prevFilings, rows, counties, { min = SHRINK_MIN, ratio = SHRINK_RATIO } = {}) {
  const names = counties.map(c => c.name), prevHere = prevFilings.filter(f => names.includes(f.county));
  const out = [];
  if (prevHere.length && !rows.length) return [`TABS returned 0 filings vs ${prevHere.length} last run`];
  if (prevHere.length > min && rows.length < prevHere.length * ratio) out.push(`TABS returned ${rows.length} filings vs ${prevHere.length} last run`);
  for (const n of names) {
    const was = prevHere.filter(f => f.county === n).length, now = rows.filter(r => r._county === n).length;
    if (was > min && now < was * ratio) out.push(`${n}: ${now} filings vs ${was} last run`);
  }
  return out;
}
export function checkShrink(prevFilings, rows, counties, env = process.env) {
  const problems = shrinkProblems(prevFilings, rows, counties);
  if (problems.length && !env.ALLOW_SHRINK) throw new Error('refusing to overwrite the last good filings: ' + problems.join('; ') + ' (set ALLOW_SHRINK=1 to force)');
  return problems;
}

// ---- removals: every filing that leaves the published list must be explained ----
// The rolling window moves (e.g. Dec 1 2024 – Nov 29 2026 → Jan 1 2025 – Dec 1 2026), so filings registered before the
// new start drop out: expected. Anything else that disappears is not:
//   agedOut      registration date before the new window start (or after its end): expected
//   vanished     inside the window but TDLR no longer lists it (a truncated or failed list, or a withdrawn filing)
//   lostLocation still listed by TDLR but no longer mapped (a geocoding regression)
//   unknownDate  no registration date to judge by
// prevFilings: the last published filings for the counties this run covers; rows: this run's TABS list rows (all of
// them, mapped or not); freshIds: the ids of the filings about to be published.
export const REMOVAL_MIN = 25, REMOVAL_RATIO = 0.02;
export function classifyRemovals(prevFilings, rows, freshIds, { start, end }) {
  const listed = new Set(rows.map(r => r.ProjectNumber)), keep = freshIds instanceof Set ? freshIds : new Set(freshIds);
  const out = { agedOut: [], vanished: [], lostLocation: [], unknownDate: [] };
  for (const f of prevFilings) {
    if (keep.has(f.id)) continue;
    const reg = String(f.reg || '').slice(0, 10), inside = /^\d{4}-\d\d-\d\d$/.test(reg) ? reg >= start && reg <= end : null;
    const item = { id: f.id, reg: reg || null, county: f.county };
    if (listed.has(f.id)) out.lostLocation.push(item);
    else if (inside === false) out.agedOut.push(item);
    else if (inside === null) out.unknownDate.push(item);
    else out.vanished.push(item);
  }
  return out;
}
// throws (unless ALLOW_SHRINK) when the unexpected removals exceed max(REMOVAL_MIN, REMOVAL_RATIO × previous count)
export function checkRemovals(removals, prevCount, env = process.env, { min = REMOVAL_MIN, ratio = REMOVAL_RATIO } = {}) {
  const bad = removals.vanished.length + removals.lostLocation.length + removals.unknownDate.length, limit = Math.max(min, Math.ceil(prevCount * ratio));
  const msg = `${bad} filings would disappear from inside the window (vanished ${removals.vanished.length}, lost location ${removals.lostLocation.length}, no date ${removals.unknownDate.length}; limit ${limit})`;
  if (bad > limit && !env.ALLOW_SHRINK) throw new Error('refusing to publish: ' + msg + ' (set ALLOW_SHRINK=1 to force)');
  return { unexpected: bad, limit, message: bad ? msg : '' };
}

// ---- cache pruning: only entries that provably left the window are deleted ----
// keyId maps a cache key to its project number (the AI cache keys are "<id>:<hash>"); regOf(id) gives a registration
// date when one is known (this run's rows, the last published filings, or the date stored in the cache entry).
//   - registered before the window start: deleted (expected)
//   - registered inside the window: kept (unexpected: reported, never deleted)
//   - no known date: deleted only when such entries are few (≤ unknownMax); otherwise all are kept and reported
//   - if the deletions would remove more than maxRatio of the cache, nothing is deleted this run
// liveKeys (optional): the exact keys still in use; an entry of a live filing under another key (an AI summary of an
// older scope text) is superseded and deleted.
export function pruneCache(cache, liveIds, { regOf, start, keyId = k => k.split(':')[0], liveKeys = null, maxRatio = 0.25, unknownMax = 50 } = {}) {
  const live = liveIds instanceof Set ? liveIds : new Set(liveIds), res = { deleted: 0, agedOut: 0, superseded: 0, keptInWindow: [], unknownDate: [], held: '' };
  const plan = Object.keys(cache).filter(k => liveKeys && live.has(keyId(k)) && !liveKeys.has(k)); res.superseded = plan.length;
  const gone = Object.keys(cache).filter(k => !live.has(keyId(k)));
  for (const k of gone) {
    const reg = regOf(keyId(k), cache[k]);
    if (reg && reg < start) plan.push(k), res.agedOut++;
    else if (reg) res.keptInWindow.push({ key: k, reg });
    else res.unknownDate.push(k);
  }
  if (res.unknownDate.length <= unknownMax) plan.push(...res.unknownDate);
  const total = Object.keys(cache).length;
  if (total && plan.length > total * maxRatio) { res.held = `would delete ${plan.length} of ${total} entries (over ${Math.round(maxRatio * 100)}%); nothing deleted`; return res; }
  for (const k of plan) delete cache[k];
  res.deleted = plan.length;
  return res;
}
