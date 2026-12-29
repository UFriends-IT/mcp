import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const target = path.resolve(__dirname, '../data/openapi.json');

if (fs.existsSync(target) && fs.statSync(target).size > 1000) {
  process.exit(0);
}

const sources = [
  process.env.OPENAPI_URL,
  'https://raw.githubusercontent.com/UFriends-IT/mcp/main/data/openapi.json',
  'https://www.ufriends.com.ng/openapi.json',
].filter(Boolean);

for (const url of sources) {
  try {
    const res = await fetch(url);
    if (!res.ok) continue;
    const spec = await res.json();
    if (spec?.openapi && spec?.paths) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, JSON.stringify(spec), 'utf8');
      console.log(`[ensure-spec] Fetched OpenAPI spec from ${url}`);
      process.exit(0);
    }
  } catch {}
}

throw new Error('Could not obtain data/openapi.json from any source.');
