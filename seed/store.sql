TRUNCATE order_items, orders, products, categories, customers RESTART IDENTITY;
INSERT INTO categories (name) SELECT 'Category ' || n FROM generate_series(1, 20) n;
INSERT INTO customers (name, email)
SELECT 'Customer ' || n, 'customer' || n || '@example.test' FROM seed_size CROSS JOIN LATERAL generate_series(1, customers) n;
INSERT INTO products (category_id, name, description, price_cents)
SELECT 1 + (n - 1) % 20, 'Sponge ' || n, 'A sponge for everyday use.', 299 + n % 2700
FROM seed_size CROSS JOIN LATERAL generate_series(1, products) n;
INSERT INTO orders (customer_id, status, created_at)
SELECT 1 + (n - 1) % customers, (ARRAY['placed','shipped','cancelled'])[1 + n % 3], now() - (n % 8760) * interval '1 hour'
FROM seed_size CROSS JOIN LATERAL generate_series(1, orders) n;
INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents)
SELECT o.id, p.id, line, p.price_cents FROM orders o CROSS JOIN seed_size CROSS JOIN generate_series(1, 3) line
JOIN products p ON true
WHERE p.id = 1 + ((o.id - 1) * 3 + line - 1) % seed_size.products;
