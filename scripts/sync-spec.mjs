import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const target = path.resolve(__dirname, '../data/openapi.json');
const url = process.env.OPENAPI_URL || 'https://www.ufriends.com.ng/openapi.json';

const res = await fetch(url);
if (!res.ok) throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
const spec = await res.json();
if (!spec.openapi || !spec.paths) throw new Error('Invalid OpenAPI spec payload');

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, JSON.stringify(spec, null, 2) + '\n', 'utf8');
console.log(`Synced ${Object.keys(spec.paths).length} paths from ${url} -> ${target}`);
