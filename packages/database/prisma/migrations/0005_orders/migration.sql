CREATE TABLE order_counters (business_id uuid PRIMARY KEY REFERENCES businesses, last integer NOT NULL);
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses,
  number integer NOT NULL,
  customer_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','CONFIRMED','PREPARING','READY','SHIPPED','DELIVERED','CANCELLED','RETURNED')),
  currency char(3) NOT NULL,
  subtotal_minor bigint NOT NULL, discount_minor bigint NOT NULL, delivery_minor bigint NOT NULL, total_minor bigint NOT NULL CHECK (total_minor >= 0),
  notes text NOT NULL DEFAULT '',
  idempotency_key uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, number), UNIQUE (business_id, idempotency_key), UNIQUE (business_id, id),
  FOREIGN KEY (business_id, customer_id) REFERENCES customers (business_id, id));
CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL, order_id uuid NOT NULL, variant_id uuid NOT NULL,
  name text NOT NULL, price_minor bigint NOT NULL, cost_minor bigint,
  quantity integer NOT NULL CHECK (quantity > 0),
  FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id),
  FOREIGN KEY (business_id, variant_id) REFERENCES variants (business_id, id));
CREATE TABLE order_history (
  id bigserial PRIMARY KEY, business_id uuid NOT NULL, order_id uuid NOT NULL,
  status text NOT NULL, user_id uuid NOT NULL REFERENCES users, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (business_id, order_id) REFERENCES orders (business_id, id));
CREATE INDEX ON orders (business_id, status, created_at DESC);
CREATE INDEX ON orders (business_id, customer_id);
CREATE INDEX ON order_items (business_id, order_id);
CREATE INDEX ON order_history (business_id, order_id);
ALTER TABLE stock_movements ADD previous_reserved integer, ADD new_reserved integer, ADD order_id uuid;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['order_counters','orders','order_items','order_history'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I USING (business_id = nullif(current_setting('app.business_id', true),'')::uuid)$p$, t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON order_counters, orders TO sellflow_app;
GRANT SELECT, INSERT ON order_items, order_history TO sellflow_app;
GRANT USAGE ON SEQUENCE order_history_id_seq TO sellflow_app;
