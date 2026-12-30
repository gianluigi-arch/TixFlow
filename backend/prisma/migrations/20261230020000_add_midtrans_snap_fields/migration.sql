ALTER TABLE orders ADD COLUMN snap_token VARCHAR(255);
ALTER TABLE orders ADD COLUMN snap_redirect_url TEXT;
ALTER TABLE orders ADD COLUMN provider_transaction_id VARCHAR(128);
ALTER TABLE orders ADD COLUMN provider_status VARCHAR(32);
ALTER TABLE orders ADD COLUMN provider_payment_type VARCHAR(64);
ALTER TABLE orders ADD COLUMN reconciliation_note TEXT;

CREATE UNIQUE INDEX orders_provider_transaction_id_unique
  ON orders(provider_transaction_id)
  WHERE provider_transaction_id IS NOT NULL;
