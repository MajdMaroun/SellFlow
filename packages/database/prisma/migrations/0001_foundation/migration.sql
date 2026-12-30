CREATE ROLE sellflow_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE TYPE role AS ENUM ('OWNER','ADMIN','MANAGER','EMPLOYEE');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz);
CREATE TABLE auth_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('VERIFY_EMAIL','RESET_PASSWORD')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz);
CREATE TABLE businesses (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  category text, country char(2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'USD',
  timezone text NOT NULL DEFAULT 'Asia/Beirut',
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en','ar')),
  logo_key text, contact_phone text,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE memberships (
  business_id uuid NOT NULL REFERENCES businesses ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  role role NOT NULL,
  PRIMARY KEY (business_id, user_id));
CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses,
  actor_id uuid REFERENCES users,
  action text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());

ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant ON businesses
  USING (id = nullif(current_setting('app.business_id', true),'')::uuid);
CREATE POLICY tenant ON memberships
  USING (business_id = nullif(current_setting('app.business_id', true),'')::uuid);
CREATE POLICY own ON memberships FOR SELECT
  USING (user_id = nullif(current_setting('app.user_id', true),'')::uuid);
CREATE POLICY tenant ON audit_logs
  USING (business_id = nullif(current_setting('app.business_id', true),'')::uuid);

GRANT SELECT, INSERT, UPDATE ON users, sessions, auth_tokens, businesses TO sellflow_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON memberships TO sellflow_app;
GRANT SELECT, INSERT ON audit_logs TO sellflow_app;
GRANT USAGE ON SEQUENCE audit_logs_id_seq TO sellflow_app;
