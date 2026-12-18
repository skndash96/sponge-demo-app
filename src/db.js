import pg from 'pg';

export function database(connectionString, max = 20) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const pool = new pg.Pool({ connectionString, max });
  pool.on('error', error => console.error(error));
  return {
    pool,
    query: (...args) => pool.query(...args),
    connect: () => pool.connect(),
  };
}
