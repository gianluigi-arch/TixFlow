ALTER TABLE orders ADD COLUMN idempotency_key VARCHAR(128);
CREATE UNIQUE INDEX orders_user_id_idempotency_key_key ON orders(user_id, idempotency_key);
ALTER TABLE tickets ADD COLUMN order_id UUID;
ALTER TABLE tickets ADD CONSTRAINT tickets_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX tickets_order_id_idx ON tickets(order_id);
-- Backfill only relationships that are known. Never guess ownership of legacy extra tickets.
UPDATE tickets t SET order_id = o.id FROM orders o WHERE o.ticket_id = t.id;
