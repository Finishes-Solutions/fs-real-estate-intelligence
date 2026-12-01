// The backfill's date window (build/period.mjs) with fixed clocks: it ends yesterday UTC, so on the 1st of a month the
// last month is the newest one asked for (test/statewide.sh failed on Dec 1, 2026 counting December as well).
import assert from 'node:assert/strict';
import { yesterdayUTC, backfillPeriod, monthsSpanned } from '../build/period.mjs';
const iso = d => d.toISOString().slice(0, 10), at = s => new Date(s);
const win = (mode, now, env = {}) => backfillPeriod(mode, at(now), env).map(iso);

// ---- yesterday, UTC ----
assert.equal(iso(yesterdayUTC(at('2026-12-01T00:00:00Z'))), '2026-11-30', 'first of the month, just after midnight UTC');
assert.equal(iso(yesterdayUTC(at('2026-12-01T23:59:59Z'))), '2026-11-30', 'first of the month, end of the day');
assert.equal(iso(yesterdayUTC(at('2026-11-30T23:59:59Z'))), '2026-11-29', 'last of the month');
assert.equal(iso(yesterdayUTC(at('2026-12-01T03:00:00-06:00'))), '2026-11-30', '3 am Central on the 1st is already 9 am UTC on the 1st');
assert.equal(iso(yesterdayUTC(at('2026-11-30T20:00:00-06:00'))), '2026-11-30', '8 pm Central on the 30th is 2 am UTC on the 1st: UTC decides');
assert.equal(iso(yesterdayUTC(at('2027-01-01T00:00:00Z'))), '2026-12-31', 'December into January');
assert.equal(iso(yesterdayUTC(at('2028-03-01T12:00:00Z'))), '2028-02-29', 'leap-year February');
assert.equal(iso(yesterdayUTC(at('2027-03-01T12:00:00Z'))), '2027-02-28', 'ordinary February');

// ---- months a window touches ----
assert.equal(monthsSpanned('2025-01-01', '2026-11-30'), 23, 'Jan 2025 - Nov 2026');
assert.equal(monthsSpanned('2025-01-01', '2026-12-01'), 24);
assert.equal(monthsSpanned('2025-01-01', '2025-01-01'), 1, 'one day is one month');
assert.equal(monthsSpanned('2026-12-15', '2027-01-02'), 2, 'across the new year');
assert.equal(monthsSpanned('2026-12-01', '2026-11-30'), 0, 'an empty window');

// ---- the statewide test's run: PERIOD_START=2025-01-01, 3 mocked filings a month ----
const filings = now => { const [s, e] = backfillPeriod('backfill', at(now), { PERIOD_START: '2025-01-01' }); return 3 * monthsSpanned(s, e); };
assert.equal(filings('2026-12-01T20:16:00Z'), 69, 'Dec 1: through November only (the test expected 72)');
assert.equal(filings('2026-11-30T20:16:00Z'), 69, 'Nov 30: through Nov 29');
assert.equal(filings('2026-12-02T00:00:00Z'), 72, 'Dec 2: December counts');
assert.equal(filings('2027-01-01T00:00:00Z'), 72, 'Jan 1: through Dec 31');
assert.equal(filings('2027-01-02T00:00:00Z'), 75, 'Jan 2: January counts');

// ---- the windows themselves ----
assert.deepEqual(win('backfill', '2026-12-01T10:00:00Z', { PERIOD_START: '2025-01-01' }), ['2025-01-01', '2026-11-30']);
assert.deepEqual(win('backfill', '2026-12-01T10:00:00Z'), ['2023-11-01', '2026-11-30'], 'default: three years back from the end month');
assert.deepEqual(win('backfill', '2027-01-01T10:00:00Z'), ['2023-12-01', '2026-12-31'], 'default across the new year');
assert.deepEqual(win('backfill', '2028-03-01T10:00:00Z'), ['2025-02-01', '2028-02-29'], 'default ending on a leap day');
assert.deepEqual(win('recent', '2026-12-01T10:00:00Z'), ['2026-09-01', '2026-11-30'], 'recent (Tuesday): 3 months ending yesterday');
assert.deepEqual(win('recent', '2027-01-01T10:00:00Z'), ['2026-10-01', '2026-12-31'], 'recent on Jan 1');
assert.deepEqual(win('recent', '2028-03-01T10:00:00Z'), ['2027-12-01', '2028-02-29'], 'recent across a year into leap February');
assert.deepEqual(win('recent', '2026-11-29T10:00:00Z'), ['2024-12-01', '2026-11-28'], 'Sundays: 24 months');
assert.deepEqual(win('recent', '2026-12-01T10:00:00Z', { RECENT_MONTHS: '1' }), ['2026-11-01', '2026-11-30'], 'RECENT_MONTHS=1 on the 1st: last month only');
assert.deepEqual(win('recent', '2026-11-30T10:00:00Z', { RECENT_MONTHS: '1' }), ['2026-11-01', '2026-11-29'], 'RECENT_MONTHS=1 on the last day');
console.log('backfill period ok');
