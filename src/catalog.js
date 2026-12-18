export function catalog(db) {
  return {
    async categories() {
      return (await db.query('SELECT id, name FROM categories ORDER BY id')).rows;
    },
    async products({ category, page, limit }) {
      const filter = category ? 'WHERE p.category_id = $3' : '';
      const values = [limit + 1, (page - 1) * limit];
      if (category) values.push(category);
      const { rows } = await db.query(`SELECT p.*, c.name AS category_name FROM products p
        JOIN categories c ON c.id = p.category_id ${filter} ORDER BY p.id LIMIT $1 OFFSET $2`, values);
      return { products: rows.slice(0, limit), page, limit, hasNext: rows.length > limit };
    },
    async product(id) {
      return (await db.query(`SELECT p.*, c.name AS category_name FROM products p
        JOIN categories c ON c.id = p.category_id WHERE p.id = $1`, [id])).rows[0];
    },
  };
}
