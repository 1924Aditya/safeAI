export const day = 86400000;
export const iso = value => new Date(value).toISOString().slice(0, 10);
export const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && iso(Date.parse(value)) === value;
export const serviceName = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
export function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length ? (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2 : null;
}
function number(value) {
  const parsed = typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
const features = ['requests', 'p95_ms', 'cost_usd'];
const keyOf = row => JSON.stringify([row.date, row.service]);
function distance(row, profile) {
  // Ratios make a comparable change in dollars, requests and milliseconds equally visible.
  const terms = features.flatMap((field, i) => row[field] > 0 && profile[i] > 0
    ? [Math.abs(Math.log(row[field] / profile[i]))] : []);
  return terms.length === features.length ? terms.reduce((a, b) => a + b, 0) : Infinity;
}

export function clean(input) {
  const issues = { duplicates: [], normalized: [], quarantined: [], missingLatency: [], invalidCost: [], missing: [] };
  const seen = new Set();
  const groups = new Map();
  const roster = new Set();
  const dates = new Set();
  for (const [index, source] of input.entries()) {
    if (!source || typeof source !== 'object') {
      issues.quarantined.push({ index, row: source, reason: 'Invalid row' });
      continue;
    }
    const signature = JSON.stringify(Object.entries(source).sort(([a], [b]) => a.localeCompare(b)));
    if (seen.has(signature)) {
      issues.duplicates.push({ index, date: source.date, service: source.service });
      continue;
    }
    seen.add(signature);
    const service = serviceName(source.service);
    if (service !== source.service) issues.normalized.push({ date: source.date, from: source.service, to: service });
    const row = { date: source.date, service, region: source.region, requests: number(source.requests),
      errors: number(source.errors), p95_ms: number(source.p95_ms), cost_usd: number(source.cost_usd) };
    if (!validDate(row.date) || !service || typeof row.region !== 'string' || !row.region.trim()
      || !Number.isSafeInteger(row.requests) || !Number.isSafeInteger(row.errors) || row.errors > row.requests) {
      issues.quarantined.push({ index, row: source, reason: 'Invalid identity or traffic' });
      continue;
    }
    roster.add(service);
    dates.add(row.date);
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ row, source, index });
  }

  const uncontested = [...groups.values()].filter(group => group.length === 1).map(([entry]) => entry.row);
  const profiles = new Map([...roster].map(service => [service, features.map(field =>
    median(uncontested.filter(row => row.service === service && row[field] !== null).map(row => row[field])))]));
  const rows = [];
  for (const group of groups.values()) {
    const service = group[0].row.service;
    const ranked = group.map(entry => ({ ...entry, score: distance(entry.row, profiles.get(service)) }))
      .sort((a, b) => a.score - b.score);
    const winner = ranked.length === 1 || ranked[0].score + 1e-9 < ranked[1].score ? ranked[0] : null;
    for (const entry of ranked) {
      const { row, source, index } = entry;
      if (entry !== winner) {
        const candidates = [...profiles].filter(([name]) => name !== service && !groups.has(keyOf({ ...row, service: name })))
          .map(([name, profile]) => ({ name, score: distance(row, profile) })).sort((a, b) => a.score - b.score);
        const best = candidates[0];
        const likelyService = best && best.score < entry.score && best.score < (candidates[1]?.score ?? Infinity) ? best.name : null;
        issues.quarantined.push({ index, row: source, normalizedService: service, likelyService, reason: 'Conflicting service-day' });
        continue;
      }
      if (row.p95_ms === null) issues.missingLatency.push({ date: row.date, service, value: source.p95_ms });
      if (row.cost_usd === null) issues.invalidCost.push({ date: row.date, service, value: source.cost_usd });
      rows.push(row);
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  const observed = new Set(rows.map(keyOf));
  const services = [...roster].sort();
  const calendar = [...dates].sort();
  for (let time = Date.parse(calendar[0]); time <= Date.parse(calendar.at(-1)); time += day) {
    for (const service of services) {
      const entry = { date: iso(time), service };
      if (!observed.has(keyOf(entry))) issues.missing.push(entry);
    }
  }
  return { rows, issues, accounting: { input: input.length, duplicates: issues.duplicates.length,
    afterDuplicates: input.length - issues.duplicates.length, quarantined: issues.quarantined.length, used: rows.length } };
}
