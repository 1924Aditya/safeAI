import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../src/server.js';

const server = createApp();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = 'http://127.0.0.1:' + server.address().port;
async function check(path, expected = 200) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, expected, path);
  console.log(response.status, path);
  return response.headers.get('content-type').startsWith('application/json') ? response.json() : response.text();
}
try {
  assert.match(await check('/'), /Service Usage Monitor/);
  await check('/app.js');
  await check('/styles.css');
  assert.deepEqual(await check('/api/health'), { status: 'ok' });
  assert.equal((await check('/api/services')).services.length, 8);
  const fleet = await check('/api/summary');
  assert.equal(fleet.totals.current.rows, 56);
  assert.equal(fleet.slowest.service, 'search');
  assert.equal(fleet.slowest.current.medianP95, 1102);
  const search = await check('/api/summary?service=search');
  assert.equal(search.totals.previous.medianP95, 264);
  const chart = await check('/api/timeseries');
  assert.equal(chart.series.length, 8);
  assert.equal(chart.series[0].points.length, 7);
  assert.deepEqual((await check('/api/insights')).flags.map(flag => flag.service), ['search']);
  const { accounting } = await check('/api/data-quality');
  assert.deepEqual(accounting, { input: 241, duplicates: 1, afterDuplicates: 240, quarantined: 1, used: 239 });
  await check('/api/summary?service=nope', 400);
  await check('/api/summary?from=garbage', 400);
  await check('/api/health');
  console.log('Smoke assertions passed.');
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
