# Service Usage Monitor

A one-page dashboard that tells an operations lead which service needs attention today, how much worse it has got, and how much of the underlying data can be trusted.

![Dashboard showing fleet metrics, the search regression and data quality](docs/screenshot.png)

## Quick start

```bash
git clone https://github.com/1924Aditya/safeAI.git
cd safeAI
npm start          # Node 20+, no install step, then open http://localhost:3000
```

- `npm test` runs the unit and API tests.
- `npm run verify` runs the tests, then boots the server and checks every endpoint.
- Port 3000 busy? Set `PORT`: `PORT=3001 npm start` (macOS/Linux) or `$env:PORT=3001; npm start` (PowerShell).

The project has no runtime dependencies. There is no build step.

## What you'll see

The dashboard opens on the latest seven days in the dataset (October 24–30, 2026) and compares them with the seven before (October 17–23). Both date ranges are shown on the page.

- **Three headline numbers:** request-weighted error rate, slowest service (by median daily p95), and valid cost with cost per 1,000 requests. Each shows its change against the previous window.
- **Needs attention:** a rule-based callout. On the default view it flags only `search`: median p95 rose from 264 ms to 1,102 ms and error rate from 0.841% to 2.695%. The rule and thresholds are printed under the callout.
- **Data quality banner:** one line saying how many rows were dropped, quarantined or excluded, and how many of the 241 were used. It expands to show each affected row.
- **Controls:** service filter, service name search, window presets (7, 14, 30 days) and custom dates. The selection is kept in the URL.
- **Per-service table:** sortable by error rate, latency, cost per 1k requests or name, with sparklines.

## Data handling

The source file has 241 rows for 8 services over 30 days, so 240 rows would be complete. I profiled it before writing any code and found these issues.

| Issue | What I did | Why |
| --- | --- | --- |
| Exact duplicate `payments-api` row, Oct 12 | Dropped one copy | Prevents double counting |
| One row named `Payments-API` | Trimmed and lowercased service names | One service, one key |
| Conflicting `payments-api` row, Oct 19: 95,398 requests and a 588,035-request row with p95 of 46 ms | Kept the 95,398-request row. Quarantined the other, excluded it from every aggregate, and recorded that it resembles `web-gateway` | The smaller row matches payments' own history. The larger row looks like another service, but I can't prove it, so I did not relabel it |
| `web-gateway` has no row on Oct 19 | Reported the gap and left it empty | Filling it from a suspect row would present a guess as data |
| Null `p95_ms` on `media-resize` Oct 5 and `auth-api` Oct 15 | Kept the rows for traffic and cost, excluded them from latency | A missing latency is not 0 ms |
| Negative cost on `search`, Oct 9 (−130.28) | Excluded from cost, and excluded its requests from the cost-per-1k denominator | Using `abs()` would be a guess about the cause, and mismatched rows would skew cost per 1k |
| Cost sometimes an integer, sometimes a decimal | Accept any finite, non-negative number | Both are valid |
| `search` slows sharply in the last week | Left as observed | It is the real signal, not noise |

**Accounting: 241 received → 240 after deduplication → 239 used after quarantine.** The same numbers appear in the API, the page banner, the tests and the independent audit. The source file is committed unmodified.

There may be problems in the data I did not find.

## Metric definitions

- **Error rate** = Σ errors ÷ Σ requests over the window. Busy days count in proportion to their traffic, so this is not an average of daily rates. Changes are shown in percentage points.
- **Median daily p95** is the median of a service's valid daily p95 values. The data only gives one p95 per service per day, so a true request-level percentile cannot be rebuilt, and averaging percentiles would be misleading.
  - **All services headline:** the service with the highest current median p95, compared with its own previous value. A fleet-wide median hid `reports` (about 960 ms) and `search` (over 1,000 ms), so the headline names the slowest service instead.
  - **Secondary figure:** "Median daily service p95" pools all valid service-days, labeled as such.
- **Cost** = Σ valid cost. **Cost per 1k requests** = 1,000 × Σ valid cost ÷ Σ requests on the same rows. The page shows how many days were excluded.
- **Comparison window** = the immediately preceding window of equal length. If the dataset doesn't contain a full preceding window (for example, a 30-day view), the change shows `n/a`. A metric with a zero denominator also shows `n/a`.

## How the auto-insight works

For windows of at least seven days with a full preceding window, a service is flagged when:

- its median p95 reaches **1.5×** the previous window, **or**
- its weighted error rate reaches **1.5×** the previous window **and** rises by at least **0.3 percentage points**,

and the triggering metric is past its threshold on at least **60%** of days in the current window. The persistence check means a one-day spike is not flagged as a trend; a test covers this. Thresholds live in `src/config.js`. The callout shows the evidence (before, after, ratio) and the rule used, so a reader can disagree with it. On this dataset the default view flags `search` and no other service.

## Architecture and API

```text
data/           Original service-usage.json (unmodified)
src/server.js   Static files, routing and request validation
src/config.js   Window and insight settings
src/data/       Load, clean (pure) and aggregate (pure)
public/         HTML, CSS and vanilla JS, inline SVG sparklines
test/           Data, metric and API tests
scripts/        Smoke check, independent Python audit, browser checks
docs/           Screenshot
```

All data logic is in pure functions with no file or network access, which keeps it easy to test.

| GET | Returns |
| --- | --- |
| `/api/health` | Server health |
| `/api/services` | Service names and dataset date bounds |
| `/api/summary` | Totals, changes, slowest service and per-service metrics |
| `/api/timeseries` | Daily series, with nulls for missing points |
| `/api/insights` | Regression evidence and thresholds |
| `/api/data-quality` | Issue details and row accounting |

`summary` and `timeseries` accept `service`, `from` and `to`. `insights` accepts `from` and `to`. Dates are inclusive `YYYY-MM-DD`. Invalid parameters return HTTP 400 with `error.code` and `error.message`.

## Testing

- **12 automated tests** (`npm test`, about a second, no network): the data defects, row accounting, weighted versus naive error rate, null and negative handling, zero denominators, the slowest-service headline, regression detection including the single-spike case, and API validation.
- **Smoke run** (`npm run verify`): starts the server on its own port, calls every endpoint, checks the key figures, and exits non-zero on failure. I confirmed it fails when an assertion is deliberately broken.
- **Independent audit** (`python scripts/audit.py`): recomputes error rate, median p95 and cost per 1k in Python for two scopes and two windows, without using the app's code. All 12 comparisons match.
- **Browser check:** Playwright with Chromium exercised the filters, presets, custom dates, sorting, empty and error states, and a 390×844 viewport.
- I also ran the tests, the audit and the app myself from a fresh clone of this repository on Windows.

**Not covered:** other browser engines, screen readers, large datasets, and the case where the source file is missing or malformed beyond the issues listed above.

**Limits of the checks:** the audit uses the same rules as the app, so it proves the code follows the rules, not that the rules are right. The decisions that matter most (using the median of daily p95, quarantining instead of relabeling, excluding the negative cost) are written down in [DECISIONS.md](DECISIONS.md) so they can be challenged.

## Decisions and tradeoffs

- **One Node process, no dependencies, no build:** the project runs with a single command on any machine with Node 20+. The cost is hand-written chart code and no component framework.
- **Quarantine, not repair:** ambiguous rows are excluded and reported instead of corrected. This loses one day of coverage but never invents data.
- **Computed on startup from a snapshot:** simple and fast at this size. See "Where I stopped".

## Where I stopped

All core requirements and all three stretches (date range and search, auto-insight, data-handling tests) are included. The dashboard reads the bundled file once at startup. Live ingestion, authentication and a way for a person to review quarantined rows are outside scope.

## One thing I'd change

I would add a review step for quarantined rows. Today the Oct 19 payments row is excluded by a rule that fits this dataset and flagged as probably belonging to `web-gateway`, but nothing records whether that is true. A short workflow where an operator confirms which service the row belongs to, and the correction is saved with their name and the date, would turn an unverified guess into an auditable decision, restore the missing `web-gateway` day, and make the cleaning rules testable against real corrections instead of one example.

## How I used Codex

I gave Codex the brief and had it read the data and propose a plan before it wrote any code, then pushed back on it. I confirmed the seven-day window anchored to the dataset's latest date, not today's date, and I replaced its first idea for the fleet p95 headline. Both of its options (a median over all service-days, or a median of the eight service medians) gave about 167 ms and hid the two slow services, so I asked for the slowest service with its own change as the headline. Codex then built the cleaner, metrics, API and page in phases, with tests for each data issue written before the code. I checked the results myself: I recomputed values for `search` and `notifications` directly from the JSON, ran the tests, the smoke run and the audit from a fresh clone, and read the cleaning code to confirm the 10-19 row is quarantined and not relabeled. I used Claude to help draft the prompt for Codex and to review the output; Codex wrote the application code.