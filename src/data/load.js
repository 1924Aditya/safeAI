import { readFileSync } from 'node:fs';
export const load = () => JSON.parse(readFileSync(new URL('../../data/service-usage.json', import.meta.url), 'utf8'));
