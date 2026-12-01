#!/usr/bin/env bash
# Offline test of build/backfill.mjs against mocked TDLR / Census / OpenAI and an in-memory Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/data/cache"
echo '{"TABS_seed":{"street":"1 A St","cityLine":"Waller, TX 77484","owner":"x","scope":"","sqft":"","design":"","tenant":"","facility":"","cost":5,"at":"2026-01-01"}}' > "$T/data/cache/tabs.json"
run() { MOCK_LOG="$T/calls$1.log" MOCK_DB="$T/db.json" DATA_DIR="$T/data/" SKIP_TIGER=1 SUPABASE_URL=http://supa.test SUPABASE_SECRET_KEY=sb_secret_test OPENAI_API_KEY=sk-test GITHUB_OUTPUT="$T/out$1" \
  env "${@:2}" node --import ./test/mock-net.mjs --import ./test/mock-supa.mjs build/backfill.mjs > "$T/log$1" 2>&1 || { cat "$T/log$1"; exit 1; }; }
# run 1's clock either side of it: the window it used must end yesterday (UTC) by one of them
T0=$(node -p 'Date.now()'); run 1 COUNTIES=Waller,Dallas PERIOD_START=2025-01-01 MODE=backfill; T1=$(node -p 'Date.now()'); cp "$T/db.json" "$T/db1.json"
run 2 COUNTIES=Waller MODE=recent RECENT_MONTHS=3 BUMP=1
run 3 MODE=backfill PERIOD_START=2026-06-01 MAX_COUNTIES=2
# keyless: GitHub OIDC -> edge function for the database, site proxy for AI
run 5 MODE=backfill MOCK_DB_SIZE=999999999999 PERIOD_START=2026-06-01
# a database still on the old whole-dollar cost column keeps loading (rounded)
cp "$T/db.json" "$T/db.keep"; run 6 MODE=backfill COUNTIES=Grimes PERIOD_START=2026-07-01 MOCK_COST_BIGINT=1; grep -q 'still a whole-dollar column' "$T/log6"; cp "$T/db.json" "$T/db6.json"; cp "$T/db.keep" "$T/db.json"
run 4 SUPABASE_SECRET_KEY= OPENAI_API_KEY= ACTIONS_ID_TOKEN_REQUEST_URL='http://oidc.test/t?x=1' ACTIONS_ID_TOKEN_REQUEST_TOKEN=rt AI_PROXY_URL=http://site.test/api/pipeline-ai COUNTIES=Grimes PERIOD_START=2026-07-01 MODE=backfill
n() { grep -c "$2" "$T/calls$1.log" || true; }
echo "run1: details $(n 1 'TABS\*') openai $(n 1 chat/completions) | run2: details $(n 2 'TABS\*') openai $(n 2 chat/completions)"
[ -n "${DEBUG:-}" ] && cat "$T/log1" "$T/log3"
node --input-type=module -e "
import a from 'node:assert'; import fs from 'node:fs'; const db=JSON.parse(fs.readFileSync('$T/db.json')), out=k=>fs.readFileSync('$T/out'+k,'utf8');
const db1=JSON.parse(fs.readFileSync('$T/db1.json')), c=n=>db.counties.find(x=>x.name===n), c1=n=>db1.counties.find(x=>x.name===n);
a.equal(db.counties.length,254,'254 counties seeded'); a.equal(c('Waller').status,'done');
// the window ends yesterday UTC (on the 1st of a month that is last month; worked out here, not with build/period.mjs,
// so a fault there can't cancel out), and TDLR is asked once per month in it
const yday=t=>new Date(t-864e5).toISOString().slice(0,10), end=String(c1('Waller').period_end).slice(0,10);
a.ok([yday($T0),yday($T1)].includes(end),'backfill window ends yesterday UTC: '+end+' (run between '+new Date($T0).toISOString()+' and '+new Date($T1).toISOString()+')');
a.equal(String(c1('Waller').period_start).slice(0,10),'2025-01-01'); a.equal(c('Waller').filings,3*((+end.slice(0,4)-2025)*12+ +end.slice(5,7)),'3 mocked filings a month, Jan 2025 through '+end);
a.equal(c1('Dallas').status,'error','wrong-county guard'); a.match(c1('Dallas').error,/county id/);
a.ok(db.filings.filter(f=>f.fips==='48473').every(f=>f.use==='Medical'&&f.lat&&f.scope),'enriched + geocoded rows');
a.ok(!db1.filings.some(f=>f.fips==='48113'),'guarded county not stored');
a.ok(db.filings.filter(f=>f.fips==='48473').every(f=>f.detail&&f.ai_key),'rows carry detail + ai_key');
a.ok(db.filings.some(f=>String(f.cost).endsWith('.28')),'cents kept'); const db6=JSON.parse(fs.readFileSync('$T/db6.json')); a.ok(db6.filings.filter(f=>f.fips==='48185').every(f=>Number.isInteger(f.cost)),'bigint fallback rounds');
const ch=db.changes||[]; a.equal(ch.filter(x=>x.kind==='cost').length,3,'nightly cost changes recorded'); a.equal(ch.filter(x=>x.kind==='new').length,0);
a.equal(out(1).trim(),'remaining=0'); a.match(out(3),/remaining=25[01]/,'backfill reports remaining counties');
a.equal(db.runs.length,5); a.equal(out(5).trim(),'remaining=0','size guard stops chaining'); a.equal(c('Grimes').status,'done','keyless run'); a.ok(db.filings.filter(f=>f.fips==='48185').every(f=>f.developer==='Proxy Dev'),'AI via site proxy'); a.ok(db.runs[0].tokens_in>0,'tokens logged');
console.log('statewide ok:', db.filings.length, 'filings,', ch.length, 'changes,', out(3).trim());
"
grep -E "AI tokens|done in|FAILED" "$T/log1" | head -4
