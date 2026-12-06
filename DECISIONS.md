# Decisions

Use Node's HTTP server, test runner, and static browser assets. A reviewer can start the project without fetching packages.

Normalize service names and remove identical source rows. Resolve conflicting service-days by comparing requests, p95 and cost with medians from uncontested days. Require a unique winner. Quarantine ambiguous rows and keep suspected ownership as report metadata. Report missing service-days without imputing them. Invalid latency and cost become null so valid traffic stays usable.

Error rate is total errors divided by total requests. Cost per 1k uses requests only from rows with valid cost. Latency for one service is the median of its observed daily p95s. The All services headline selects the service with the highest current median daily p95. Its delta compares that same service across windows, even if a different service was slowest before. The secondary Median daily service p95 pools valid service-day observations. These summarize observed daily percentiles.

Open on the last seven dataset dates. The comparison is the immediately preceding equally long calendar window and is unavailable if that window extends past the dataset start.
