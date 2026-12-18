# Sponge Store

A demo sponge storefront with Node.js 22, Express, EJS, and PostgreSQL 16. The local stack is intended for development, not public hosting; the demo has no user authentication or payment processing.

## Run with Docker Compose

```sh
cp .env.example .env
docker compose up -d --build
docker compose exec app npm run migrate
docker compose exec app npm run seed
```

Visit `http://localhost:3000`. The Compose app connects to `db` over the internal network. For host development, install Node.js 22, run `npm ci`, start `docker compose up -d db`, then run `npm run migrate`, `npm run seed`, and `npm start`. The example credentials are for the disposable local database only. Set `DATABASE_URL` for a different host database; `PG_POOL_MAX` defaults to 20. PostgreSQL initialization enables `pg_stat_statements` and grants `crew_ro` read access and `pg_monitor`; no login password is provisioned for that role.

## Seed sizes

**Seeding replaces all store data.** The default small seed has 100 customers, 200 products, 1,000 orders, and 3,000 line items. It should take seconds and add a few megabytes. To generate the full data set:

```sh
docker compose exec -e SEED_SCALE=full app npm run seed
```

Full creates 200,000 customers, 50,000 products, 5 million orders, and 15 million line items, then analyzes the database. Budget roughly 5–30 minutes on a modern SSD, around 2–4 GB for the database, and at least 8 GB free to allow for WAL and temporary files. These are planning estimates, not benchmark results; Docker resource limits and storage speed affect both.

## Routes

HTML and JSON routes share the same paths; prefix paths with `/api` for JSON (`/api` is the JSON home).

| Method and path | Inputs |
| --- | --- |
| `GET /` | Category links |
| `GET /products` | Optional `category`, `page`, `limit` |
| `GET /products/:id` | Product ID |
| `GET /customers/:id/orders` | Customer ID |
| `GET /orders` | Optional `customer_id`, `status`, `page`, `limit` |
| `GET /admin/dashboard` | `days` (1–366, default 30), UTC calendar days including today |
| `GET /checkout` | Optional `product_id` |
| `POST /checkout` | `customer_id` and an `items` array of `product_id` and `quantity` |
| `GET /orders/:id/receipt` | Order ID |

Prices are stored in cents. Dashboard revenue excludes cancelled orders. `/healthz` reports database readiness and `/metrics` returns process memory in bytes and pool counters. Responses include `X-DB-Query-Count`.

## Tests and CI

```sh
docker compose exec db sh -c 'createdb -U "$POSTGRES_USER" spongedb_test'
npm ci
npm run lint
node --env-file=.env node_modules/vitest/vitest.mjs run --coverage
```

The tests migrate `spongedb_test` and reset its store tables. When `TEST_DATABASE_URL` is already exported, use `npm test`. Coverage is written to `coverage/lcov.info`. GitHub Actions runs lint and coverage against PostgreSQL 16. Configure GitHub repository variables `SONAR_PROJECT_KEY` and `SONAR_ORGANIZATION`, plus the `SONAR_TOKEN` secret, to enable SonarQube Cloud analysis.
