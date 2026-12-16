// Generates src/lib/api-schema.d.ts from nexhand-api's OpenAPI document (same as nexhand-web `gen:api`).
// Source: $OPENAPI_SOURCE (path or URL), default ../nexhand-api/openapi.json.
// openapi-typescript runs through npx (pinned) instead of being a devDependency, because its
// peer range is typescript ^5 and this repo uses the TypeScript version Expo SDK 58 ships with.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const source = process.env.OPENAPI_SOURCE ?? '../nexhand-api/openapi.json';
const isUrl = /^https?:\/\//.test(source);

if (!isUrl && !existsSync(source)) {
  console.warn(`gen:api: ${source} not found — skipping. Run nexhand-api first or set OPENAPI_SOURCE.`);
  process.exit(0);
}

const result = spawnSync(
  'npx',
  ['--yes', 'openapi-typescript@7.13.0', source, '-o', 'src/lib/api-schema.d.ts'],
  { stdio: 'inherit' }
);
process.exit(result.status ?? 1);
