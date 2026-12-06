import json
import math
import statistics
import urllib.request
from pathlib import Path

source = json.loads(Path('data/service-usage.json').read_text())
distinct = [json.loads(item) for item in dict.fromkeys(json.dumps(row, sort_keys=True) for row in source)]
conflict = [r for r in distinct if r['date'] == '2026-10-19' and r['service'].strip().lower() == 'payments-api']
assert sorted(r['requests'] for r in conflict) == [95398, 588035]
cleaned = [r for r in distinct if not (r in conflict and r['requests'] == 588035)]
assert [len(source), len(distinct), len(cleaned)] == [241, 240, 239]
print('Independent accounting:', len(source), '→', len(distinct), '→', len(cleaned))
for scope in ['', 'search']:
    for start, end in [('2026-10-24','2026-10-30'), ('2026-10-01','2026-10-30')]:
        rows = [r for r in cleaned if start <= r['date'] <= end and (not scope or r['service'] == scope)]
        costs = [r for r in rows if r['cost_usd'] >= 0]
        reference = dict(errorRate=sum(r['errors'] for r in rows)/sum(r['requests'] for r in rows),
            medianP95=statistics.median(r['p95_ms'] for r in rows if r['p95_ms'] is not None),
            costPer1k=1000*math.fsum(r['cost_usd'] for r in costs)/sum(r['requests'] for r in costs))
        url = f'http://localhost:3000/api/summary?service={scope}&from={start}&to={end}'
        actual = json.load(urllib.request.urlopen(url))['totals']['current']
        print(scope or 'All services', start, 'to', end)
        for metric, expected in reference.items():
            print(f'  {metric}: Python {expected:.12g} | API {actual[metric]:.12g}')
            assert math.isclose(expected, actual[metric], rel_tol=1e-12)
print('All 12 independent comparisons matched.')
