import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';

export const queries = new AsyncLocalStorage();

export function database(connectionString, max = 20) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const pool = new pg.Pool({ connectionString, max });
  pool.on('error', error => console.error(error));
  const query = (target, ...args) => {
    const context = queries.getStore();
    if (context) context.count++;
    return target.query(...args);
  };
  return {
    pool,
    query: (...args) => query(pool, ...args),
    async connect() {
      const client = await pool.connect();
      return { query: (...args) => query(client, ...args), release: () => client.release() };
    },
  };
}
