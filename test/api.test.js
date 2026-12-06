import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/server.js';
import { clean } from '../src/data/clean.js';
import { load } from '../src/data/load.js';

let server;
let base;
before(async () => {
  server = createApp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server && new Promise(resolve => server.close(resolve)));

test('summary reports scope, window, headline and deltas', async () => {
  const response = await fetch(base + '/api/summary?service=search');
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.service, 'search');
  assert.deepEqual(result.window, { from: '2026-10-24', to: '2026-10-30', days: 7,
    previous: { from: '2026-10-17', to: '2026-10-23' } });
  assert.equal(result.totals.current.medianP95, 1102);
  assert.equal(result.totals.previous.medianP95, 264);
  assert.equal(result.totals.delta.medianP95, 838);
  assert.deepEqual(result.byService.map(entry => entry.service), ['search']);
});

test('invalid filters yield a consistent 400 and health still responds', async () => {
  for (const query of ['service=nope', 'from=garbage', 'to=2026-10-32', 'from=2026-10-28&to=2026-10-24', 'service=search&service=ledger']) {
    const response = await fetch(base + '/api/summary?' + query);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'INVALID_FILTER');
  }
  assert.equal((await fetch(base + '/api/health')).status, 200);
});

test('data-quality API matches the cleaner', async () => {
  const response = await fetch(base + '/api/data-quality');
  assert.equal(response.status, 200);
  const { accounting, issues } = clean(load());
  assert.deepEqual(await response.json(), { accounting, issues });
});
