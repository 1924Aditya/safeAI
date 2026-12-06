# Service Usage Monitor

See which service needs attention and how much of the underlying data you can use.

![Dashboard showing fleet metrics, the search regression and data quality](docs/screenshot.png)

## Quick start

- Node 20+ · `npm start` · open http://localhost:3000
- `npm test` runs the unit and API tests.
- `npm run verify` also boots the server and checks the endpoints.

## What you'll see

The dashboard opens on October 24–30, 2026 and compares October 17–23. It shows weighted error rate, the slowest service, valid cost, an attention callout, and dataset-wide quality. Select a service or range to update the metrics and sparklines. Find a service by name, or sort the table by error rate, latency, cost per 1k, or service.

## Data handling

| Issue | Handling | Why |
| --- | --- | --- |
| Duplicate payments-api, Oct 12 | Drop one identical row | Prevent double counting |
| Mixed-case Payments-API | Trim and lowercase the name | Use a consistent service key |
| Conflicting payments-api, Oct 19 | Keep the 95,398-request row. Quarantine the 588,035-request row and record likely web-gateway ownership | The smaller row fits payments history. Ownership of the other row remains unverified |
| Missing web-gateway, Oct 19 | Report the gap and leave it empty | Preserve observed coverage |
| Null p95 on media-resize Oct 5 and auth-api Oct 15 | Retain traffic and cost. Exclude latency | Preserve valid measurements |
| Negative search cost, Oct 9 | Exclude it from cost and exclude its requests from the cost denominator | Compare cost and traffic over matched rows |
| Integer and decimal cost | Accept finite, nonnegative numbers | Both representations are valid |
| Sustained search slowdown | Keep observed values | The regression is operationally relevant |

**241 received → 240 after deduplication → 239 used after quarantine.** The source JSON is included byte for byte. There may be issues I didn't find.

## Metric definitions

- **Error rate** = Σ errors ÷ Σ requests. Higher-traffic days contribute proportionally. Deltas are percentage points.
- **Median daily p95** = median of a service's valid daily p95 measurements. Under All services, the headline names the highest current service median and compares that service with its own prior window. The secondary **Median daily service p95** pools valid service-day observations. The source provides daily percentiles, so an exact request-level percentile cannot be reconstructed.
- **Total cost** = Σ valid cost. **Cost / 1k requests** = 1,000 × Σ valid cost ÷ Σ requests on those same rows. The excluded-day count uses distinct dates in scope.
- Comparison uses the immediately preceding window of equal calendar length. Undefined metrics and unavailable comparisons display `n/a`.

## How auto-insight works

For windows of at least seven days with a full preceding window, flag a service when its median p95 reaches **1.5×** baseline, or when its weighted error rate reaches **1.5×** baseline and rises by at least **0.3 percentage points**. The triggering metric must also cross its threshold on at least **60%** of current calendar days. The default window flags only `search`, at **264 → 1,102 ms** and **0.841% → 2.695%**. Thresholds live in `src/config.js`.

## Architecture and API

```text
data/           Original service-usage.json
src/server.js   Static serving, routing and validation
src/config.js   Window and insight settings
src/data/       Load, clean and aggregate
public/         HTML, CSS and vanilla JS
test/           Data, metric and API assertions
scripts/        Smoke, independent audit and browser checks
docs/           Screenshot
```

| GET | Returns |
| --- | --- |
| `/api/health` | Server health |
| `/api/services` | Service names and dataset bounds |
| `/api/summary` | Totals, deltas, slowest service and per-service metrics |
| `/api/timeseries` | Daily series with nulls for missing points |
| `/api/insights` | Regression evidence and thresholds |
| `/api/data-quality` | Global issue details and row accounting |

Summary and timeseries accept `service`, `from`, and `to`. Insights accepts `from` and `to`. Dates use inclusive YYYY-MM-DD bounds. Invalid parameters return HTTP 400 with `error.code` and `error.message`. The server uses port 3000 by default and supports the `PORT` environment variable.

## Testing

The suite covers source defects, row accounting, denominators, the fleet headline, regression persistence, API validation, and smoke checks. Independent Python checks compared two scopes across two windows. Playwright with Chromium exercised the dashboard, filters and a 390×844 viewport. The default suite runs without Python or a browser. Other browser engines and screen readers were outside verification scope.

## Decisions and tradeoffs

A single Node process serves the page and API. No package install or frontend build is required to run it. The cleaner uses historical medians for ambiguous service-days, with the suspected identity available for review. See [DECISIONS.md](DECISIONS.md).

## Where I stopped

All three stretches are included. The dashboard reads a bundled snapshot at startup. Live ingestion, authentication, and a quarantine review workflow are outside scope.

## One thing I'd change

**TODO(me)** Choose an option and explain your reasoning.

- Add a review workflow for quarantined rows so an operator can verify ownership and record who corrected it.
- Add request-level histograms so fleet latency can use an actual percentile across requests when the source supports it.

## How I used Codex

**TODO(me)** Personalize this draft. I reviewed Codex's plan before implementation, confirmed the dataset-relative seven-day window, and changed the fleet headline to show the slowest service and its own delta. Codex implemented and tested the plan, independently recomputed metrics, and tightened the mobile layout after the browser check found the quality banner below the fold.
