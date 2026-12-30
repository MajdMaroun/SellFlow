CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses,
  name text NOT NULL,
  description text,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, id));
CREATE TABLE variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  product_id uuid NOT NULL,
  sku text NOT NULL,
  label text NOT NULL DEFAULT '',
  cost_minor bigint CHECK (cost_minor >= 0),
  price_minor bigint NOT NULL CHECK (price_minor >= 0),
  on_hand integer NOT NULL DEFAULT 0,
  reserved integer NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  low_stock_at integer NOT NULL DEFAULT 0,
  UNIQUE (business_id, sku),
  UNIQUE (business_id, id),
  FOREIGN KEY (business_id, product_id) REFERENCES products (business_id, id));
CREATE TABLE stock_movements (
  id bigserial PRIMARY KEY,
  business_id uuid NOT NULL,
  variant_id uuid NOT NULL,
  previous_qty integer NOT NULL,
  new_qty integer NOT NULL,
  reason text NOT NULL,
  user_id uuid NOT NULL REFERENCES users,
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key),
  FOREIGN KEY (business_id, variant_id) REFERENCES variants (business_id, id));
CREATE INDEX ON products (business_id, created_at DESC);
CREATE INDEX ON variants (business_id, product_id);
CREATE INDEX ON stock_movements (business_id, variant_id, id DESC);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['products','variants','stock_movements'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I USING (business_id = nullif(current_setting('app.business_id', true),'')::uuid)$p$, t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON products, variants TO sellflow_app;
GRANT SELECT, INSERT ON stock_movements TO sellflow_app;
GRANT USAGE ON SEQUENCE stock_movements_id_seq TO sellflow_app;
