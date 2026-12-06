import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, insights, summary, windowFor } from '../src/data/metrics.js';
import { clean } from '../src/data/clean.js';
import { load } from '../src/data/load.js';

const { rows } = clean(load());
const services = [...new Set(rows.map(row => row.service))];
const window = windowFor('2026-10-24', '2026-10-30', '2026-10-01');
const sample = [
  { date: '2026-10-01', requests: 10, errors: 5, p95_ms: null, cost_usd: null },
  { date: '2026-10-02', requests: 90, errors: 9, p95_ms: 100, cost_usd: 9 }
];
test('weights traffic, excludes null latency and uses matched cost coverage', () => {
  const result = aggregate(sample);
  assert.equal(result.errorRate, 0.14);
  assert.notEqual(result.errorRate, 0.3);
  assert.equal(result.medianP95, 100);
  assert.equal(result.cost, 9);
  assert.equal(result.costPer1k, 100);
  assert.equal(result.excludedCostDays, 1);
});
test('excludes source negative cost and reports a unique affected day', () => {
  const search = rows.filter(row => row.service === 'search');
  const result = aggregate(search);
  assert.equal(result.excludedCostDays, 1);
  assert.equal(result.cost, search.filter(r => r.date !== '2026-10-09').reduce((sum, r) => sum + r.cost_usd, 0));
});
test('zero denominators and unavailable comparison yield null', () => {
  const result = aggregate([{ requests: 0, errors: 0, p95_ms: null, cost_usd: 0 }]);
  assert.equal(result.errorRate, null);
  assert.equal(result.costPer1k, null);
  assert.equal(windowFor('2026-10-01', '2026-10-30', '2026-10-01').previous, null);
});
test('finds only the sustained search regression', () => {
  const { flags } = insights(rows, services, window);
  assert.deepEqual(flags.map(flag => flag.service), ['search']);
  assert.deepEqual(flags[0].evidence.map(({ metric, before, after }) => [metric, before, after])[1], ['medianP95', 264, 1102]);
  const search = rows.filter(row => row.service === 'search').map(row => ({ ...row,
    errors: row.date === '2026-10-30' ? row.requests : 0, p95_ms: row.date === '2026-10-30' ? 5000 : 250 }));
  assert.deepEqual(insights(search, ['search'], window).flags, []);
});
test('compares the slowest current service against itself', () => {
  const { slowest, totals } = summary(rows, services, window);
  assert.equal(slowest.service, 'search');
  assert.equal(slowest.delta.medianP95, 838);
  assert.ok(totals.current.medianP95 < slowest.current.medianP95);
});
