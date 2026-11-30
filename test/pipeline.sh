#!/usr/bin/env bash
# Offline end-to-end test of `node build.mjs`: two runs against mocked services. The second run must hit the caches.
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/data"; cp data/regions.json "$T/data/"; node test/fixture.mjs >/dev/null
node -e "const fs=require('fs');const g=JSON.parse(fs.readFileSync('test/.data/geo.json'));const {createHash}=require('crypto');g._regions=createHash('sha1').update(JSON.stringify(JSON.parse(fs.readFileSync('data/regions.json')))+'2').digest('hex').slice(0,12);fs.writeFileSync('$T/data/geo.json',JSON.stringify(g))"
run() { MOCK_LOG="$T/calls$1.log" DATA_DIR="$T/data/" OPENAI_API_KEY=sk-test ONLY=Waller,Austin PERIOD_START=2026-06-01 PERIOD_END=2026-08-31 ${2:-} node --import ./test/mock-net.mjs build.mjs > "$T/out$1.log" 2>&1 || { cat "$T/out$1.log"; exit 1; }; }
run 1 "env AREA=1 AREA_NEWS_TOWNS=1"; run 2 "env BUMP=1"
# TDLR down (a 503 maintenance page, then an HTML page with a 200): the run still finishes (markets, area, the rest),
# with the status in the log and the filings, change feed and TABS cache untouched
sum() { sha1sum "$T/data/filings.json" "$T/data/changes.json" "$T/data/cache/tabs.json" | cut -c1-40 | tr '\n' ' '; }
before=$(sum)
fail() { MOCK_LOG="$T/calls$1.log" DATA_DIR="$T/data/" OPENAI_API_KEY=sk-test ONLY=Waller,Austin PERIOD_START=2026-06-01 PERIOD_END=2026-08-31 env "${@:2}" node --import ./test/mock-net.mjs build.mjs > "$T/out$1.log" 2>&1 || { echo "run $1 should have skipped TDLR and finished"; cat "$T/out$1.log"; exit 1; }; grep -q "TDLR TABS is down; filings skipped this run" "$T/out$1.log"; }
fail 3 MOCK_TABS_DOWN=1; grep -q "attempt 1/6: 503, Retry-After 7200 s" "$T/out3.log"; grep -q "asked to wait 7200 s, over the 60 s cap" "$T/out3.log"; grep -q "(TABS list Waller " "$T/out3.log"
[ "$(grep -c SearchProjects "$T/calls3.log")" = 1 ] || { echo "a long Retry-After should stop the retries at once"; exit 1; }
fail 4 MOCK_TABS_HTML=1; grep -q "answered 200 with something other than JSON (maintenance page?)" "$T/out4.log"
[ "$(sum)" = "$before" ] || { echo "filings changed during a TDLR outage"; exit 1; }
echo "tdlr down: filings skipped and kept, rest of the run finished"
n() { grep -c "$2" "$T/calls$1.log" || true; }
echo "run1: details $(n 1 'TABS\*') census $(n 1 census.gov/geocoder) openai $(n 1 chat/completions)"
echo "run2: details $(n 2 'TABS\*') census $(n 2 census.gov/geocoder) openai $(n 2 chat/completions)"
node -e "
const fs=require('fs'), d=JSON.parse(fs.readFileSync('$T/data/filings.json')), ch=JSON.parse(fs.readFileSync('$T/data/changes.json')), m=JSON.parse(fs.readFileSync('$T/data/market.json'));
const a=require('assert');
a.ok(d.filings.length>=15&&d.filings.length+d.unmapped===18,'18 filings, implausible geocodes dropped'); a.ok(d.filings.every(f=>f.use==='Medical'&&f.dev==='Acme Holdings'),'enriched');
const f0=d.filings.find(f=>f.id.endsWith('0')), f2=d.filings.find(f=>f.id.endsWith('2'));
a.ok(!f0.tsE&&!f0.teE,'filed dates kept'); a.ok(f2.tsE&&f2.teE&&f2.te>f2.ts,'inferred dates flagged');
a.ok(d.filings.some(f=>f.arch==='PGAL'),'design firm captured'); a.ok(d.filings.every(f=>f.owner==='Acme Holdings, L.L.C.'),'owner');
a.equal(ch.runs.length,2); a.equal(ch.runs[1].items.length,0,'first run has no diff'); a.equal(ch.runs[0].items.filter(x=>x.k==='cost').length,d.filings.filter(f=>f.id.endsWith('0')).length,'cost bumps detected');
a.ok(d.filings.some(f=>f.gp==='txaddr'),'address points used');
a.ok(m.tracts.length>=1&&m.year,'market built');
const ar=JSON.parse(fs.readFileSync('$T/data/area.json')); a.ok(ar.built&&ar.counties.length===7,'area.json written even with every area source unreachable');
console.log('pipeline ok:',d.filings.length,'filings,',ch.runs[0].items.length,'changes, market',m.year,'vs',m.baseYear);
"
grep -E "geocode:|enrich:|tabs details" "$T/out2.log"
