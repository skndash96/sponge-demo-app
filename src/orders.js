export const statuses = ['placed', 'shipped', 'cancelled'];
export function orders(db) {
  return {
    async history(id) {
      const customer = (await db.query('SELECT * FROM customers WHERE id = $1', [id])).rows[0];
      if (!customer) return;
      const { rows } = await db.query('SELECT * FROM orders WHERE customer_id = $1 ORDER BY created_at DESC, id DESC', [id]);
      for (const order of rows) {
        order.items = (await db.query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [order.id])).rows;
        for (const item of order.items) {
          const { rows: [product] } = await db.query('SELECT name FROM products WHERE id = $1', [item.product_id]);
          item.product_name = product.name;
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
        WHERE o.created_at >= (date_trunc('day', $1::timestamptz, 'UTC')
            + CASE WHEN $1::timestamptz = date_trunc('day', $1::timestamptz, 'UTC') THEN interval '0' ELSE interval '1 day' END)
          AND o.created_at < (date_trunc('day', $2::timestamptz, 'UTC')
            + CASE WHEN $2::timestamptz = date_trunc('day', $2::timestamptz, 'UTC') THEN interval '0' ELSE interval '1 day' END)
        GROUP BY o.id
      ) SELECT COUNT(*)::integer AS order_count,
        COUNT(*) FILTER (WHERE status = 'placed')::integer AS placed_count,
        COUNT(*) FILTER (WHERE status = 'shipped')::integer AS shipped_count,
        COUNT(*) FILTER (WHERE status = 'cancelled')::integer AS cancelled_count,
        COALESCE(SUM(revenue) FILTER (WHERE status <> 'cancelled'), 0)::text AS revenue_cents FROM totals`, [start, end]);
      return rows[0];
    },
  };
}
