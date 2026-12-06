import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { clean, day, iso, validDate } from './data/clean.js';
import { load } from './data/load.js';
import { insights, summary, timeseries, windowFor } from './data/metrics.js';
import { defaultDays } from './config.js';

const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/app.js', ['app.js', 'text/javascript']], ['/styles.css', ['styles.css', 'text/css']]
]);
function send(response, status, body, type = 'application/json') {
  response.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  response.end(type === 'application/json' ? JSON.stringify(body) : body);
}
const error = (response, status, code, message) => send(response, status, { error: { code, message } });

function filters(params, services, bounds, acceptsService) {
  for (const key of params.keys()) {
    if (!['from', 'to', ...(acceptsService ? ['service'] : [])].includes(key) || params.getAll(key).length > 1) {
      return { invalid: 'Unsupported or repeated parameter: ' + key };
    }
  }
  const service = params.get('service') || null;
  if (service && !services.includes(service)) return { invalid: 'Unknown service: ' + service };
  const to = params.get('to') ?? bounds.to;
  if (!validDate(to) || to < bounds.from || to > bounds.to) return { invalid: 'to must be a real date within dataset coverage' };
  const from = params.get('from') ?? [bounds.from, iso(Date.parse(to) - (defaultDays - 1) * day)].sort().at(-1);
  if (!validDate(from) || from < bounds.from || from > to) return { invalid: 'from must be a real date within coverage and at or before to' };
  return { window: windowFor(from, to, bounds.from), service };
}

export function createApp(input = load()) {
  const { rows, issues, accounting } = clean(input);
  const services = [...new Set(rows.map(row => row.service))].sort();
  const bounds = { from: rows[0]?.date, to: rows.at(-1)?.date };
  const staticFiles = new Map([...assets].map(([route, [filename, type]]) =>
    [route, { type, content: readFileSync(new URL('../public/' + filename, import.meta.url)) }]));
  return createServer((request, response) => {
    try {
      if (request.method !== 'GET') {
        response.setHeader('Allow', 'GET');
        return error(response, 405, 'METHOD_NOT_ALLOWED', 'Use GET');
      }
      const { pathname, searchParams } = new URL(request.url, 'http://localhost');
      if (staticFiles.has(pathname)) {
        const { type, content } = staticFiles.get(pathname);
        return send(response, 200, content, type);
      }
      if (pathname === '/api/health') return send(response, 200, { status: 'ok' });
      if (pathname === '/api/services') return send(response, 200, { services, bounds, defaultDays });
      if (pathname === '/api/data-quality') return send(response, 200, { accounting, issues });
      if (!['/api/summary', '/api/timeseries', '/api/insights'].includes(pathname)) {
        return error(response, 404, 'NOT_FOUND', 'Route not found');
      }
      if (!rows.length) return send(response, 200, { window: null, empty: true });
      const { window, service, invalid } = filters(searchParams, services, bounds, pathname !== '/api/insights');
      if (invalid) return error(response, 400, 'INVALID_FILTER', invalid);
      const selected = service ? [service] : services;
      const scoped = service ? rows.filter(row => row.service === service) : rows;
      if (pathname === '/api/summary') return send(response, 200, { service, ...summary(scoped, selected, window) });
      if (pathname === '/api/timeseries') return send(response, 200, { window, series: timeseries(scoped, selected, window) });
      return send(response, 200, insights(rows, services, window));
    } catch (cause) {
      if (cause.code === 'ERR_INVALID_URL') return error(response, 400, 'INVALID_URL', 'Malformed request URL');
      return error(response, 500, 'INTERNAL_ERROR', 'Could not complete the request');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  const server = createApp();
  server.listen(port, () => console.log('Service Usage Monitor listening at http://localhost:' + server.address().port));
}
