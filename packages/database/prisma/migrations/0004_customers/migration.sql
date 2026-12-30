CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses,
  full_name text NOT NULL,
  phone text NOT NULL,
  email text, address text, city text, notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, phone),
  UNIQUE (business_id, id));
CREATE INDEX ON customers (business_id, created_at DESC);
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON customers USING (business_id = nullif(current_setting('app.business_id', true),'')::uuid);
GRANT SELECT, INSERT, UPDATE ON customers TO sellflow_app;
