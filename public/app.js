const el = id => document.getElementById(id);
const text = (id, value) => { el(id).textContent = value; };
const number = (value, digits = 0) => value == null ? 'n/a' : value.toLocaleString('en-US', {
  minimumFractionDigits: digits, maximumFractionDigits: digits
});
const percent = value => value == null ? 'n/a' : number(value * 100, 3) + '%';
const ms = value => value == null ? 'n/a' : number(value, Number.isInteger(value) ? 0 : 1) + ' ms';
const usd = value => value == null ? 'n/a' : '$' + number(value, 2);
const range = ({ from, to }) => from + ' to ' + to;
function change(value, formatter) {
  if (value == null) return 'Comparison n/a';
  if (value === 0) return '→ No change';
  return (value > 0 ? '↑ Up ' : '↓ Down ') + formatter(Math.abs(value));
}
const pp = value => number(value * 100, 3) + ' pp';
const svgNS = 'http://www.w3.org/2000/svg';

async function get(path, params) {
  const query = params?.toString();
  const response = await fetch('/api/' + path + (query ? '?' + query : ''));
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? 'Request failed');
  return body;
}

let sort = { key: 'errorRate', direction: 'descending' };
let snapshot;
let requestId = 0;
let bounds;
let services = [];
const day = 86400000;
const daysBefore = (date, offset) => new Date(Date.parse(date) - offset * day).toISOString().slice(0, 10);
function sparkline(points, service, window) {
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 112 24');
  svg.setAttribute('width', '112');
  svg.setAttribute('height', '24');
  svg.setAttribute('role', 'img');
  const valid = points.filter(point => point.medianP95 !== null);
  const min = Math.min(...valid.map(point => point.medianP95));
  const max = Math.max(...valid.map(point => point.medianP95));
  svg.setAttribute('aria-label', service + ' daily p95, ' + range(window) + (valid.length
    ? ', range ' + ms(min) + ' to ' + ms(max) : ', no observations'));
  let path = '';
  let previous = false;
  points.forEach((point, index) => {
    if (point.medianP95 === null) { previous = false; return; }
    const x = 3 + 106 * index / Math.max(1, points.length - 1);
    const y = max === min ? 12 : 21 - 18 * (point.medianP95 - min) / (max - min);
    path += (previous ? ' L ' : ' M ') + x + ' ' + y;
    const dot = document.createElementNS(svgNS, 'circle');
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    dot.setAttribute('r', '2');
    dot.setAttribute('fill', 'currentColor');
    svg.append(dot);
    previous = true;
  });
  const line = document.createElementNS(svgNS, 'path');
  line.setAttribute('d', path);
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('fill', 'none');
  svg.prepend(line);
  return svg;
}

function drawTable() {
  const { result, series } = snapshot;
  const ordered = result.byService.slice().sort((a, b) => {
    if (sort.key === 'service') return (sort.direction === 'ascending' ? 1 : -1) * a.service.localeCompare(b.service);
    const left = a.current[sort.key];
    const right = b.current[sort.key];
    if (left === right) return a.service.localeCompare(b.service);
    if (left === null || right === null) return left === null ? 1 : -1;
    return (sort.direction === 'ascending' ? 1 : -1) * (left - right);
  });
  for (const button of document.querySelectorAll('[data-sort]')) {
    const selected = button.dataset.sort === sort.key;
    const label = button.textContent.replace(/ [↑↓]$/, '');
    button.textContent = selected ? label + (sort.direction === 'ascending' ? ' ↑' : ' ↓') : label;
    if (selected) button.parentElement.setAttribute('aria-sort', sort.direction);
    else button.parentElement.removeAttribute('aria-sort');
  }
  el('service-rows').replaceChildren(...ordered.map(entry => {
    const row = document.createElement('tr');
    const { current, service } = entry;
    for (const value of [service, percent(current.errorRate), ms(current.medianP95), usd(current.costPer1k)]) {
      const cell = row.insertCell();
      cell.textContent = value;
    }
    const points = series.find(item => item.service === service)?.points ?? [];
    row.insertCell().append(sparkline(points, service, result.window));
    return row;
  }));
}

function draw(result, series, insight) {
  snapshot = { result, series };
  const { window, totals, slowest, service } = result;
  text('window', 'Current ' + range(window) + ' · Previous ' + (window.previous ? range(window.previous) : 'n/a'));
  text('table-window', range(window) + ' · Sparklines scaled per service');
  text('error-value', percent(totals.current.errorRate));
  text('error-delta', change(totals.delta.errorRate, pp));
  text('latency-title', service ? 'Median daily p95' : 'Slowest service (median daily p95)');
  text('latency-value', service ? ms(totals.current.medianP95) : slowest ? slowest.service + ' · ' + ms(slowest.current.medianP95) : 'n/a');
  text('latency-delta', change(service ? totals.delta.medianP95 : slowest?.delta.medianP95, ms));
  text('fleet', service ? '' : 'Median daily service p95 across all services: ' + ms(totals.current.medianP95));
  text('cost-value', usd(totals.current.cost));
  text('cost-detail', usd(totals.current.costPer1k) + ' / 1k requests · ' + totals.current.excludedCostDays + ' days excluded');
  text('cost-delta', change(totals.delta.cost, usd) + ' total cost');
  const filtered = insight.flags.filter(flag => !service || flag.service === service);
  text('attention', filtered.length ? filtered.map(flag => flag.service + ' · ' + flag.evidence.map(item => {
    const latency = item.metric === 'medianP95';
    const format = latency ? ms : percent;
    return (latency ? 'p95' : 'error rate') + ' up ' + number(item.ratio, 1) + '×: ' + format(item.before) + ' to ' + format(item.after)
      + ' (' + item.days + '/' + window.days + ' days over threshold)';
  }).join(' · ')).join(' | ') : window.previous && window.days >= insight.rule.minimumDays
    ? 'No sustained regression detected in this selection.' : 'A comparable baseline and at least seven days are needed.');
  const rule = insight.rule;
  text('rule', 'Rule: p95 ≥ ' + rule.latencyRatio + '×, or error rate ≥ ' + rule.errorRatio + '× and up ≥ '
    + pp(rule.errorIncrease) + ', with the threshold met on ≥ ' + Math.round(rule.sustainedFraction * 100) + '% of days.');
  drawTable();
}

function quality({ issues, accounting }) {
  text('quality-summary', 'Data quality · ' + accounting.duplicates + ' duplicate dropped, ' + accounting.quarantined
    + ' row quarantined, ' + issues.missingLatency.length + ' null p95, ' + issues.invalidCost.length + ' invalid cost; '
    + accounting.used + ' of ' + accounting.input + ' rows used');
  const lines = [
    accounting.input + ' received → ' + accounting.afterDuplicates + ' after deduplication → ' + accounting.used + ' used.',
    ...issues.duplicates.map(item => 'Duplicate: ' + item.service + ' ' + item.date),
    ...issues.normalized.map(item => 'Normalized ' + item.from + ' to ' + item.to + ' on ' + item.date),
    ...issues.quarantined.map(item => 'Quarantined: ' + item.row?.service + ' ' + item.row?.date + ' (' + number(item.row?.requests)
      + ' requests). ' + item.reason + (item.likelyService ? '. Likely ' + item.likelyService : '') + '.'),
    ...issues.missing.map(item => 'Missing service-day: ' + item.service + ' ' + item.date),
    ...issues.missingLatency.map(item => 'Missing p95: ' + item.service + ' ' + item.date),
    ...issues.invalidCost.map(item => 'Invalid cost: ' + item.service + ' ' + item.date + ' (' + usd(item.value) + ')')
  ];
  el('quality-items').replaceChildren(...lines.map(line => {
    const item = document.createElement('li');
    item.textContent = line;
    return item;
  }));
}

async function refresh() {
  const id = ++requestId;
  const params = new URLSearchParams(location.search);
  const dateParams = new URLSearchParams(params);
  dateParams.delete('service');
  updateOptions(params.get('service') ?? '');
  if (bounds?.to) {
    const to = params.get('to') ?? bounds.to;
    const from = params.get('from') ?? (to === bounds.to ? daysBefore(bounds.to, 6) : '');
    const preset = ['7', '14', '30'].find(days => to === bounds.to && from === daysBefore(to, Number(days) - 1));
    el('preset').value = preset ?? 'custom';
    el('custom').hidden = Boolean(preset);
    el('from').value = from;
    el('to').value = to;
  }
  el('dashboard').hidden = true;
  text('status', 'Loading service data…');
  try {
    const [result, data, insight] = await Promise.all([get('summary', params), get('timeseries', params), get('insights', dateParams)]);
    if (id !== requestId) return;
    if (result.empty || !result.totals.current.rows) { text('status', 'No data for this selection.'); return; }
    draw(result, data.series, insight);
    text('status', '');
    el('dashboard').hidden = false;
  } catch (error) {
    if (id === requestId) text('status', 'Could not load dashboard. ' + error.message);
  }
}

function navigate(params) {
  history.pushState(null, '', params.size ? '?' + params : '/');
  refresh();
}

function updateOptions(selected) {
  const query = el('search').value.trim().toLowerCase();
  el('service').replaceChildren(new Option('All services', ''), ...services
    .filter(service => service === selected || service.includes(query))
    .map(service => new Option(service, service)));
  el('service').value = services.includes(selected) ? selected : '';
}
el('search').addEventListener('input', () => updateOptions(el('service').value));
el('preset').addEventListener('change', () => {
  if (el('preset').value === 'custom') {
    el('custom').hidden = false;
    el('from').focus();
    return;
  }
  if (!bounds?.to) return;
  const params = new URLSearchParams(location.search);
  params.set('from', daysBefore(bounds.to, Number(el('preset').value) - 1));
  params.set('to', bounds.to);
  navigate(params);
});
el('filters').addEventListener('submit', event => {
  event.preventDefault();
  if (el('preset').value !== 'custom') return;
  const params = new URLSearchParams(location.search);
  params.set('from', el('from').value);
  params.set('to', el('to').value);
  navigate(params);
});
el('service').addEventListener('change', () => {
  const params = new URLSearchParams(location.search);
  if (el('service').value) params.set('service', el('service').value);
  else params.delete('service');
  navigate(params);
});
window.addEventListener('popstate', refresh);
for (const button of document.querySelectorAll('[data-sort]')) {
  button.addEventListener('click', () => {
    const key = button.dataset.sort;
    sort = { key, direction: sort.key === key && sort.direction === 'descending' || sort.key !== key && key === 'service'
      ? 'ascending' : 'descending' };
    if (snapshot) drawTable();
  });
}

try {
  const [metadata, report] = await Promise.all([get('services'), get('data-quality')]);
  services = metadata.services;
  bounds = metadata.bounds;
  for (const field of ['from', 'to']) {
    el(field).min = bounds.from ?? '';
    el(field).max = bounds.to ?? '';
  }
  quality(report);
  await refresh();
} catch (error) {
  text('status', 'Could not initialize dashboard. ' + error.message);
}
