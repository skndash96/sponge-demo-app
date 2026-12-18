import { createApp } from './app.js';
import { database } from './db.js';
import { integer } from './input.js';

const db = database(process.env.DATABASE_URL, integer(process.env.PG_POOL_MAX ?? 20, 'PG_POOL_MAX'));
const server = createApp(db).listen(process.env.PORT || 3000);
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => db.pool.end()));
}
