import { day, iso, median } from './clean.js';
import { insightRule } from '../config.js';

export function windowFor(from, to, earliest) {
  const days = (Date.parse(to) - Date.parse(from)) / day + 1;
  const previousFrom = iso(Date.parse(from) - days * day);
  return { from, to, days, previous: previousFrom >= earliest
    ? { from: previousFrom, to: iso(Date.parse(from) - day) } : null };
}
const select = (rows, range) => rows.filter(row => row.date >= range.from && row.date <= range.to);
const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);
export const ratio = (value, base) => base > 0 && value !== null ? value / base : null;
const diff = (after, before) => after == null || before == null ? null : after - before;

export function aggregate(rows) {
  const costRows = rows.filter(row => row.cost_usd !== null);
  const requests = sum(rows, 'requests');
  const errors = sum(rows, 'errors');
  const cost = costRows.length ? sum(costRows, 'cost_usd') : null;
  return { rows: rows.length, requests, errors, errorRate: ratio(errors, requests),
    medianP95: median(rows.map(row => row.p95_ms).filter(value => value !== null)),
    cost, costPer1k: ratio(cost === null ? null : cost * 1000, sum(costRows, 'requests')),
    excludedCostDays: new Set(rows.filter(row => row.cost_usd === null).map(row => row.date)).size };
}

export function summary(rows, services, window) {
  const current = select(rows, window);
  const previous = window.previous ? select(rows, window.previous) : null;
  function compare(id, nowRows, beforeRows) {
    const now = aggregate(nowRows);
    const before = beforeRows ? aggregate(beforeRows) : null;
    return { service: id, current: now, previous: before, delta: {
      errorRate: diff(now.errorRate, before?.errorRate), medianP95: diff(now.medianP95, before?.medianP95),
      cost: diff(now.cost, before?.cost), costPer1k: diff(now.costPer1k, before?.costPer1k)
    } };
  }
  const byService = services.map(service => compare(service, current.filter(row => row.service === service),
    previous?.filter(row => row.service === service)));
  byService.sort((a, b) => (b.current.errorRate ?? -1) - (a.current.errorRate ?? -1) || a.service.localeCompare(b.service));
  const slowest = byService.filter(entry => entry.current.medianP95 !== null).sort((a, b) =>
    b.current.medianP95 - a.current.medianP95 || a.service.localeCompare(b.service))[0] ?? null;
  return { window, totals: compare(null, current, previous), slowest, byService };
}

export function timeseries(rows, services, window) {
  const current = select(rows, window);
  return services.map(service => {
    const byDate = new Map(current.filter(row => row.service === service).map(row => [row.date, row]));
    return { service, points: Array.from({ length: window.days }, (_, i) => {
      const date = iso(Date.parse(window.from) + i * day);
      const row = byDate.get(date);
      return { date, medianP95: row?.p95_ms ?? null, errorRate: row ? ratio(row.errors, row.requests) : null,
        requests: row?.requests ?? null };
    }) };
  });
}

export function insights(rows, services, window, rule = insightRule) {
  const flags = [];
  if (window.previous && window.days >= rule.minimumDays) {
    const required = Math.ceil(window.days * rule.sustainedFraction);
    for (const entry of summary(rows, services, window).byService) {
      const { service, current, previous, delta } = entry;
      const points = select(rows, window).filter(row => row.service === service);
      const errorRatio = ratio(current.errorRate, previous.errorRate);
      const latencyRatio = ratio(current.medianP95, previous.medianP95);
      const errorThreshold = Math.max(previous.errorRate * rule.errorRatio, previous.errorRate + rule.errorIncrease);
      const errorDays = points.filter(row => row.requests > 0 && ratio(row.errors, row.requests) >= errorThreshold).length;
      const latencyDays = points.filter(row => row.p95_ms !== null && row.p95_ms >= previous.medianP95 * rule.latencyRatio).length;
      const evidence = [];
      if (errorRatio >= rule.errorRatio && delta.errorRate >= rule.errorIncrease && errorDays >= required) {
        evidence.push({ metric: 'errorRate', before: previous.errorRate, after: current.errorRate, ratio: errorRatio, days: errorDays });
      }
      if (latencyRatio >= rule.latencyRatio && latencyDays >= required) {
        evidence.push({ metric: 'medianP95', before: previous.medianP95, after: current.medianP95, ratio: latencyRatio, days: latencyDays });
      }
      if (evidence.length) flags.push({ service, evidence });
    }
  }
  return { window, rule, flags };
}
