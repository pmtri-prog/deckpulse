import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

const sql = postgres(url, { max: 1 });
const schema = readFileSync(join(process.cwd(), 'db', 'schema.sql'), 'utf8');

try {
  await sql.unsafe(schema);
  console.log('DeckPulse schema migrated successfully.');
} finally {
  await sql.end();
}
