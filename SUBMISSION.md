# Submission: Service Usage Monitor

**Repository:** https://github.com/1924Aditya/safeAI

**Run it:** `git clone https://github.com/1924Aditya/safeAI.git && cd safeAI && npm start`, then open http://localhost:3000 (Node 20+, no install step). `npm test` runs 12 tests; `npm run verify` adds a server smoke check.

**What's built:** a dashboard with weighted error rate, slowest service and its latency change, and valid cost, plus a service filter. All three stretches are included: date range with search, an auto-flagged regression with its evidence and rule, and tests for the data handling. The default view flags only `search`: p95 264 → 1,102 ms and error rate 0.84% → 2.70% against the previous seven days.

**Data issues handled:** dropped one exact duplicate; normalized `Payments-API` casing; quarantined a conflicting Oct 19 payments row that looks like `web-gateway` data (not relabeled); left the missing `web-gateway` day empty; kept two null-p95 rows for traffic and cost; excluded one negative cost. Accounting reconciles 241 → 240 → 239 rows used, and there may be issues I didn't find.

**How I checked:** 12 passing tests, a smoke run that fails when I break an assertion, an independent Python recomputation matching the API on 12 values, a Chromium check, and a run from a fresh clone on my own machine.

**Where I stopped:** the app serves a bundled snapshot; live ingestion and review of quarantined rows are not built.

**What I'd change:** a review step for quarantined rows, so an operator confirms ownership and the correction is recorded, instead of relying on one heuristic.