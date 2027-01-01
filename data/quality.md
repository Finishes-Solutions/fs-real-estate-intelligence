### Data quality: FAILED

Built 2027-01-01T17:28:57.296Z · window 2025-01-01 → 2026-12-31

| Source | Status | Vintage | Retries | Last success | Notes |
|---|---|---|---|---|---|
| tabs | ok | registered 2025-01-01 → 2026-12-31 | 0 | 2027-01-01 | 11744 filings listed |
| geocode | DEGRADED |  | 28 | 2027-01-01 | 210 of 808 lookups hit a provider failure (retried next run); switched off: txaddr, overpass |
| acs | ok | 2020-2024 ACS 5-year | 0 | 2027-01-01 | 2020-2024 ACS 5-year is the newest published; 2022-2026 ACS 5-year not released yet |
| area | ok |  | 0 | 2027-01-01 |  |
| markets | ok |  | 0 | 2027-01-01 |  |
| spending | ok | BLS CE 2025 | 0 | 2027-01-01 |  |
| traffic | FAILED |  | 0 | never | Cannot perform query. Invalid query parameters. Unable to perform query. Please check your parameters. |
| flood | ok | FEMA NRI December 2025 (data edited 2025-12-16) | 0 | 2027-01-01 |  |

**Locations:** 8751 exact, 516 at a house number, 1013 on the street, 6 at a junction, 1371 at the town center (approximate total 2390), 87 unmapped
**Geocoding:** 808 lookups, 92 genuine misses cached, 210 provider failures (not cached), 0 left for a later run, 0 kept an earlier point, 28 retries

- census 4 req / 0 retries / 0 failed
- oneline 275 req / 0 retries / 0 failed
- txaddr 261 req / 19 retries / 18 failed (switched off: 8 failures in a row; last: failed https://feature.geographic.texas.gov/arcgis/rest/services/Address_Points/stratmap_address_points_48_most_recent/MapServer/0/query: timed out after 20000 )
- osm 400 req / 0 retries / 0 failed
- maptiler 605 req / 0 retries / 0 failed
- overpass 34 req / 9 retries / 11 failed (switched off: 8 failures in a row; last: failed https://overpass-api.de/api/interpreter: network failure (ETIMEDOUT))

**Removed filings:** 0 left the window (2025-01-01 → 2026-12-02 → 2025-01-01 → 2026-12-31); 0 unexpected
**tabs cache:** 0 deleted (0 left the window)
**ai cache:** 13 deleted (0 left the window)
