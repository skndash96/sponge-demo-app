export const statuses = ['placed', 'shipped', 'cancelled'];
export function orders(db) {
  return {
    async history(id) {
      const customer = (await db.query('SELECT * FROM customers WHERE id = $1', [id])).rows[0];
      if (!customer) return;
      const { rows } = await db.query('SELECT * FROM orders WHERE customer_id = $1 ORDER BY created_at DESC, id DESC', [id]);
      if (rows.length) {
        const itemsByOrder = new Map(rows.map(order => [order.id, order.items = []]));
        const { rows: items } = await db.query(`SELECT i.*, p.name AS product_name, p.id IS NOT NULL AS product_exists
          FROM order_items i
          JOIN orders o ON o.id = i.order_id
          LEFT JOIN products p ON p.id = i.product_id
          WHERE o.customer_id = $1 ORDER BY i.order_id, i.id`, [id]);
        for (const { product_exists, ...item } of items) {
          const orderItems = itemsByOrder.get(item.order_id);
          if (!orderItems) continue;
          if (!product_exists) throw new Error('Order item references a missing product');
          orderItems.push(item);
        }
      }
      return { customer, orders: rows };
    },
    async search({ customerId, status, page, limit }) {
      const values = [limit + 1, (page - 1) * limit];
      const filters = [];
      if (customerId) filters.push(`customer_id = $${values.push(customerId)}`);
      if (status) filters.push(`status = $${values.push(status)}`);
      const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
      const { rows } = await db.query(`SELECT * FROM orders ${where} ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2`, values);
      return { orders: rows.slice(0, limit), page, limit, hasNext: rows.length > limit };
    },
    async dashboard(start, end) {
      const { rows } = await db.query(`WITH totals AS (
        SELECT o.id, o.status, COALESCE(SUM(i.quantity::bigint * i.unit_price_cents), 0) AS revenue
        FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
        WHERE date_trunc('day', o.created_at, 'UTC') >= $1
          AND date_trunc('day', o.created_at, 'UTC') < $2 GROUP BY o.id
      ) SELECT COUNT(*)::integer AS order_count,
        COUNT(*) FILTER (WHERE status = 'placed')::integer AS placed_count,
        COUNT(*) FILTER (WHERE status = 'shipped')::integer AS shipped_count,
        COUNT(*) FILTER (WHERE status = 'cancelled')::integer AS cancelled_count,
        COALESCE(SUM(revenue) FILTER (WHERE status <> 'cancelled'), 0)::text AS revenue_cents FROM totals`, [start, end]);
      return rows[0];
    },
  };
}
