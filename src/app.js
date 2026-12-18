import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { queries } from './db.js';
import { catalog } from './catalog.js';
import { found, HttpError, integer } from './input.js';

import { orders, statuses } from './orders.js';
import { checkoutInput, purchases } from './checkout.js';

export function createApp(db, { clock = () => new Date(), modulo = Number(process.env.LEAK_MODULO || 0) } = {}) {
  const app = express();
  app.set('views', fileURLToPath(new URL('../views/', import.meta.url)));
  app.set('view engine', 'ejs');
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const context = { count: 0 };
    const writeHead = res.writeHead;
    res.writeHead = function (...args) {
      this.setHeader('X-DB-Query-Count', context.count);
      return writeHead.apply(this, args);
    };
    queries.run(context, next);
  });
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  const repo = catalog(db);
  const json = req => /^\/api(?:\/|$)/i.test(req.path);
  const show = (req, res, view, title, data) => json(req) ? res.json(data) : res.render('layout', { body: path.basename(view), title, ...data });
  const get = (url, handler) => app.get([url, url === '/' ? '/api' : `/api${url}`], handler);
  get('/', async (req, res) => show(req, res, 'home', 'Sponge Store', { categories: await repo.categories() }));
  get('/products', async (req, res) => {
    const category = req.query.category === undefined ? null : integer(req.query.category, 'category');
    const page = integer(req.query.page ?? 1, 'page');
    const limit = integer(req.query.limit ?? 20, 'limit', 100);
    show(req, res, 'products', 'Products', { ...await repo.products({ category, page, limit }), category });
  });
  get('/products/:id', async (req, res) => {
    const product = found(await repo.product(integer(req.params.id, 'id')), 'Product');
    show(req, res, 'product', product.name, { product });
  });
  const orderRepo = orders(db);
  get('/customers/:id/orders', async (req, res) => {
    const history = found(await orderRepo.history(integer(req.params.id, 'id')), 'Customer');
    show(req, res, 'history', 'Order history', history);
  });
  get('/orders', async (req, res) => {
    const customerId = req.query.customer_id ? integer(req.query.customer_id, 'customer_id') : null;
    const status = req.query.status || null;
    if (status !== null && !statuses.includes(status)) throw new HttpError(400, 'Invalid status');
    const page = integer(req.query.page ?? 1, 'page');
    const limit = integer(req.query.limit ?? 20, 'limit', 100);
    const result = await orderRepo.search({ customerId, status, page, limit });
    show(req, res, 'orders', 'Orders', { ...result, customerId, status, statuses });
  });
  get('/admin/dashboard', async (req, res) => {
    const days = integer(req.query.days ?? 30, 'days', 366);
    const today = new Date(clock());
    today.setUTCHours(0, 0, 0, 0);
    const start = new Date(today.getTime() - (days - 1) * 86400000);
    const end = new Date(today.getTime() + 86400000);
    show(req, res, 'dashboard', 'Dashboard', { days, start, end, ...await orderRepo.dashboard(start, end) });
  });
  const purchaseRepo = purchases(db, modulo);
  get('/checkout', (req, res) => show(req, res, 'checkout', 'Checkout', { productId: req.query.product_id === undefined ? null : integer(req.query.product_id, 'product_id') }));
  app.post(['/checkout', '/api/checkout'], async (req, res) => {
    const order = await purchaseRepo.checkout(checkoutInput(req.body));
    const receipt = `/orders/${order.id}/receipt`;
    if (json(req)) return res.location(`/api${receipt}`).status(201).json({ order_id: order.id });
    res.redirect(303, receipt);
  });
  get('/orders/:id/receipt', async (req, res) => {
    const receipt = found(await purchaseRepo.receipt(integer(req.params.id, 'id')), 'Order');
    show(req, res, 'receipt', 'Receipt', receipt);
  });
  app.get('/healthz', async (_req, res) => {
    try {
      await db.query('SELECT 1');
    } catch {
      throw new HttpError(503, 'Database unavailable');
    }
    res.json({ status: 'ok' });
  });
  app.get('/metrics', (_req, res) => {
    const { totalCount, idleCount, waitingCount } = db.pool;
    const { heapUsed, heapTotal, rss } = process.memoryUsage();
    res.json({ pool: { total: totalCount, idle: idleCount, waiting: waitingCount }, memory: { heapUsed, heapTotal, rss } });
  });
  app.use((_req, _res, next) => next(new HttpError(404, 'Page not found')));
  app.use((err, req, res, _next) => {
    const status = err.status ?? 500;
    const message = status >= 500 ? 'Service unavailable' : err.message;
    if (json(req) || req.path === '/healthz') return res.status(status).json({ error: message });
    res.status(status).render('layout', { body: 'error', title: 'Error', message });
  });
  return app;
}
