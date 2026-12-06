import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../src/data/load.js';
import { clean, serviceName } from '../src/data/clean.js';

test('cleaner reconciles the input and reports the duplicate', () => {
  const { rows, issues, accounting } = clean(load());
  assert.deepEqual(accounting, { input: 241, duplicates: 1, afterDuplicates: 240, quarantined: 1, used: 239 });
  assert.equal(rows.length, 239);
  assert.equal(issues.duplicates.length, 1);
  assert.equal(issues.duplicates[0].date, '2026-10-12');
});

test('normalizes case and spacing', () => {
  assert.equal(serviceName(' Payments-API '), 'payments-api');
  assert.deepEqual(clean(load()).issues.normalized, [{ date: '2026-10-19', from: 'Payments-API', to: 'payments-api' }]);
});

test('keeps the historical match and quarantines the likely gateway row', () => {
  const input = load();
  const { rows, issues } = clean(input);
  assert.deepEqual(rows.filter(r => r.date === '2026-10-19' && r.service === 'payments-api').map(r => r.requests), [95398]);
  assert.equal(issues.quarantined[0].row.requests, 588035);
  assert.equal(issues.quarantined[0].likelyService, 'web-gateway');
  assert.deepEqual(issues.missing, [{ date: '2026-10-19', service: 'web-gateway' }]);
  assert.deepEqual(input, load());
});

test('retains null latency and invalid cost rows with usable traffic', () => {
  const { rows, issues } = clean(load());
  assert.deepEqual(rows.filter(r => r.p95_ms === null).map(r => [r.service, r.date, r.requests]), [
    ['media-resize', '2026-10-05', 56975], ['auth-api', '2026-10-15', 179434]
  ]);
  assert.equal(issues.missingLatency.length, 2);
  assert.equal(issues.invalidCost[0].value, -130.28);
  assert.equal(rows.find(r => r.service === 'search' && r.date === '2026-10-09').cost_usd, null);
});
