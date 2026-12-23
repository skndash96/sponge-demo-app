import { found, HttpError, integer } from './input.js';

export function checkoutInput(body) {
  const customerId = integer(body?.customer_id, 'customer_id');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw new HttpError(400, 'Invalid items');
  const items = body.items.map(item => ({ productId: integer(item?.product_id, 'product_id'), quantity: integer(item?.quantity, 'quantity', 1000) }));
  return { customerId, items };
}

export function purchases(db) {
  return {
    async checkout({ customerId, items }) {
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        const customer = await client.query('SELECT id FROM customers WHERE id = $1 FOR KEY SHARE', [customerId]);
        found(customer.rows[0], 'Customer');
        const { rows: [order] } = await client.query("INSERT INTO orders (customer_id, status) VALUES ($1, 'placed') RETURNING id", [customerId]);
        const productIds = items.map(item => item.productId);
        const quantities = items.map(item => item.quantity);
        const result = await client.query(`INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
          SELECT $1, p.id, line.quantity, p.price_cents
          FROM unnest($2::int[], $3::int[]) WITH ORDINALITY AS line(product_id, quantity, ord)
          JOIN products p ON p.id = line.product_id
          ORDER BY line.ord
          RETURNING id`, [order.id, productIds, quantities]);
        if (result.rows.length !== items.length) throw new HttpError(404, 'Product not found');
        await client.query('COMMIT');
        return order;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    async receipt(id) {
      const { rows: [order] } = await db.query(`SELECT o.*, c.name AS customer_name FROM orders o
        JOIN customers c ON c.id = o.customer_id WHERE o.id = $1`, [id]);
      if (!order) return;
      const { rows: items } = await db.query(`SELECT i.*, p.name AS product_name FROM order_items i
        JOIN products p ON p.id = i.product_id WHERE i.order_id = $1 ORDER BY i.id`, [id]);
      const total = items.reduce((sum, item) => sum + BigInt(item.quantity) * BigInt(item.unit_price_cents), 0n);
      return { order, items, total_cents: total.toString() };
    },
  };
}
