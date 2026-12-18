TRUNCATE order_items, orders, products, categories, customers RESTART IDENTITY;
INSERT INTO categories (name) VALUES ('Kitchen'), ('Bath');
INSERT INTO customers (name,email) VALUES ('Ada','ada@example.test'), ('Ben','ben@example.test');
INSERT INTO products (category_id,name,description,price_cents) VALUES (1,'Scrubber','Firm sponge',300),(2,'Softie','Soft sponge',500),(1,'Pad','Flat sponge',200);
INSERT INTO orders (customer_id,status,created_at) VALUES (1,'shipped','2025-01-10T00:00:00Z'),(1,'cancelled','2025-01-11T12:00:00Z'),(1,'placed','2025-01-12T00:00:00Z');
INSERT INTO order_items (order_id,product_id,quantity,unit_price_cents) VALUES (1,1,2,300),(2,2,1,500),(3,3,1,200);
