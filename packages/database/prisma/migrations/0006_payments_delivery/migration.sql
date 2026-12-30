CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL, order_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  method text NOT NULL CHECK (method IN ('CASH_ON_DELIVERY','CASH','BANK_TRANSFER','OTHER')),
  held_by_courier boolean NOT NULL DEFAULT false,
  remitted_at timestamptz,
  user_id uuid NOT NULL REFERENCES users,
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id));
CREATE TABLE deliveries (
  business_id uuid NOT NULL, order_id uuid NOT NULL,
  address text NOT NULL, phone text NOT NULL, provider text NOT NULL DEFAULT '', tracking text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
  PRIMARY KEY (business_id, order_id),
  FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id));
CREATE INDEX ON payments (business_id, order_id);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['payments','deliveries'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I USING (business_id = nullif(current_setting('app.business_id', true),'')::uuid)$p$, t);
  END LOOP;
END $$;
GRANT SELECT, INSERT ON payments TO sellflow_app;
GRANT UPDATE (remitted_at) ON payments TO sellflow_app;
GRANT SELECT, INSERT, UPDATE ON deliveries TO sellflow_app;
