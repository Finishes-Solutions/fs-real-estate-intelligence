// The backfill's date window (build/backfill.mjs), kept apart so the tests can check it with a fixed clock.
// Everything is in UTC. The window ends yesterday: today's filings are still coming in.
//   backfill / auto / one county: PERIOD_START (YYYY-MM-DD) or the first of the month three years back -> yesterday
//   recent: the first of the month RECENT_MONTHS back (default 3; 24 on Sundays) -> yesterday

// yesterday, UTC midnight
export function yesterdayUTC(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
}

// [start, end] for a run started at `now`
export function backfillPeriod(mode, now = new Date(), env = process.env) {
  const end = yesterdayUTC(now);
  if (mode === 'recent') {
    const months = +(env.RECENT_MONTHS || (now.getUTCDay() === 0 ? 24 : 3));
    return [new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - (months - 1), 1)), end];
  }
  return [env.PERIOD_START ? new Date(env.PERIOD_START) : new Date(Date.UTC(end.getUTCFullYear() - 3, end.getUTCMonth(), 1)), end];
}

// calendar months the window touches, first and last included (build/tabs.mjs asks TDLR once per month)
export function monthsSpanned(start, end) {
  const s = new Date(start), e = new Date(end);
  return e < s ? 0 : (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + e.getUTCMonth() - s.getUTCMonth() + 1;
}
