import { readFile } from 'node:fs/promises';
import pg from 'pg';

const scales = { small: [100, 200, 1000], full: [200000, 50000, 5000000] };
const scale = process.env.SEED_SCALE || 'small';
if (!Object.hasOwn(scales, scale)) throw new Error('SEED_SCALE must be small or full');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('CREATE TEMP TABLE seed_size (customers integer, products integer, orders integer) ON COMMIT DROP');
  await client.query('INSERT INTO seed_size VALUES ($1,$2,$3)', scales[scale]);
  await client.query(await readFile(new URL('../seed/store.sql', import.meta.url), 'utf8'));
  await client.query('COMMIT');
  await client.query('ANALYZE');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
