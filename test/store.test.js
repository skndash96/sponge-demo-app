import { readFile } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { migrate } from '../scripts/migrate.js';
import { createApp } from '../src/app.js';
import { catalog } from '../src/catalog.js';
import { purchases } from '../src/checkout.js';
import { database } from '../src/db.js';
import { orders } from '../src/orders.js';

const url = process.env.TEST_DATABASE_URL;
if (!url || new URL(url).pathname !== '/spongedb_test') throw new Error('TEST_DATABASE_URL must point to spongedb_test');
const db = database(url, 4);
const app = request(createApp(db, { clock: () => new Date('2025-01-11T15:00:00Z'), modulo: 0 }));
const order = (id, status, created_at) => ({ id, customer_id: 1, status, created_at });
const shipped = order(1, 'shipped', '2025-01-10T00:00:00.000Z');
const cancelled = order(2, 'cancelled', '2025-01-11T12:00:00.000Z');
const placed = order(3, 'placed', '2025-01-12T00:00:00.000Z');
const item = (id, name, quantity, unit_price_cents) => ({ id, order_id: id, product_id: id, quantity, unit_price_cents, product_name: name });

beforeAll(async () => {
  const client = await db.connect();
  try { await migrate(client); await migrate(client); } finally { client.release(); }
  await db.query(await readFile(new URL('./fixture.sql', import.meta.url), 'utf8'));
}, 15000);
afterAll(() => db.pool.end());

test.each([
  ['/', 'Sponge Store'], ['/products', 'Scrubber'], ['/products/1', 'Firm sponge'],
  ['/products?category=999', 'No products found'], ['/products?page=2&limit=1', 'Previous'],
  ['/customers/1/orders', 'Softie'], ['/customers/2/orders', 'No orders found'],
  ['/orders?limit=1', 'Next'], ['/orders?customer_id=2', 'No orders found'],
  ['/admin/dashboard?days=2', '600'], ['/checkout?product_id=1', 'Place order'], ['/orders/1/receipt', 'Scrubber'],
])('renders %s', async (path, text) => expect((await app.get(path).expect(200)).text).toContain(text));

test.each([
  ['/products?page=0', 400], ['/products?limit=101', 400], ['/products?category=x', 400],
  ['/products/999', 404], ['/products/x', 400], ['/customers/999/orders', 404], ['/customers/-1/orders', 400],
  ['/orders?status=bogus', 400], ['/orders?customer_id=1&customer_id=2', 400], ['/orders?page=1.5', 400],
  ['/admin/dashboard?days=367', 400], ['/admin/dashboard?days=0', 400], ['/checkout?product_id=0', 400],
  ['/orders/999/receipt', 404], ['/orders/no/receipt', 400], ['/unknown', 404],
])('validates /api%s', async (path, status) => {
  const response = await app.get(`/api${path}`).expect(status);
  expect(response.body.error).toBeTypeOf('string');
  expect(response.headers['x-db-query-count']).toBeDefined();
});

test('renders HTML errors', async () => expect((await app.get('/products/999').expect(404)).text).toContain('Product not found'));
test('lists categories in JSON', () => app.get('/api').expect(200, { categories: [{ id: 1, name: 'Kitchen' }, { id: 2, name: 'Bath' }] }).expect('X-DB-Query-Count', '1'));
test('paginates a category', async () => {
  const { body } = await app.get('/api/products?category=1&limit=1').expect(200);
  expect(body).toMatchObject({ products: [{ id: 1 }], category: 1, page: 1, hasNext: true });
});
test('returns product details', async () => expect((await app.get('/api/products/2').expect(200)).body.product.price_cents).toBe(500));
test('matches history golden output', () => app.get('/api/customers/1/orders').expect(200, {
  customer: { id: 1, name: 'Ada', email: 'ada@example.test' },
  orders: [{ ...placed, items: [item(3, 'Pad', 1, 200)] }, { ...cancelled, items: [item(2, 'Softie', 1, 500)] }, { ...shipped, items: [item(1, 'Scrubber', 2, 300)] }],
}).expect('X-DB-Query-Count', '8'));
test('matches search golden output', () => app.get('/api/orders?customer_id=1&status=shipped').expect(200, {
  orders: [shipped], page: 1, limit: 20, hasNext: false, customerId: 1, status: 'shipped', statuses: ['placed', 'shipped', 'cancelled'],
}));
test('orders search newest first', async () => expect((await app.get('/api/orders?limit=2').expect(200)).body.orders).toEqual([placed, cancelled]));
test('matches dashboard golden output at UTC boundaries', () => app.get('/api/admin/dashboard?days=2').expect(200, {
  days: 2, start: '2025-01-10T00:00:00.000Z', end: '2025-01-12T00:00:00.000Z', order_count: 2, placed_count: 0, shipped_count: 1, cancelled_count: 1, revenue_cents: '600',
}));
test('excludes cancelled revenue', async () => expect((await app.get('/api/admin/dashboard?days=1')).body.revenue_cents).toBe('0'));
test('serves checkout JSON', () => app.get('/api/checkout').expect(200, { productId: null }));
test('returns receipt JSON', async () => expect((await app.get('/api/orders/1/receipt').expect(200)).body).toMatchObject({ items: [item(1, 'Scrubber', 2, 300)], total_cents: '600' }));
test('reports database readiness', () => app.get('/healthz').expect(200, { status: 'ok' }).expect('X-DB-Query-Count', '1'));
test('reports database downtime', () => request(createApp({ query: vi.fn().mockRejectedValue(new Error()) })).get('/healthz').expect(503));
test('reports process and pool metrics', async () => expect((await app.get('/metrics').expect(200).expect('X-DB-Query-Count', '0')).body).toMatchObject({ pool: { total: expect.any(Number), idle: expect.any(Number), waiting: 0 }, memory: { heapUsed: expect.any(Number), heapTotal: expect.any(Number), rss: expect.any(Number) } }));
test('catalog repository uses requested offset', async () => expect((await catalog(db).products({ page: 2, limit: 1 })).products[0].id).toBe(2));
test('orders repository returns an empty history', async () => expect((await orders(db).history(2)).orders).toEqual([]));
test('dashboard repository returns zero for an empty window', async () => expect(await orders(db).dashboard(new Date('2024-01-01'), new Date('2024-01-02'))).toMatchObject({ order_count: 0, revenue_cents: '0' }));
test.each([{}, { customer_id: 1 }, { customer_id: 1, items: [] }, { customer_id: 1, items: [null] }, { customer_id: 1, items: [{ product_id: 1, quantity: 1001 }] }])('rejects invalid checkout %#', body => app.post('/api/checkout').send(body).expect(400));
test('rejects malformed JSON', () => app.post('/api/checkout').type('json').send('{').expect(400));
test('rejects unknown customer', () => app.post('/api/checkout').send({ customer_id: 999, items: [{ product_id: 1, quantity: 1 }] }).expect(404));
test('rolls back a checkout with an unknown product', async () => {
  const counts = async () => (await db.query('SELECT (SELECT count(*) FROM orders) AS orders, (SELECT count(*) FROM order_items) AS items')).rows[0];
  const before = await counts();
  await app.post('/api/checkout').send({ customer_id: 1, items: [{ product_id: 1, quantity: 2 }, { product_id: 999, quantity: 1 }] }).expect(404);
  expect(await counts()).toEqual(before);
});
test('commits all line items and returns a receipt location', async () => {
  const result = await app.post('/api/checkout').send({ customer_id: 2, items: [{ product_id: 1, quantity: 2 }, { product_id: 2, quantity: 1 }] }).expect(201).expect('X-DB-Query-Count', '6');
  expect(result.headers.location).toBe(`/api/orders/${result.body.order_id}/receipt`);
  expect((await app.get(result.headers.location).expect(200)).body.total_cents).toBe('1100');
});
test('redirects form checkout to its receipt', async () => {
  const response = await app.post('/checkout').type('form').send('customer_id=2&items[0][product_id]=3&items[0][quantity]=1').expect(303);
  await app.get(response.headers.location).expect(200);
});
test('handles an unavailable receipt', async () => {
  const client = { query: vi.fn(), release: vi.fn() };
  await expect(purchases({ connect: async () => client }, 2).receipt(2)).rejects.toThrow('Receipt unavailable');
  expect(client.query).not.toHaveBeenCalled();
});
