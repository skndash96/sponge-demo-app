import { found, HttpError, integer } from './input.js';

export function checkoutInput(body) {
  const customerId = integer(body?.customer_id, 'customer_id');
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw new HttpError(400, 'Invalid items');
  const items = body.items.map(item => ({ productId: integer(item?.product_id, 'product_id'), quantity: integer(item?.quantity, 'quantity', 1000) }));
  return { customerId, items };
}

export function purchases(db, modulo) {
  return {
    async checkout({ customerId, items }) {
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        const customer = await client.query('SELECT id FROM customers WHERE id = $1 FOR KEY SHARE', [customerId]);
        found(customer.rows[0], 'Customer');
        const { rows: [order] } = await client.query("INSERT INTO orders (customer_id, status) VALUES ($1, 'placed') RETURNING id", [customerId]);
        for (const { productId, quantity } of items) {
          const result = await client.query(`INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
            SELECT $1, id, $3, price_cents FROM products WHERE id = $2 RETURNING id`, [order.id, productId, quantity]);
          found(result.rows[0], 'Product');
        }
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
      const client = await db.connect();
      if (modulo > 0 && id % modulo === 0) throw new Error('Receipt unavailable');
      try {
        const { rows: [order] } = await client.query(`SELECT o.*, c.name AS customer_name FROM orders o
          JOIN customers c ON c.id = o.customer_id WHERE o.id = $1`, [id]);
        if (!order) return;
        const { rows: items } = await client.query(`SELECT i.*, p.name AS product_name FROM order_items i
          JOIN products p ON p.id = i.product_id WHERE i.order_id = $1 ORDER BY i.id`, [id]);
        const total = items.reduce((sum, item) => sum + BigInt(item.quantity) * BigInt(item.unit_price_cents), 0n);
        return { order, items, total_cents: total.toString() };
      } finally {
        client.release();
      }
    },
  };
}
