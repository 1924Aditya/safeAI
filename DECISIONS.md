# Decisions

Each decision below says what I chose, why, and what I rejected. They are written to be challenged.

## Stack

**Chosen:** Node's built-in HTTP server and test runner, plain static HTML/JS, no dependencies and no build step.
**Why:** a reviewer can run the project with one command and nothing to install.
**Rejected:** a framework with a build step. It would add moving parts that can fail on someone else's machine.
**Cost:** hand-written chart code and no component library.

## Cleaning the data

**Normalize and deduplicate.** Service names are trimmed and lowercased. Rows identical in every field are collapsed to one, so nothing is double counted.

**Conflicting service-days (Oct 19).** When two rows claim the same service and date with different values, I compare each against that service's medians for requests, p95 and cost, taken from days with no conflict. A row is kept only if there is a unique winner. Otherwise the row is quarantined: excluded from every aggregate, listed in the data-quality report, with the suspected owner stored as metadata.
**Why not relabel it as `web-gateway`:** it looks like `web-gateway` data, but I can't prove it, and relabeling would turn a guess into a number someone might act on.
**Cost:** one day of `web-gateway` coverage is lost, and the gap is reported, not filled.

**Missing service-days** are reported and left empty. I do not impute them.

**Invalid latency or cost** (a null p95, a negative cost) becomes null for that field only, so the row's valid traffic still counts.
**Why not `abs()` on the negative cost:** I don't know the cause, and a sign flip is only one of the possibilities.

**The `search` slowdown is not cleaned.** It is a sustained trend, not a one-row anomaly, and it is the most useful thing in the data.

## Metrics

- **Error rate** = total errors ÷ total requests. Busy days count more, which is how the service actually behaved. An average of daily rates would let a quiet day outweigh a busy one.
- **Cost per 1k requests** uses only requests from rows with valid cost, so a row with an invalid cost cannot shift the ratio.
- **Latency** for one service is the median of its observed daily p95 values. The source gives one p95 per day, so a true request-level percentile cannot be rebuilt, and averaging percentiles is misleading. The median also resists a single bad day. The cost is that it can hide a short, severe spike.
- **All services headline:** the service with the highest current median daily p95, with its change measured against that same service's previous window, even if a different service was slowest before. **Why:** a fleet-wide median (about 167 ms) hid `reports` and `search`, and a single number should point at where to look.
- **Secondary figure,** "Median daily service p95": pools valid service-day observations, labeled as such. It is context, not the headline.

## Windows

The page opens on the last seven dates in the dataset, anchored to the data, not the current date. The comparison is the immediately preceding window of equal length. If that window would start before the dataset does, the change shows `n/a` instead of a comparison against less data.

## Auto-insight

A service is flagged when its median p95 reaches 1.5× the previous window, or its error rate reaches 1.5× **and** rises by at least 0.3 percentage points. The metric must also clear its threshold on at least 60% of days in the window, and the window must be at least seven days. A missing observation counts as no evidence.

**Why these rules:** the persistence check is what separates a trend from a one-day spike, and a test covers that case. The absolute 0.3 pp floor stops a tiny service with a tiny error count from flagging on a ratio alone.
**Honest limit:** the three thresholds are judgment calls. I did not tune them. `search` clears them by a wide margin (p95 about 4.2×, error rate about 3.2×) and the tests confirm no other service is flagged, but a different dataset could need different values. They live in `src/config.js` for that reason.

## Cost coverage

The excluded-days count uses distinct dates in scope. The negative cost on Oct 9 is outside the default seven days, so the headline shows zero excluded days. The dataset-wide quality banner still reports the defect.

## Known limits

- The cleaning rule was built and checked against one dataset. It is a heuristic with a unique-winner requirement, not a general solution.
- The independent audit uses the same rules as the app. It proves the code follows them, not that they are right. That is why they are written here.
- A person cannot yet confirm or correct a quarantined row. That is the change I would make first.