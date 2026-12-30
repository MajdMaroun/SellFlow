CREATE TABLE invoices (
  business_id uuid NOT NULL, order_id uuid NOT NULL,
  number integer NOT NULL,
  snapshot jsonb NOT NULL,
  token_hash text, expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, order_id),
  UNIQUE (business_id, number),
  FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id));
CREATE TABLE invoice_counters (business_id uuid PRIMARY KEY REFERENCES businesses, last integer NOT NULL);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['invoices','invoice_counters'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I USING (business_id = nullif(current_setting('app.business_id', true),'')::uuid)$p$, t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON invoice_counters TO sellflow_app;
GRANT SELECT, INSERT ON invoices TO sellflow_app;
GRANT UPDATE (token_hash, expires_at) ON invoices TO sellflow_app;
