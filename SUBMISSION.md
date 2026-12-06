# Service Usage Monitor

TODO(me): <your-repo-url>

Run `npm start` with Node 20+ and open http://localhost:3000.

The dashboard shows weighted error rate, the slowest service and its latency change, valid cost, and data coverage. It includes a service filter, sortable sparklines, sustained regression detection, date presets and custom dates, and service search. The default view flags only search.

## Verification

The submission checks cover fresh startup, a cold clone, 12 automated tests, an ephemeral smoke run with a deliberate failing assertion, independent Python reconciliation, and a Chromium interaction check. The screenshot is in `docs/screenshot.png`.

## Data issues

- Dropped one exact payments duplicate and normalized mixed service casing.
- Kept the historical payments match and quarantined the conflicting row as likely web-gateway.
- Reported the missing web-gateway service-day and left it empty.
- Kept two null-latency rows for traffic and cost.
- Excluded one negative cost from cost metrics and accepted mixed numeric formats.

The accounting reconciles from 241 source rows to 240 deduplicated rows to 239 used.

## Where I stopped

The app serves the bundled snapshot. Live ingestion and human quarantine review are outside scope.

**TODO(me)** My next change would be a quarantine review workflow so an operator can confirm ownership and record the correction.
